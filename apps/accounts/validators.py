"""Validações compartilhadas de conta e perfil."""
import io
import uuid
from datetime import date

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image, ImageOps

MIN_AGE = 18
MAX_AGE = 99
AGE_ERROR = 'Você deve ter entre 18 e 99 anos para usar o OneMatch.'

MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_PHOTO_SIDE = 1600
ALLOWED_PHOTO_FORMATS = {'JPEG', 'PNG', 'WEBP'}


def age_on(birth_date: date, today: date) -> int:
    return today.year - birth_date.year - (
        (today.month, today.day) < (birth_date.month, birth_date.day)
    )


def birth_date_error(birth_date: date):
    """Devolve a mensagem de erro, ou None se a data for aceita."""
    today = timezone.localdate()
    if birth_date > today:
        return 'Data de nascimento inválida.'
    if not MIN_AGE <= age_on(birth_date, today) <= MAX_AGE:
        return AGE_ERROR
    return None


class PhotoError(ValueError):
    """Foto recusada; a mensagem é exibida ao usuário."""


def clean_profile_photo(uploaded):
    """
    Valida a foto pelo conteúdo real e devolve uma cópia regravada em JPEG:
    sem metadados EXIF (que podem conter o GPS de onde a foto foi tirada),
    com a orientação aplicada e o maior lado limitado a MAX_PHOTO_SIDE.
    """
    if uploaded.size > MAX_PHOTO_BYTES:
        raise PhotoError('A imagem não pode ultrapassar 5MB.')

    try:
        with Image.open(uploaded) as probe:
            probe.verify()
        uploaded.seek(0)
        img = Image.open(uploaded)
        img_format = img.format
        img.load()
    except Exception:
        raise PhotoError('O arquivo enviado não é uma imagem válida.')
    finally:
        uploaded.seek(0)  # o serializer ainda lê o arquivo original

    if img_format not in ALLOWED_PHOTO_FORMATS:
        raise PhotoError('Apenas imagens JPG, PNG ou WEBP são permitidas.')

    img = ImageOps.exif_transpose(img)
    if img.mode != 'RGB':
        # Transparência vira fundo branco em vez de preto
        background = Image.new('RGB', img.size, (255, 255, 255))
        rgba = img.convert('RGBA')
        background.paste(rgba, mask=rgba.getchannel('A'))
        img = background
    img.thumbnail((MAX_PHOTO_SIDE, MAX_PHOTO_SIDE))

    out = io.BytesIO()
    # Salvar sem passar exif= descarta todos os metadados
    img.save(out, format='JPEG', quality=85, optimize=True)
    return SimpleUploadedFile(
        f'{uuid.uuid4().hex}.jpg', out.getvalue(), content_type='image/jpeg'
    )
