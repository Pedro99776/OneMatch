import json
import logging
import os

import firebase_admin
from firebase_admin import credentials, messaging

logger = logging.getLogger(__name__)

# Inicializa o Firebase Admin SDK (apenas uma vez)
_firebase_app = None
_firebase_unavailable = False


def _load_credentials():
    """
    Ordem de busca da credencial do Firebase Admin:
      1. FIREBASE_CREDENTIALS_JSON: conteúdo do JSON (ideal para o Secret
         Manager do Cloud Run exposto como variável de ambiente);
      2. FIREBASE_CREDENTIALS_PATH: caminho de um arquivo (uso local, ou
         secret montado como arquivo).
    """
    raw_json = os.environ.get('FIREBASE_CREDENTIALS_JSON')
    if raw_json:
        try:
            return credentials.Certificate(json.loads(raw_json))
        except (ValueError, TypeError) as e:
            logger.error(f"FIREBASE_CREDENTIALS_JSON inválido: {e}")
            return None

    cred_path = os.environ.get('FIREBASE_CREDENTIALS_PATH')
    if cred_path and os.path.exists(cred_path):
        return credentials.Certificate(cred_path)

    if cred_path:
        logger.warning(f"Arquivo de credenciais Firebase não encontrado: {cred_path}")
    else:
        logger.warning("Credenciais do Firebase não configuradas. Push notifications desativadas.")
    return None


def _get_firebase_app():
    """Retorna a instância do Firebase Admin, inicializando se necessário."""
    global _firebase_app, _firebase_unavailable
    if _firebase_app is not None:
        return _firebase_app
    if _firebase_unavailable:
        return None

    try:
        cred = _load_credentials()
        if cred is None:
            _firebase_unavailable = True
            return None
        _firebase_app = firebase_admin.initialize_app(cred)
        logger.info("Firebase Admin SDK inicializado com sucesso.")
        return _firebase_app
    except Exception as e:
        logger.error(f"Erro ao inicializar Firebase Admin SDK: {e}")
        _firebase_unavailable = True
        return None


def send_push_to_user(user, title, body, data=None):
    """
    Envia push notification para todos os dispositivos ativos de um usuário.

    Args:
        user: Instância do CustomUser
        title: Título da notificação
        body: Corpo da notificação
        data: Dict com dados extras (ex: {'type': 'match_created', 'match_id': '123'})
    """
    app = _get_firebase_app()
    if app is None:
        return

    from apps.accounts.models import DeviceToken
    tokens = list(
        DeviceToken.objects.filter(user=user, is_active=True)
        .values_list('token', flat=True)
    )

    if not tokens:
        logger.debug(f"Nenhum device token ativo para o usuário {user.pk}")
        return

    # Converte data values para string (FCM exige strings)
    str_data = {k: str(v) for k, v in (data or {}).items()}

    # Cria a mensagem multicast para todos os devices do usuário
    message = messaging.MulticastMessage(
        tokens=tokens,
        notification=messaging.Notification(
            title=title,
            body=body,
        ),
        data=str_data,
        android=messaging.AndroidConfig(
            priority='high',
            notification=messaging.AndroidNotification(
                icon='ic_notification',
                color='#8b5cf6',  # Purple do OneMatch
                channel_id='matches',
            ),
        ),
        apns=messaging.APNSConfig(
            payload=messaging.APNSPayload(
                aps=messaging.Aps(
                    badge=1,
                    sound='default',
                ),
            ),
        ),
    )

    try:
        response = messaging.send_each_for_multicast(message, app=app)
        logger.info(
            f"Push para o usuário {user.pk}: "
            f"{response.success_count} sucesso, {response.failure_count} falha"
        )

        # Desativa tokens inválidos (token expirado, app desinstalado, etc.)
        if response.failure_count > 0:
            for idx, send_response in enumerate(response.responses):
                if send_response.exception is not None:
                    error_code = getattr(send_response.exception, 'code', '')
                    if error_code in (
                        'NOT_FOUND',
                        'UNREGISTERED',
                        'INVALID_ARGUMENT',
                    ):
                        DeviceToken.objects.filter(token=tokens[idx]).update(
                            is_active=False
                        )
                        logger.info(
                            f"Token desativado (erro {error_code}): {tokens[idx][:20]}..."
                        )
    except Exception as e:
        logger.error(f"Erro ao enviar push para o usuário {user.pk}: {e}")
