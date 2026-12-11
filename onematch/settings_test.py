"""
Configuração usada SOMENTE pelos testes automatizados (pytest).

Isola os testes de qualquer serviço real: banco SQLite em memória, channel layer
em memória, arquivos em pasta temporária, e-mails capturados em memória e
nenhuma chamada ao Firebase ou ao Supabase.
"""
import os
import tempfile

# Precisa vir ANTES de importar settings: o load_dotenv não sobrescreve
# variáveis que já existem, então estas ficam vazias mesmo com o .env local.
for _var in (
    'SUPABASE_S3_ACCESS_KEY_ID',
    'FIREBASE_CREDENTIALS_PATH',
    'FIREBASE_CREDENTIALS_JSON',
    'EMAIL_HOST',
    'REDIS_URL',
):
    os.environ[_var] = ''
os.environ['DJANGO_DEBUG'] = 'False'

from .settings import *  # noqa: E402,F401,F403

DEBUG = False
ALLOWED_HOSTS = ['*']

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}

CHANNEL_LAYERS = {
    'default': {'BACKEND': 'channels.layers.InMemoryChannelLayer'},
}

CACHES = {
    'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'},
    'shared': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache', 'LOCATION': 'shared'},
}

MEDIA_ROOT = tempfile.mkdtemp(prefix='onematch-test-media-')
MEDIA_URL = '/media/'
STORAGES = {
    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
    'private': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
}

EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'

# Hash rápido: os testes criam muitos usuários
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']

# Limites de requisição altos para não interferir nos testes
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    'DEFAULT_THROTTLE_RATES': {
        scope: '10000/min'
        for scope in REST_FRAMEWORK['DEFAULT_THROTTLE_RATES']  # noqa: F405
    },
}
