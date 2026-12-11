import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

# Carrega variáveis de ambiente do arquivo .env
load_dotenv(os.path.join(BASE_DIR, '.env'))

SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY', 'django-insecure-mvp-secret-key-change-in-production')

DEBUG = os.environ.get('DJANGO_DEBUG', 'True').lower() in ('true', '1', 'yes')

ALLOWED_HOSTS = os.environ.get('DJANGO_ALLOWED_HOSTS', '*').split(',')

# Fase de testes: os padrões acima continuam permissivos de propósito.
# Este aviso só aparece no log de inicialização; não muda nenhum comportamento.
_insecure = []
if 'DJANGO_SECRET_KEY' not in os.environ:
    _insecure.append('SECRET_KEY padrao (qualquer um pode forjar tokens JWT)')
if DEBUG:
    _insecure.append('DEBUG ativo')
if '*' in ALLOWED_HOSTS:
    _insecure.append('ALLOWED_HOSTS=*')
if _insecure:
    import sys
    sys.stderr.write(
        '[AVISO] Configuracao insegura: ' + '; '.join(_insecure)
        + '. Ajuste as variaveis de ambiente antes do lancamento publico.\n'
    )

# =============================================
# CORS — Permite o frontend React (Vite) em dev
# =============================================
CORS_ALLOWED_ORIGINS = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
]
# Adiciona a URL do frontend em produção se existir na variável
frontend_url = os.environ.get('FRONTEND_URL')
if frontend_url:
    CORS_ALLOWED_ORIGINS.append(frontend_url)

# Permitimos todos apenas em ambiente de desenvolvimento se DEBUG for True.
# Em produção, apenas CORS_ALLOWED_ORIGINS será respeitado.
CORS_ALLOW_ALL_ORIGINS = DEBUG
CORS_ALLOW_CREDENTIALS = True

INSTALLED_APPS = [
    'daphne',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    
    # Third-party
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',  # revoga refresh tokens (logout, troca de senha)
    'corsheaders',
    'storages',
    
    # Local apps
    'apps.accounts.apps.AccountsConfig',
    'apps.matching.apps.MatchingConfig',
    'apps.chat.apps.ChatConfig',
    'apps.discovery.apps.DiscoveryConfig',
    'apps.notifications.apps.NotificationsConfig',
    'apps.safety.apps.SafetyConfig',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'onematch.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'onematch.wsgi.application'
ASGI_APPLICATION = 'onematch.asgi.application'

# =============================================
# Banco de Dados — Preparado para Supabase
# =============================================
# ATENÇÃO PARA DEPLOY (RENDER/VERCEL): 
# Como o Supabase gratuito não suporta IPv4 na URL direta, você DEVE
# usar o Connection Pooler (porta 6543) para evitar erro de rede.
#
# Exemplo Supabase (Connection Pooler):
#   DATABASE_HOST=aws-0-sa-east-1.pooler.supabase.com
#   DATABASE_PORT=6543
#   DATABASE_USER=postgres.sua_referencia_de_projeto
#   DATABASE_PASSWORD=sua-senha-do-supabase
#   DATABASE_NAME=postgres
# =============================================
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.environ.get('DATABASE_NAME', 'onematch'),
        'USER': os.environ.get('DATABASE_USER', 'postgres'),
        'PASSWORD': os.environ.get('DATABASE_PASSWORD', 'password'),
        'HOST': os.environ.get('DATABASE_HOST', 'localhost'),
        'PORT': os.environ.get('DATABASE_PORT', '5432'),
        # O pooler do Supabase na porta 6543 trabalha em modo transação: a
        # conexão do servidor muda a cada transação, então nada de cursor do
        # lado do servidor nem prepared statement (o psycopg 3 prepara sozinho
        # depois de 5 execuções iguais, por isso prepare_threshold=None).
        'DISABLE_SERVER_SIDE_CURSORS': True,
        'OPTIONS': {'prepare_threshold': None},
    }
}

# Pool de conexões (psycopg 3). A API fica longe do banco (EUA x São Paulo):
# abrir conexão nova a cada requisição custava várias idas e voltas. Com o pool,
# as conexões ficam abertas e são reaproveitadas. DATABASE_POOL=false desliga
# sem mexer no código. O pool exige CONN_MAX_AGE=0 (o padrão).
if os.environ.get('DATABASE_POOL', 'true').strip().lower() not in ('0', 'false', 'no', 'off'):
    DATABASES['default']['OPTIONS']['pool'] = {
        'min_size': int(os.environ.get('DATABASE_POOL_MIN', '1')),
        'max_size': int(os.environ.get('DATABASE_POOL_MAX', '10')),
        'timeout': 10,     # espera por uma conexão livre antes de dar erro
        'max_idle': 300,   # fecha conexões paradas há 5 min
        'max_lifetime': 1800,
    }

# Sem regras de senha (tamanho, senha comum etc.): decisão de produto.
AUTH_PASSWORD_VALIDATORS = []

AUTH_USER_MODEL = 'accounts.CustomUser'

LANGUAGE_CODE = 'pt-br'
TIME_ZONE = 'America/Sao_Paulo'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
STATICFILES_DIRS = [BASE_DIR / 'static']
STATIC_ROOT = BASE_DIR / 'staticfiles'

# =============================================
# Arquivos de Mídia (Uploads) / Supabase S3
# =============================================
if os.environ.get('SUPABASE_S3_ACCESS_KEY_ID'):
    # Usa o Supabase Storage em produção / se configurado
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3boto3.S3Boto3Storage",
        },
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
        },
    }
    
    AWS_ACCESS_KEY_ID = os.environ.get('SUPABASE_S3_ACCESS_KEY_ID')
    AWS_SECRET_ACCESS_KEY = os.environ.get('SUPABASE_S3_SECRET_ACCESS_KEY')
    AWS_STORAGE_BUCKET_NAME = os.environ.get('SUPABASE_STORAGE_BUCKET_NAME', 'onematch-profiles')
    AWS_S3_ENDPOINT_URL = os.environ.get('SUPABASE_S3_ENDPOINT_URL')
    
    # Configurações recomendadas para o Supabase S3
    AWS_S3_REGION_NAME = os.environ.get('SUPABASE_S3_REGION_NAME', 'sa-east-1')
    AWS_S3_SIGNATURE_VERSION = 's3v4'
    AWS_S3_FILE_OVERWRITE = False
    
    # O Supabase precisa de path-style addressing
    AWS_S3_ADDRESSING_STYLE = "path"
    
    # Para o frontend acessar as imagens publicamente via URL
    AWS_DEFAULT_ACL = 'public-read'
    AWS_QUERYSTRING_AUTH = False  # Deixa as URLs limpas sem assinatura temporária
    
    # Custom domain para servir URLs da API pública ao invés da S3 API
    # Extrai o domínio base (ex: sskogiwqtdwpxffrhkwv.supabase.co) do endpoint
    endpoint = AWS_S3_ENDPOINT_URL.replace('https://', '').split('/')[0]
    AWS_S3_CUSTOM_DOMAIN = f"{endpoint}/storage/v1/object/public/{AWS_STORAGE_BUCKET_NAME}"

    # Arquivos privados (selfies de verificação): sem ACL pública, acessados só
    # pelo Django Admin. Recomendado: um bucket PRIVADO separado no Supabase
    # (SUPABASE_PRIVATE_BUCKET_NAME). Sem ele, usa uma pasta do bucket atual.
    STORAGES["private"] = {
        "BACKEND": "storages.backends.s3boto3.S3Boto3Storage",
        "OPTIONS": {
            "bucket_name": os.environ.get('SUPABASE_PRIVATE_BUCKET_NAME', AWS_STORAGE_BUCKET_NAME),
            "location": "private",
            "default_acl": "private",
            "querystring_auth": True,
            "custom_domain": None,
            "file_overwrite": False,
        },
    }
else:
    # Fallback para desenvolvimento local
    MEDIA_URL = 'media/'
    MEDIA_ROOT = BASE_DIR / 'media'
    STORAGES = {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        # Fora do MEDIA_ROOT: nunca é servido publicamente
        "private": {
            "BACKEND": "django.core.files.storage.FileSystemStorage",
            "OPTIONS": {"location": str(BASE_DIR / 'private_media')},
        },
    }

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        # JWT + registro da última atividade (no máximo 1 escrita a cada 5 min)
        'apps.accounts.authentication.ActivityJWTAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ),
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle'
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': '20/min',
        'user': '100/min',
        'login': '5/min',
        'refresh': '30/min',
        'register': '3/min',
        'like': '30/min',
        'safety': '20/hour',
        'email_code': '5/hour',
        'verification': '5/day',
    }
}

from datetime import timedelta
SIMPLE_JWT = {
    # Access curto: se vazar, vale por pouco tempo. O app renova sozinho (api.js).
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=30),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=30),
    'ROTATE_REFRESH_TOKENS': True,
    # Cada refresh usado é revogado; logout e troca de senha revogam os demais.
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': False,
    'ALGORITHM': 'HS256',
    'SIGNING_KEY': SECRET_KEY,
    'AUTH_HEADER_TYPES': ('Bearer',),
    'AUTH_TOKEN_CLASSES': ('rest_framework_simplejwt.tokens.AccessToken',),
}

# =============================================
# Cache — compartilhado entre instâncias quando há Redis
# =============================================
# 'default' fica em memória (limites de requisição: muito acesso, pouco valor
# em compartilhar, e não gasta a cota do Upstash).
# 'shared' usa o Redis quando existe: presença no chat precisa ser vista por
# todas as instâncias do Cloud Run para não mandar push duplicado.
CACHES = {
    'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'},
}
if os.environ.get('REDIS_URL'):
    CACHES['shared'] = {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': os.environ['REDIS_URL'].strip().strip('"\''),
        'KEY_PREFIX': 'onematch',
        'TIMEOUT': 300,
    }
else:
    CACHES['shared'] = {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'shared',
    }

# =============================================
# Logging — erros visíveis nos logs do Cloud Run, sem dados pessoais
# =============================================
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'simple': {'format': '{levelname} {name}: {message}', 'style': '{'},
    },
    'handlers': {
        'console': {'class': 'logging.StreamHandler', 'formatter': 'simple'},
    },
    'root': {'handlers': ['console'], 'level': 'WARNING'},
    'loggers': {
        'apps': {'handlers': ['console'], 'level': os.environ.get('APP_LOG_LEVEL', 'INFO'), 'propagate': False},
    },
}

# Configuração do Django Channels (Redis)
raw_redis_url = (os.environ.get('REDIS_URL') or 'redis://127.0.0.1:6379').strip().strip('"\'')

# Diagnóstico no log de inicialização: qual Redis esta instância usa (sem a senha)
if os.environ.get('K_REVISION'):  # só no Cloud Run
    from urllib.parse import urlsplit as _urlsplit
    _r = _urlsplit(raw_redis_url)
    print(f'[INFO] Revisao {os.environ["K_REVISION"]} usando Redis {_r.scheme}://{_r.hostname}:{_r.port}', flush=True)

# Para Upstash, certifique-se de que a URL começa com rediss:// se usar TLS
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.pubsub.RedisPubSubChannelLayer",
        "CONFIG": {
            "hosts": [raw_redis_url],
            # RedisPubSubChannelLayer é muito mais resiliente para serviços como Upstash
            # pois usa Pub/Sub em vez de BZPOPMIN (que sofre timeouts em conexões ociosas).
        },
    },
}

# =============================================
# E-mail (códigos de recuperação de senha e confirmação de e-mail)
# =============================================
# Sem EMAIL_HOST o código é impresso no log (console), o que basta na fase de
# testes. Para enviar de verdade, defina EMAIL_HOST, EMAIL_HOST_USER,
# EMAIL_HOST_PASSWORD (ex.: Brevo, Resend, SES) e DEFAULT_FROM_EMAIL.
if os.environ.get('EMAIL_HOST'):
    EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
    EMAIL_HOST = os.environ['EMAIL_HOST']
    EMAIL_PORT = int(os.environ.get('EMAIL_PORT', '587'))
    EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER', '')
    EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD', '')
    EMAIL_USE_TLS = os.environ.get('EMAIL_USE_TLS', 'True').lower() in ('true', '1', 'yes')
    EMAIL_TIMEOUT = 10
else:
    EMAIL_BACKEND = 'django.core.mail.backends.console.EmailBackend'
DEFAULT_FROM_EMAIL = os.environ.get('DEFAULT_FROM_EMAIL', 'OneMatch <no-reply@onematch.app>')
