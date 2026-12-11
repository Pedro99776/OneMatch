"""
Códigos de 6 dígitos por e-mail: recuperar senha e confirmar e-mail.

- Só o hash do código fica no banco (mesmo esquema das senhas do Django).
- Vale 15 minutos e aceita no máximo 5 tentativas.
- Pedir um código novo invalida os anteriores do mesmo tipo.
"""
import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.mail import send_mail
from django.utils import timezone

from .models import EmailCode

logger = logging.getLogger(__name__)

CODE_TTL = timedelta(minutes=15)
MAX_ATTEMPTS = 5

_SUBJECTS = {
    EmailCode.PURPOSE_PASSWORD_RESET: 'Seu código para redefinir a senha do OneMatch',
    EmailCode.PURPOSE_VERIFY_EMAIL: 'Confirme seu e-mail no OneMatch',
}
_INTROS = {
    EmailCode.PURPOSE_PASSWORD_RESET: 'Use este código para criar uma nova senha:',
    EmailCode.PURPOSE_VERIFY_EMAIL: 'Use este código para confirmar seu e-mail:',
}


def issue_code(user, purpose):
    """Gera, guarda (hash) e envia um código novo. Devolve o código em texto."""
    now = timezone.now()
    EmailCode.objects.filter(user=user, purpose=purpose, used_at__isnull=True).update(used_at=now)
    code = f'{secrets.randbelow(1_000_000):06d}'
    EmailCode.objects.create(
        user=user, purpose=purpose,
        code_hash=make_password(code), expires_at=now + CODE_TTL,
    )
    body = (
        f'Olá!\n\n{_INTROS[purpose]}\n\n    {code}\n\n'
        'O código vale por 15 minutos. Se não foi você quem pediu, ignore este e-mail: '
        'sua conta continua segura.\n\nEquipe OneMatch'
    )
    try:
        send_mail(_SUBJECTS[purpose], body, settings.DEFAULT_FROM_EMAIL, [user.email])
    except Exception:  # noqa: BLE001 - falha de SMTP não pode virar erro 500 nem vazar se o e-mail existe
        logger.exception('Falha ao enviar código por e-mail (usuário %s)', user.pk)
    return code


def consume_code(user, purpose, code):
    """
    Confere o código mais recente ainda válido. Em caso de acerto, marca como
    usado e devolve True. Cada erro conta uma tentativa.
    """
    code = (code or '').strip()
    entry = (
        EmailCode.objects
        .filter(user=user, purpose=purpose, used_at__isnull=True, expires_at__gt=timezone.now())
        .order_by('-created_at')
        .first()
    )
    if entry is None or entry.attempts >= MAX_ATTEMPTS or not code:
        return False
    if not check_password(code, entry.code_hash):
        entry.attempts += 1
        entry.save(update_fields=['attempts'])
        return False
    entry.used_at = timezone.now()
    entry.save(update_fields=['used_at'])
    return True
