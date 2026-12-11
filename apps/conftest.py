"""Fixtures compartilhadas pelos testes de todos os apps."""
import io
import itertools
from datetime import date

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import CustomUser, Profile

_counter = itertools.count(1)


def years_ago(years):
    today = date.today()
    try:
        return today.replace(year=today.year - years)
    except ValueError:  # 29/02
        return today.replace(year=today.year - years, day=28)


@pytest.fixture
def make_user(db):
    """
    Cria um usuário com perfil completo. Padrão: homem de 30 anos em São Paulo,
    buscando mulheres. Qualquer campo do Profile pode ser sobrescrito.
    """
    def _make(email=None, password='senha-teste-123', age=30, complete=True, **profile_fields):
        n = next(_counter)
        user = CustomUser.objects.create_user(
            email=email or f'user{n}@teste.com',
            username=f'user{n}',
            password=password,
            date_of_birth=years_ago(age) if age else None,
        )
        defaults = {
            'display_name': f'Pessoa {n}' if complete else '',
            'gender': 'M',
            'looking_for': 'F',
            'city': 'São Paulo',
            'state': 'SP',
            'latitude': -23.55,
            'longitude': -46.63,
        }
        defaults.update(profile_fields)
        Profile.objects.create(user=user, **defaults)
        user.refresh_from_db()
        return user
    return _make


@pytest.fixture
def couple(make_user):
    """Um homem e uma mulher compatíveis entre si."""
    man = make_user(gender='M', looking_for='F')
    woman = make_user(gender='F', looking_for='M')
    return man, woman


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def auth_client():
    """Cliente autenticado como o usuário dado: auth_client(user)."""
    def _client(user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client
    return _client


def make_image_file(fmt='JPEG', size=(800, 600), name=None, exif_gps=False):
    img = Image.new('RGB', size, (120, 40, 200))
    buf = io.BytesIO()
    kwargs = {}
    if exif_gps and fmt == 'JPEG':
        exif = Image.Exif()
        exif[0x8825] = {2: (23.0, 33.0, 0.0)}
        kwargs['exif'] = exif.tobytes()
    img.save(buf, format=fmt, **kwargs)
    return SimpleUploadedFile(name or f'foto.{fmt.lower()}', buf.getvalue(), content_type=f'image/{fmt.lower()}')


@pytest.fixture
def image_file():
    return make_image_file
