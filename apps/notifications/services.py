import os
import logging
import firebase_admin
from firebase_admin import credentials, messaging

logger = logging.getLogger(__name__)

# Inicializa o Firebase Admin SDK (apenas uma vez)
_firebase_app = None


def _get_firebase_app():
    """Retorna a instância do Firebase Admin, inicializando se necessário."""
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app

    cred_path = os.environ.get('FIREBASE_CREDENTIALS_PATH')
    if not cred_path:
        logger.warning(
            "FIREBASE_CREDENTIALS_PATH não configurado. "
            "Push notifications não serão enviadas."
        )
        return None

    if not os.path.exists(cred_path):
        logger.warning(
            f"Arquivo de credenciais Firebase não encontrado: {cred_path}. "
            "Push notifications não serão enviadas."
        )
        return None

    try:
        cred = credentials.Certificate(cred_path)
        _firebase_app = firebase_admin.initialize_app(cred)
        logger.info("Firebase Admin SDK inicializado com sucesso.")
        return _firebase_app
    except Exception as e:
        logger.error(f"Erro ao inicializar Firebase Admin SDK: {e}")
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
        logger.debug(f"Nenhum device token ativo para {user.email}")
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
            f"Push enviado para {user.email}: "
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
        logger.error(f"Erro ao enviar push para {user.email}: {e}")
