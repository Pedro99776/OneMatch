"""Testes do encontro marcado e da pergunta a dois."""
from datetime import timedelta

import pytest
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.utils import timezone

from apps.accounts.models import Profile
from apps.chat import events
from apps.chat.models import Conversation, DateProposal, Message, PairAnswer
from apps.chat.pair_question import QUESTIONS, build_state
from apps.matching.models import Match


def _match(man, woman):
    match = Match.objects.create(user_1=man, user_2=woman)
    Profile.objects.filter(user__in=[man, woman]).update(has_active_match=True)
    Conversation.objects.create(match=match)
    return match


def _when(hours=26):
    return (timezone.now() + timedelta(hours=hours)).isoformat()


@pytest.fixture
def inline_events(monkeypatch):
    """Avisos rodam na hora (sem thread) e os pushes ficam guardados."""
    sent = []
    monkeypatch.setattr(events, 'in_background', lambda fn, *args: fn(*args))
    monkeypatch.setattr(
        'apps.notifications.services.send_push_to_user',
        lambda user, title, body, data=None: sent.append({'user_id': user.id, 'title': title, 'body': body}),
    )
    return sent


def _listen(group):
    layer = get_channel_layer()
    channel = async_to_sync(layer.new_channel)()
    async_to_sync(layer.group_add)(group, channel)
    return lambda: async_to_sync(layer.receive)(channel)


# ---------------------------------------------------------------------------
# Encontro marcado
# ---------------------------------------------------------------------------

@pytest.mark.django_db
class TestDateProposal:
    def propose(self, client, match, **data):
        body = {'place': 'Café no sebo do Borges', 'area': 'Pinheiros, São Paulo', 'starts_at': _when(), **data}
        return client.post(f'/api/chat/{match.id}/dates/', body, format='json')

    def test_propose_creates_card_message(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        resp = self.propose(auth_client(man), match)
        assert resp.status_code == 201
        msg = resp.data['message']
        assert msg['kind'] == 'date_proposal' and msg['content'] == 'Café no sebo do Borges'
        assert msg['date']['status'] == 'pending' and msg['date']['proposer_id'] == man.id
        assert msg['date']['area'] == 'Pinheiros, São Paulo'

        # O histórico traz o card, e mensagens comuns vêm com date = None
        Message.objects.create(conversation=match.conversation, sender=woman, content='Oi')
        history = auth_client(woman).get(f'/api/chat/{match.id}/messages/').data
        assert history[0]['date']['place'] == 'Café no sebo do Borges'
        assert history[1]['date'] is None

    def test_validation(self, couple, make_user, auth_client):
        man, woman = couple
        match = _match(man, woman)
        client = auth_client(man)
        assert self.propose(client, match, place=' ').status_code == 400
        assert self.propose(client, match, starts_at='amanhã').status_code == 400
        assert self.propose(client, match, starts_at=_when(-1)).status_code == 400
        assert self.propose(client, match, starts_at=_when(24 * 70)).status_code == 400
        assert self.propose(client, match, place='x' * 81).status_code == 400
        assert self.propose(auth_client(make_user()), match).status_code == 403
        match.status = 'unmatched'
        match.save()
        assert self.propose(client, match).status_code == 409
        assert not DateProposal.objects.exists()

    def test_new_proposal_replaces_pending_one(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        first = self.propose(auth_client(man), match).data['message']
        # "Outro horário": a outra pessoa propõe de novo
        resp = self.propose(auth_client(woman), match, starts_at=_when(50))
        assert resp.status_code == 201 and resp.data['replaced'] == [first['id']]
        statuses = dict(DateProposal.objects.values_list('message_id', 'status'))
        assert statuses == {first['id']: 'replaced', resp.data['message']['id']: 'pending'}

    def test_accept_decline_cancel_rules(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        mine = auth_client(man)
        theirs = auth_client(woman)
        msg_id = self.propose(mine, match).data['message']['id']
        url = f'/api/chat/{match.id}/dates/{msg_id}/'

        assert mine.post(url, {'action': 'accept'}, format='json').status_code == 403
        assert theirs.post(url, {'action': 'cancel'}, format='json').status_code == 403
        assert theirs.post(url, {'action': 'voar'}, format='json').status_code == 400
        resp = theirs.post(url, {'action': 'accept'}, format='json')
        assert resp.status_code == 200 and resp.data['date']['status'] == 'accepted'
        assert resp.data['date']['responded_at']
        assert theirs.post(url, {'action': 'decline'}, format='json').status_code == 409
        # Combinado: qualquer um dos dois desmarca
        assert theirs.post(url, {'action': 'cancel'}, format='json').data['date']['status'] == 'cancelled'
        assert mine.post(url, {'action': 'cancel'}, format='json').status_code == 409

        other_id = self.propose(mine, match).data['message']['id']
        resp = mine.post(f'/api/chat/{match.id}/dates/{other_id}/', {'action': 'cancel'}, format='json')
        assert resp.data['date']['status'] == 'cancelled'
        assert theirs.post(f'/api/chat/{match.id}/dates/999999/', {'action': 'accept'}, format='json').status_code == 404

    def test_past_proposal_cannot_be_accepted(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        msg_id = self.propose(auth_client(man), match).data['message']['id']
        DateProposal.objects.update(starts_at=timezone.now() - timedelta(minutes=1))
        resp = auth_client(woman).post(f'/api/chat/{match.id}/dates/{msg_id}/', {'action': 'accept'}, format='json')
        assert resp.status_code == 409

    def test_daily_limit(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        client = auth_client(man)
        for _ in range(10):
            assert self.propose(client, match).status_code == 201
        assert self.propose(client, match).status_code == 429

    def test_events_reach_room_and_absent_partner(self, couple, auth_client, inline_events, django_capture_on_commit_callbacks):
        man, woman = couple
        match = _match(man, woman)
        room = _listen(f'chat_{match.id}')
        inbox = _listen(f'user_notifications_{woman.id}')

        with django_capture_on_commit_callbacks(execute=True):
            msg = self.propose(auth_client(man), match).data['message']
        event = room()
        assert event['type'] == 'chat_message' and event['msg_id'] == msg['id']
        assert event['date']['place'] == 'Café no sebo do Borges' and event['replaced'] == []
        notice = inbox()['message']
        assert notice['type'] == 'new_message' and notice['message']['date']['status'] == 'pending'
        assert inline_events[-1]['user_id'] == woman.id
        assert 'Café no sebo do Borges' in inline_events[-1]['body']

        with django_capture_on_commit_callbacks(execute=True):
            auth_client(woman).post(f'/api/chat/{match.id}/dates/{msg["id"]}/', {'action': 'accept'}, format='json')
        event = room()
        assert event == {'type': 'date_status', 'message_id': msg['id'], 'date': event['date']}
        assert event['date']['status'] == 'accepted'
        assert inline_events[-1]['user_id'] == man.id and 'topou' in inline_events[-1]['body']


# ---------------------------------------------------------------------------
# Pergunta a dois
# ---------------------------------------------------------------------------

@pytest.mark.django_db
class TestPairQuestion:
    def current(self, client):
        return client.get('/api/chat/current/').data['match']['pair_question']

    def answer(self, client, match, text):
        return client.post(f'/api/chat/{match.id}/pair-question/', {'answer': text}, format='json')

    def test_answers_appear_only_when_both_answered(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        mine, theirs = auth_client(man), auth_client(woman)

        state = self.current(mine)
        assert state['question'] == QUESTIONS[match.id % len(QUESTIONS)]
        assert state['my_answer'] is None and not state['they_answered'] and not state['revealed']

        resp = self.answer(mine, match, '  Um pastel de feira.  ')
        assert resp.status_code == 200
        assert resp.data['pair_question']['my_answer'] == 'Um pastel de feira.'
        assert resp.data['pair_question']['their_answer'] is None

        # A outra pessoa sabe que ele respondeu, mas não vê o quê
        state = self.current(theirs)
        assert state['they_answered'] and state['their_answer'] is None and not state['revealed']
        assert self.answer(mine, match, 'De novo').status_code == 409

        resp = self.answer(theirs, match, 'Moqueca.')
        assert resp.data['pair_question']['revealed']
        assert resp.data['pair_question']['their_answer'] == 'Um pastel de feira.'
        state = self.current(mine)
        assert state['revealed'] and state['their_answer'] == 'Moqueca.' and state['my_answer'] == 'Um pastel de feira.'

    def test_validation_and_access(self, couple, make_user, auth_client):
        man, woman = couple
        match = _match(man, woman)
        assert self.answer(auth_client(man), match, '   ').status_code == 400
        assert self.answer(auth_client(man), match, 'x' * 281).status_code == 400
        assert self.answer(auth_client(make_user()), match, 'Oi').status_code == 403
        assert not PairAnswer.objects.exists()

    def test_window_closes_after_48h(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        self.answer(auth_client(man), match, 'Pastel.')
        # Conversa começou (senão o match expira) e o prazo da pergunta passou
        Message.objects.create(conversation=match.conversation, sender=man, content='Oi')
        Match.objects.filter(id=match.id).update(created_at=timezone.now() - timedelta(hours=49))
        assert self.answer(auth_client(woman), match, 'Moqueca.').status_code == 409
        # Sem as duas respostas, a pergunta some
        assert self.current(auth_client(man)) is None

    def test_state_for_each_side(self):
        deadline = timezone.now() + timedelta(hours=1)
        assert build_state('P?', deadline, None, 'B')['their_answer'] is None
        assert build_state('P?', deadline, 'A', 'B')['their_answer'] == 'B'
        late = timezone.now() + timedelta(hours=2)
        assert build_state('P?', deadline, 'A', None, now=late) is None
        assert build_state('P?', deadline, 'A', 'B', now=late)['revealed']

    def test_event_is_filtered_per_person(self, couple, auth_client, inline_events, django_capture_on_commit_callbacks):
        man, woman = couple
        match = _match(man, woman)
        room = _listen(f'chat_{match.id}')
        with django_capture_on_commit_callbacks(execute=True):
            self.answer(auth_client(man), match, 'Pastel.')
        event = room()
        assert event['type'] == 'pair_question_status'
        assert event['answers'] == {str(man.id): 'Pastel.'}
        assert inline_events[-1]['user_id'] == woman.id and 'Responda para ver' in inline_events[-1]['body']


@pytest.mark.django_db(transaction=True)
async def test_socket_delivers_cards_and_filtered_answers(couple, monkeypatch):
    """No socket: o card do encontro chega inteiro e a pergunta a dois chega filtrada para cada um."""
    from asgiref.sync import sync_to_async
    from channels.routing import URLRouter
    from channels.testing import WebsocketCommunicator

    from apps.chat.dates import propose
    from apps.chat.pair_question import answer
    from apps.chat.routing import websocket_urlpatterns

    monkeypatch.setattr(events, 'in_background', lambda fn, *args: fn(*args))
    monkeypatch.setattr('apps.notifications.services.send_push_to_user', lambda *a, **k: None)
    man, woman = couple
    match = await sync_to_async(_match)(man, woman)

    async def connect(user):
        comm = WebsocketCommunicator(URLRouter(websocket_urlpatterns), f'/ws/chat/{match.id}/')
        comm.scope['user'] = user
        assert (await comm.connect())[0]
        return comm

    async def next_of(comm, kind):
        while True:
            data = await comm.receive_json_from(timeout=2)
            if data['type'] == kind:
                return data

    a, b = await connect(man), await connect(woman)
    # Fora de um request não há commit para esperar: o aviso sai na hora
    monkeypatch.setattr(events, 'after_commit', lambda fn, *args: fn(*args))

    await sync_to_async(propose)(man, match.id, {'place': 'Parque', 'starts_at': _when()})
    card = await next_of(b, 'chat_message')
    assert card['kind'] == 'date_proposal' and card['date']['place'] == 'Parque' and card['replaced'] == []

    await sync_to_async(answer)(man, match.id, 'Pastel.')
    seen_by_her = (await next_of(b, 'pair_question'))['pair_question']
    seen_by_him = (await next_of(a, 'pair_question'))['pair_question']
    assert seen_by_her['they_answered'] and seen_by_her['their_answer'] is None
    assert seen_by_him['my_answer'] == 'Pastel.' and not seen_by_him['they_answered']

    await sync_to_async(answer)(woman, match.id, 'Moqueca.')
    seen_by_him = (await next_of(a, 'pair_question'))['pair_question']
    assert seen_by_him['revealed'] and seen_by_him['their_answer'] == 'Moqueca.'

    await a.disconnect()
    await b.disconnect()
