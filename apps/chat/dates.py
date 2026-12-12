"""
Encontro marcado: propor lugar, dia e hora dentro da conversa.

A proposta vira uma mensagem do tipo date_proposal com um card. A outra pessoa
topa ou recusa; quem propôs pode cancelar enquanto ninguém respondeu, e
qualquer um dos dois desmarca um encontro já combinado. Uma proposta nova
substitui a que ainda estava pendente ("Outro horário").
"""
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from . import events
from .models import Conversation, DateProposal, Message

MIN_LEAD = timedelta(minutes=30)      # proposta para daqui a pelo menos 30 min
MAX_AHEAD = timedelta(days=60)        # e no máximo dois meses
MAX_PROPOSALS_PER_DAY = 10
PLACE_MAX = 80
AREA_MAX = 120

RESPONSES = {
    'accept': DateProposal.STATUS_ACCEPTED,
    'decline': DateProposal.STATUS_DECLINED,
    'cancel': DateProposal.STATUS_CANCELLED,
}


class DateError(Exception):
    def __init__(self, detail, status=400):
        super().__init__(detail)
        self.detail = detail
        self.status = status


def serialize_date(proposal):
    return {
        'id': proposal.id,
        'status': proposal.status,
        'place': proposal.place,
        'area': proposal.area,
        'starts_at': proposal.starts_at.isoformat(),
        'proposer_id': proposal.proposer_id,
        'responded_at': proposal.responded_at.isoformat() if proposal.responded_at else None,
    }


def _display_name(match, user):
    # Os perfis vêm junto com a conversa: sem consulta extra
    member = match.user_1 if match.user_1_id == user.id else match.user_2
    profile = getattr(member, 'profile', None)
    return (profile.display_name if profile else '') or user.username


def _active_conversation(user, match_id):
    conversation = (
        Conversation.objects.select_related('match__user_1__profile', 'match__user_2__profile')
        .filter(match_id=match_id, match__status='active')
        .first()
    )
    if not conversation:
        raise DateError('Este match foi encerrado.', 409)
    match = conversation.match
    if user.id not in (match.user_1_id, match.user_2_id):
        raise DateError('Acesso negado ou chat não existe.', 403)
    return conversation


def _clean(data):
    place = str(data.get('place') or '').strip()
    area = str(data.get('area') or '').strip()
    if len(place) < 2:
        raise DateError('Diga o lugar do encontro.')
    if len(place) > PLACE_MAX:
        raise DateError(f'O lugar pode ter no máximo {PLACE_MAX} caracteres.')
    if len(area) > AREA_MAX:
        raise DateError(f'O endereço pode ter no máximo {AREA_MAX} caracteres.')

    raw = data.get('starts_at')
    starts_at = parse_datetime(raw) if isinstance(raw, str) else None
    if starts_at is None:
        raise DateError('Escolha o dia e a hora.')
    if timezone.is_naive(starts_at):
        starts_at = timezone.make_aware(starts_at)
    now = timezone.now()
    if starts_at < now + MIN_LEAD:
        raise DateError('Escolha um horário daqui a pelo menos 30 minutos.')
    if starts_at > now + MAX_AHEAD:
        raise DateError('Escolha uma data nos próximos dois meses.')
    return place, area, starts_at


def propose(user, match_id, data):
    """Cria a proposta e devolve a mensagem no mesmo formato do histórico."""
    place, area, starts_at = _clean(data)
    conversation = _active_conversation(user, match_id)
    match = conversation.match

    since = timezone.now() - timedelta(days=1)
    if DateProposal.objects.filter(proposer=user, message__created_at__gte=since).count() >= MAX_PROPOSALS_PER_DAY:
        raise DateError('Muitas propostas por hoje. Tente de novo amanhã.', 429)

    with transaction.atomic():
        pending = DateProposal.objects.select_for_update().filter(
            message__conversation=conversation, status=DateProposal.STATUS_PENDING,
        )
        replaced = list(pending.values_list('message_id', flat=True))
        if replaced:
            DateProposal.objects.filter(message_id__in=replaced).update(
                status=DateProposal.STATUS_REPLACED, responded_at=timezone.now(),
            )
        msg = Message.objects.create(
            conversation=conversation, sender=user, content=place, kind=Message.KIND_DATE,
        )
        proposal = DateProposal.objects.create(
            message=msg, proposer=user, place=place, area=area, starts_at=starts_at,
        )

    sender_name = _display_name(match, user)
    payload = {
        'id': msg.id,
        'content': msg.content,
        'created_at': msg.created_at.isoformat(),
        'sender_id': user.id,
        'sender_name': sender_name,
        'is_read': False,
        'kind': msg.kind,
        'context': '',
        'reactions': {},
        'date': serialize_date(proposal),
    }
    other_id = match.other_user_id(user.id)
    event = {
        'type': 'chat_message',
        'message': msg.content,
        'sender_id': user.id,
        'sender_name': sender_name,
        'msg_id': msg.id,
        'created_at': payload['created_at'],
        'kind': msg.kind,
        'client_id': None,
        'date': payload['date'],
        'replaced': replaced,
    }
    notice = {'type': 'new_message', 'match_id': match.id, 'message': payload, 'replaced': replaced}
    push = (sender_name, f'Propôs um encontro: {place}', {'type': 'new_message', 'match_id': str(match.id)})
    events.after_commit(events.announce, match.id, other_id, event, notice, push)
    return payload, replaced


def respond(user, match_id, message_id, action):
    """Topar, recusar, cancelar (quem propôs) ou desmarcar (combinado)."""
    if action not in RESPONSES:
        raise DateError('Ação inválida.')
    conversation = _active_conversation(user, match_id)
    match = conversation.match

    with transaction.atomic():
        proposal = (
            DateProposal.objects.select_for_update()
            .filter(message_id=message_id, message__conversation=conversation)
            .first()
        )
        if not proposal:
            raise DateError('Proposta não encontrada.', 404)
        mine = proposal.proposer_id == user.id

        if action in ('accept', 'decline'):
            if mine:
                raise DateError('Quem responde é a outra pessoa.', 403)
            if proposal.status != DateProposal.STATUS_PENDING:
                raise DateError('Essa proposta já foi respondida.', 409)
            if proposal.starts_at <= timezone.now():
                raise DateError('Esse horário já passou. Proponha outro.', 409)
        elif proposal.status == DateProposal.STATUS_PENDING:
            if not mine:
                raise DateError('Só quem propôs pode cancelar. Você pode recusar.', 403)
        elif proposal.status != DateProposal.STATUS_ACCEPTED:
            raise DateError('Essa proposta não está mais valendo.', 409)

        proposal.status = RESPONSES[action]
        proposal.responded_at = timezone.now()
        proposal.save(update_fields=['status', 'responded_at'])

    date = serialize_date(proposal)
    other_id = match.other_user_id(user.id)
    event = {'type': 'date_status', 'message_id': proposal.message_id, 'date': date}
    notice = {'type': 'date_status', 'match_id': match.id, 'message_id': proposal.message_id, 'date': date}
    name = _display_name(match, user)
    texts = {
        'accept': f'{name} topou o encontro em {proposal.place}.',
        'decline': f'{name} não pode nesse horário. Que tal propor outro?',
        'cancel': f'{name} desmarcou o encontro em {proposal.place}.',
    }
    push = ('Encontro', texts[action], {'type': 'new_message', 'match_id': str(match.id)})
    events.after_commit(events.announce, match.id, other_id, event, notice, push)
    return date
