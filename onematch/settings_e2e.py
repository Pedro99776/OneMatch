"""
Configuração do servidor local usado pelos testes de fluxo (Playwright).

Parte da mesma base dos testes automatizados (sem Redis, Firebase, Supabase
ou e-mail de verdade), mas guarda o banco e as fotos num arquivo em .e2e/,
porque o servidor roda num processo e o comando seed_e2e em outro.
"""
from pathlib import Path

from .settings_test import *  # noqa: F401,F403
from .settings_test import BASE_DIR

E2E = True

E2E_DIR = Path(BASE_DIR) / '.e2e'
E2E_DIR.mkdir(exist_ok=True)

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': E2E_DIR / 'db.sqlite3',
        # O chat grava mensagens enquanto o feed lê: espera o lock em vez de falhar
        'OPTIONS': {'timeout': 20},
    }
}

MEDIA_ROOT = E2E_DIR / 'media'
MEDIA_URL = '/media/'

ROOT_URLCONF = 'onematch.urls_e2e'
