import logging
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.tokens import user_from_ws_ticket

User = get_user_model()
logger = logging.getLogger(__name__)


@database_sync_to_async
def get_user_from_ticket(ticket):
    return user_from_ws_ticket(ticket) or AnonymousUser()


@database_sync_to_async
def get_user_from_token(token_key):
    """
    Compatibilidade com versões antigas do app, que mandam o JWT na URL.
    Versões novas usam ?ticket= (ver apps/accounts/tokens.py).
    """
    try:
        access = AccessToken(token_key)
        return (
            User.objects.select_related('profile')
            .filter(id=access['user_id'], is_active=True)
            .first()
        ) or AnonymousUser()
    except (InvalidToken, TokenError, KeyError):
        logger.debug('WebSocket recusado: token inválido ou expirado')
        return AnonymousUser()


class JWTAuthMiddleware:
    """
    Autentica o WebSocket pela query string:
      ws://host/ws/chat/1/?ticket=<ticket de 60s>   (preferido)
      ws://host/ws/chat/1/?token=<access JWT>       (legado)
    """
    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        params = parse_qs(scope.get('query_string', b'').decode())

        if params.get('ticket'):
            scope['user'] = await get_user_from_ticket(params['ticket'][0])
        elif params.get('token'):
            scope['user'] = await get_user_from_token(params['token'][0])
        else:
            scope['user'] = AnonymousUser()

        return await self.inner(scope, receive, send)


def JWTAuthMiddlewareStack(inner):
    return JWTAuthMiddleware(inner)
