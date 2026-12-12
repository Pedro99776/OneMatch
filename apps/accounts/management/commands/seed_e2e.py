"""
Cria o banco e as contas usadas pelos testes de fluxo (Playwright).

Só roda com DJANGO_SETTINGS_MODULE=onematch.settings_e2e: nunca toca no banco
de produção. Com --reset, apaga o banco de testes e recria tudo do zero, para
cada rodada começar do mesmo estado.

Estado criado (senha de todas: e2e-senha):
- ana@e2e.local     mulher, busca homens; aparece no feed do Lucas
- lucas@e2e.local   homem, busca mulheres; ninguém curtiu ele ainda, exceto a Marina
- marina@e2e.local  mulher; já curtiu o Lucas com comentário (curtir de volta dá match)
- julia@e2e.local   mulher, busca homens; sem curtidas
- bia@e2e.local e caio@e2e.local  em um match ativo, com conversa aberta
- pausada@e2e.local perfil pausado (não aparece para ninguém)
Os números de quem curte e passa são fixos para os testes poderem contar com eles.
"""
import io
import shutil
from datetime import date

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import connections
from django.utils import timezone
from PIL import Image, ImageDraw, ImageFont

from apps.accounts.models import CustomUser, Profile, ProfilePhoto, ProfilePrompt
from apps.matching.services import MatchService

PASSWORD = 'e2e-senha'

# (chave, nome, gênero, busca, idade, cidade, profissão, cores das fotos, respostas)
PEOPLE = [
    ('ana', 'Ana', 'F', 'M', 29, 'Designer', [('#7a1f45', '#e0607e'), ('#3d1428', '#b54a6a')], [
        ('Meu domingo ideal é...', 'Feira cedo, café coado e um filme antigo à tarde.'),
        ('Uma coisa que me faz rir é...', 'Cachorro tentando pegar o próprio rabo.'),
    ]),
    ('lucas', 'Lucas', 'M', 'F', 31, 'Engenheiro', [('#24304a', '#5a7bb5'), ('#1d3b33', '#4f9b85')], [
        ('Não vivo sem...', 'Bicicleta. Vou para o trabalho pedalando.'),
        ('Meu plano perfeito para um primeiro encontro...', 'Cinema de rua e uma pizza depois.'),
    ]),
    ('marina', 'Marina', 'F', 'M', 27, 'Ilustradora', [('#5a1530', '#c2457a'), ('#45233d', '#a06a96')], [
        ('Uma curiosidade sobre mim...', 'Desenho pessoas desconhecidas no parque.'),
        ('Minha comida favorita é...', 'Pastel de feira com caldo de cana.'),
    ]),
    ('julia', 'Júlia', 'F', 'M', 33, 'Médica', [('#2d1b4e', '#8a63c9')], [
        ('Se eu pudesse viajar para qualquer lugar...', 'Japão, na época das cerejeiras.'),
    ]),
    ('bia', 'Bia', 'F', 'M', 26, 'Professora', [('#4a2a12', '#c98a4b')], [
        ('Estou procurando alguém que...', 'Goste de caminhar sem destino.'),
    ]),
    ('caio', 'Caio', 'M', 'F', 30, 'Músico', [('#123a4a', '#4bb0c9')], [
        ('O que mais valorizo em alguém é...', 'Curiosidade e bom humor.'),
    ]),
    ('pausada', 'Pausada', 'F', 'M', 28, 'Advogada', [('#333333', '#777777')], [
        ('Meu maior green flag é...', 'Respondo mensagem no mesmo dia.'),
    ]),
]


def _years_ago(years):
    today = date.today()
    try:
        return today.replace(year=today.year - years)
    except ValueError:  # 29/02
        return today.replace(year=today.year - years, day=28)


def _photo(initial, top, bottom, n):
    """Foto de teste: degradê vertical com a inicial, sempre igual (bom para comparar telas)."""
    w, h = 720, 960
    img = Image.new('RGB', (w, h))
    t = tuple(int(top[i:i + 2], 16) for i in (1, 3, 5))
    b = tuple(int(bottom[i:i + 2], 16) for i in (1, 3, 5))
    draw = ImageDraw.Draw(img)
    for y in range(h):
        k = y / (h - 1)
        draw.line([(0, y), (w, y)], fill=tuple(round(t[i] + (b[i] - t[i]) * k) for i in range(3)))
    try:
        font = ImageFont.load_default(size=320)
    except TypeError:  # Pillow antigo
        font = ImageFont.load_default()
    label = f'{initial}{n}' if n > 1 else initial
    draw.text((w / 2, h / 2), label, fill=(255, 255, 255), font=font, anchor='mm')
    buf = io.BytesIO()
    img.save(buf, format='JPEG', quality=85)
    return ContentFile(buf.getvalue(), name=f'{initial.lower()}{n}.jpg')


def create_e2e_data():
    """Cria as contas e o estado inicial. Supõe um banco vazio."""
    users = {}
    now = timezone.now()
    for key, name, gender, looking, age, job, colors, prompts in PEOPLE:
        user = CustomUser.objects.create_user(
            email=f'{key}@e2e.local',
            username=f'e2e_{key}',
            password=PASSWORD,
            date_of_birth=_years_ago(age),
            email_verified=True,
        )
        profile = Profile.objects.create(
            user=user,
            display_name=name,
            bio=f'{name}, {age}. Perfil de teste.',
            gender=gender,
            looking_for=looking,
            city='São Paulo',
            state='SP',
            latitude=-23.55,
            longitude=-46.63,
            job_title=job,
            height_cm=170,
            last_active_at=now,
            is_paused=(key == 'pausada'),
        )
        for i, (top, bottom) in enumerate(colors, start=1):
            ProfilePhoto.objects.create(
                profile=profile, image=_photo(name[0], top, bottom, i), is_primary=(i == 1), order=i - 1,
            )
        for i, (question, answer) in enumerate(prompts):
            ProfilePrompt.objects.create(profile=profile, question=question, answer=answer, order=i)
        users[key] = user

    # Marina já curtiu o Lucas: quando ele curtir de volta, dá match
    marina_prompt = users['lucas'].profile.prompts.first()
    MatchService.process_like(
        users['marina'], users['lucas'],
        comment='Também vou de bike! Qual sua rota?', comment_target=f'prompt:{marina_prompt.id}',
    )

    # Bia e Caio já estão num match com a conversa aberta
    caio_prompt = users['caio'].profile.prompts.first()
    MatchService.process_like(
        users['bia'], users['caio'],
        comment='Curiosidade é tudo!', comment_target=f'prompt:{caio_prompt.id}',
    )
    result = MatchService.process_like(users['caio'], users['bia'])
    if not result.get('is_match'):
        raise RuntimeError(f'O match Bia–Caio não foi criado: {result}')
    return users


def reset_e2e_data():
    """Esvazia o banco de testes e recria o estado inicial (usado entre arquivos de teste)."""
    call_command('flush', interactive=False, verbosity=0)
    shutil.rmtree(settings.MEDIA_ROOT, ignore_errors=True)
    return create_e2e_data()


class Command(BaseCommand):
    help = 'Cria o banco e as contas dos testes de fluxo (só com onematch.settings_e2e).'

    def add_arguments(self, parser):
        parser.add_argument('--reset', action='store_true', help='Apaga o banco de testes e recria do zero.')

    def handle(self, *args, **options):
        if not getattr(settings, 'E2E', False):
            raise CommandError('Use DJANGO_SETTINGS_MODULE=onematch.settings_e2e: este comando apaga dados.')

        if options['reset']:
            connections.close_all()
            db_path = settings.DATABASES['default']['NAME']
            for suffix in ('', '-wal', '-shm', '-journal'):
                p = type(db_path)(f'{db_path}{suffix}')
                if p.exists():
                    p.unlink()
            shutil.rmtree(settings.MEDIA_ROOT, ignore_errors=True)

        call_command('migrate', verbosity=0)

        if CustomUser.objects.filter(email='ana@e2e.local').exists():
            self.stdout.write('Contas de teste já existem (use --reset para recriar).')
            return

        users = create_e2e_data()
        self.stdout.write(self.style.SUCCESS(f'{len(users)} contas de teste criadas (senha: {PASSWORD}).'))
