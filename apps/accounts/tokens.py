"""Emissão e revogação de tokens de sessão e de WebSocket."""
from django.contrib.auth import get_user_model
from django.core import signing
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

WS_TICKET_SALT = 'onematch.ws-ticket'
WS_TICKET_MAX_AGE = 60  # segundos: só precisa durar até o socket abrir


def issue_tokens(user):
    """Par novo de tokens para o aparelho atual."""
    refresh = RefreshToken.for_user(user)
    return {'access': str(refresh.access_token), 'refresh': str(refresh)}


def revoke_all_refresh_tokens(user):
    """
    Revoga todos os refresh tokens do usuário (todos os aparelhos).
    Os access tokens já emitidos expiram sozinhos em até 30 minutos.
    """
    for outstanding in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=outstanding)


def make_ws_ticket(user):
    """
    Ticket curto para abrir o WebSocket. Substitui o JWT na URL: se o endereço
    aparecer em algum log, o ticket já expirou em 1 minuto.
    """
    return signing.dumps({'uid': user.pk}, salt=WS_TICKET_SALT, compress=True)


def user_from_ws_ticket(ticket):
    """Devolve o usuário ativo do ticket, ou None se inválido/expirado."""
    try:
        data = signing.loads(ticket, salt=WS_TICKET_SALT, max_age=WS_TICKET_MAX_AGE)
    except signing.BadSignature:
        return None
    User = get_user_model()
    return (
        User.objects.select_related('profile')
        .filter(pk=data.get('uid'), is_active=True)
        .first()
    )
