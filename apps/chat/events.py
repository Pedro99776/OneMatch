"""
Avisos do chat que saem de uma ação feita por REST (encontro, pergunta a dois).

Tudo roda depois do commit e numa thread à parte: a resposta para quem fez a
ação não espera o Redis nem o Firebase.
"""
import logging
import threading

from asgiref.sync import async_to_sync
from django.db import connection, transaction

from . import presence

logger = logging.getLogger(__name__)


def _run(fn, args):
    try:
        fn(*args)
    except Exception as e:  # aviso é um extra: o dado já está salvo
        logger.warning(f'Falha ao avisar pelo chat: {e}')
    finally:
        connection.close()  # a thread tem a própria conexão


def in_background(fn, *args):
    threading.Thread(target=_run, args=(fn, args), daemon=True).start()


def after_commit(fn, *args):
    transaction.on_commit(lambda: in_background(fn, *args))


def announce(match_id, other_user_id, event, notice=None, push=None):
    """
    Manda `event` para a sala da conversa. Se a outra pessoa não está com o
    chat aberto, também manda `notice` pelo canal de avisos do app e o push
    (title, body, data).
    """
    from channels.layers import get_channel_layer

    layer = get_channel_layer()
    if layer:
        async_to_sync(layer.group_send)(f'chat_{match_id}', event)
    if presence.is_present(match_id, other_user_id):
        return
    if notice and layer:
        async_to_sync(layer.group_send)(
            f'user_notifications_{other_user_id}', {'type': 'notification_message', 'message': notice},
        )
    if push:
        from django.contrib.auth import get_user_model
        from apps.notifications.services import send_push_to_user

        recipient = get_user_model().objects.select_related('profile').filter(pk=other_user_id).first()
        if recipient:
            title, body, data = push
            # Quem escondeu a prévia das notificações recebe um aviso genérico
            if not getattr(getattr(recipient, 'profile', None), 'push_show_preview', True):
                title, body = 'OneMatch', 'Você tem novidades na conversa.'
            send_push_to_user(recipient, title, body, data=data)
