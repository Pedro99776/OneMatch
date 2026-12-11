from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .models import Block, Report


def is_blocked_between(user_a_id, user_b_id) -> bool:
    return Block.objects.filter(
        Q(blocker_id=user_a_id, blocked_id=user_b_id) | Q(blocker_id=user_b_id, blocked_id=user_a_id)
    ).exists()


def hidden_user_ids(user):
    """IDs que não podem aparecer para o usuário: quem ele bloqueou e quem o bloqueou."""
    made = Block.objects.filter(blocker=user).values_list('blocked_id', flat=True)
    received = Block.objects.filter(blocked=user).values_list('blocker_id', flat=True)
    return set(made) | set(received)


def _end_match_between(user, other):
    from apps.matching.models import Match
    from apps.matching.services import MatchService
    match = Match.objects.filter(
        Q(user_1=user, user_2=other) | Q(user_1=other, user_2=user), status='active'
    ).first()
    if match:
        MatchService.unmatch(user, match.id, reason='blocked')
    return match


@transaction.atomic
def block_user(blocker, blocked):
    """Bloqueia e encerra o match entre os dois, se houver. Idempotente."""
    Block.objects.get_or_create(blocker=blocker, blocked=blocked)
    _end_match_between(blocker, blocked)


@transaction.atomic
def report_user(reporter, reported, reason, details='', also_block=True):
    from apps.matching.models import Match
    last_match = Match.objects.filter(
        Q(user_1=reporter, user_2=reported) | Q(user_1=reported, user_2=reporter)
    ).order_by('-created_at').first()
    report = Report.objects.create(
        reporter=reporter, reported=reported, reason=reason,
        details=(details or '').strip()[:1000], match=last_match,
    )
    if also_block:
        block_user(reporter, reported)
    return report


@transaction.atomic
def deactivate_reported_user(user):
    """
    Ação de moderação: desativa a conta (não consegue mais entrar), encerra a
    sessão em todos os aparelhos e libera quem estava em match com ela.
    """
    from apps.accounts.tokens import revoke_all_refresh_tokens
    from apps.matching.models import Match
    from apps.matching.services import MatchService

    user.is_active = False
    user.save(update_fields=['is_active'])
    revoke_all_refresh_tokens(user)
    user.device_tokens.update(is_active=False)
    for match in Match.objects.filter(Q(user_1=user) | Q(user_2=user), status='active'):
        MatchService.unmatch(None, match.id, reason='blocked')
    Report.objects.filter(reported=user, status=Report.STATUS_OPEN).update(
        status='action_taken', reviewed_at=timezone.now(),
    )
