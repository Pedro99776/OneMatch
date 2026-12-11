"""Testes do chat: histórico paginado e o WebSocket (consumer)."""
import pytest
from channels.routing import URLRouter
from channels.testing import WebsocketCommunicator

from apps.accounts.models import Profile
from apps.accounts.tokens import make_ws_ticket
from apps.chat import presence
from apps.chat.middleware import JWTAuthMiddlewareStack
from apps.chat.models import Conversation, Message, MessageReaction
from apps.chat.routing import websocket_urlpatterns
from apps.matching.models import Match
from apps.matching.services import MatchService


def _match(man, woman):
    match = Match.objects.create(user_1=man, user_2=woman)
    Profile.objects.filter(user__in=[man, woman]).update(has_active_match=True)
    Conversation.objects.create(match=match)
    return match


# ---------------------------------------------------------------------------
# REST
# ---------------------------------------------------------------------------

@pytest.mark.django_db
class TestMessageHistory:
    def test_pagination(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        conv = match.conversation
        Message.objects.bulk_create([
            Message(conversation=conv, sender=man if i % 2 else woman, content=f'msg {i}') for i in range(120)
        ])
        client = auth_client(man)
        page1 = client.get(f'/api/chat/{match.id}/messages/').data
        assert len(page1) == 50
        assert page1[-1]['content'] == 'msg 119'  # mais nova por último
        page2 = client.get(f'/api/chat/{match.id}/messages/', {'before': page1[0]['id']}).data
        assert len(page2) == 50 and page2[-1]['content'] == 'msg 69'
        page3 = client.get(f'/api/chat/{match.id}/messages/', {'before': page2[0]['id']}).data
        assert len(page3) == 20 and page3[0]['content'] == 'msg 0'

    def test_outsider_forbidden_and_bad_param(self, couple, make_user, auth_client):
        man, woman = couple
        match = _match(man, woman)
        assert auth_client(make_user()).get(f'/api/chat/{match.id}/messages/').status_code == 403
        assert auth_client(man).get(f'/api/chat/{match.id}/messages/', {'before': 'x'}).status_code == 400

    def test_message_payload_has_kind_and_reactions(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        msg = Message.objects.create(conversation=match.conversation, sender=man, content='Oi')
        MessageReaction.objects.create(message=msg, user=woman, emoji='❤️')
        item = auth_client(man).get(f'/api/chat/{match.id}/messages/').data[0]
        assert item['kind'] == 'text'
        assert item['reactions'] == {str(woman.id): '❤️'} or item['reactions'] == {woman.id: '❤️'}


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------

async def _recv(comm, timeout=1):
    """Próxima mensagem do socket, pulando os avisos de presença."""
    while True:
        data = await comm.receive_json_from(timeout=timeout)
        if data.get('type') != 'presence':
            return data


def _communicator(match_id, user):
    comm = WebsocketCommunicator(URLRouter(websocket_urlpatterns), f'/ws/chat/{match_id}/')
    comm.scope['user'] = user
    return comm


@pytest.fixture
def pushes(monkeypatch):
    sent = []

    def fake_push(user, title, body, data=None):
        sent.append({'user_id': user.id, 'title': title, 'body': body, 'data': data})
    monkeypatch.setattr('apps.notifications.services.send_push_to_user', fake_push)
    return sent


@pytest.mark.django_db(transaction=True)
class TestChatConsumer:
    async def _connect(self, match_id, user):
        comm = _communicator(match_id, user)
        connected, _ = await comm.connect()
        return comm, connected

    async def test_outsider_and_anonymous_are_refused(self, couple, make_user):
        from asgiref.sync import sync_to_async
        from django.contrib.auth.models import AnonymousUser
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        outsider = await sync_to_async(make_user)()
        for user in (outsider, AnonymousUser()):
            comm, connected = await self._connect(match.id, user)
            assert not connected
        comm, connected = await self._connect('abc', man)
        assert not connected

    async def test_message_flow_with_client_id(self, couple, pushes):
        from asgiref.sync import sync_to_async
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        a, ok_a = await self._connect(match.id, man)
        b, ok_b = await self._connect(match.id, woman)
        assert ok_a and ok_b

        await a.send_json_to({'type': 'chat_message', 'message': '  Oi!  ', 'client_id': 'tmp-1'})
        mine = await _recv(a)
        theirs = await _recv(b)
        assert mine['message'] == 'Oi!' and mine['client_id'] == 'tmp-1'
        assert theirs['message'] == 'Oi!' and theirs['client_id'] is None
        assert mine['msg_id'] == theirs['msg_id']
        # a outra pessoa está com o chat aberto: sem push
        assert pushes == []

        await a.disconnect()
        await b.disconnect()
        count = await sync_to_async(Message.objects.filter(conversation__match=match).count)()
        assert count == 1

    async def test_push_when_recipient_absent_respects_preview(self, couple, pushes):
        from asgiref.sync import sync_to_async
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        await sync_to_async(Profile.objects.filter(user=woman).update)(push_show_preview=False)
        a, _ = await self._connect(match.id, man)
        await a.send_json_to({'type': 'chat_message', 'message': 'Segredo', 'client_id': 'x'})
        await _recv(a)
        await a.disconnect()
        assert len(pushes) == 1
        assert pushes[0]['user_id'] == woman.id
        assert 'Segredo' not in pushes[0]['body']

    async def test_absent_recipient_gets_message_on_notifications_channel(self, couple, pushes):
        from asgiref.sync import sync_to_async
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        notif = WebsocketCommunicator(URLRouter(websocket_urlpatterns), '/ws/notifications/')
        notif.scope['user'] = woman
        assert (await notif.connect())[0]

        a, _ = await self._connect(match.id, man)
        await a.send_json_to({'type': 'chat_message', 'message': 'Oi, tudo bem?', 'client_id': 'n-1'})
        mine = await _recv(a)
        event = await notif.receive_json_from(timeout=2)
        assert event['type'] == 'new_message' and event['match_id'] == match.id
        msg = event['message']
        assert msg['id'] == mine['msg_id'] and msg['content'] == 'Oi, tudo bem?'
        assert msg['sender_id'] == man.id and msg['reactions'] == {} and msg['is_read'] is False
        assert len(pushes) == 1
        await a.disconnect()
        await notif.disconnect()

    async def test_presence_is_live(self, couple, pushes):
        from asgiref.sync import sync_to_async
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        a, _ = await self._connect(match.id, man)
        # Entrou sozinho: a outra pessoa não está na conversa
        assert await a.receive_json_from() == {'type': 'presence', 'user_id': woman.id, 'present': False}
        b, _ = await self._connect(match.id, woman)
        # Quem chega vê que o outro já está; quem estava é avisado da chegada
        assert await b.receive_json_from() == {'type': 'presence', 'user_id': man.id, 'present': True}
        assert await a.receive_json_from() == {'type': 'presence', 'user_id': woman.id, 'present': True}
        # Segunda conexão da mesma pessoa saindo não a tira da conversa
        b2, _ = await self._connect(match.id, woman)
        await b2.receive_json_from()
        await a.receive_json_from()
        await b2.disconnect()
        assert await a.receive_nothing(timeout=0.3)
        await b.disconnect()
        assert await a.receive_json_from() == {'type': 'presence', 'user_id': woman.id, 'present': False}
        await a.disconnect()

    async def test_present_recipient_gets_no_notification_copy(self, couple, pushes):
        from asgiref.sync import sync_to_async
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        notif = WebsocketCommunicator(URLRouter(websocket_urlpatterns), '/ws/notifications/')
        notif.scope['user'] = woman
        assert (await notif.connect())[0]
        a, _ = await self._connect(match.id, man)
        b, _ = await self._connect(match.id, woman)
        await a.send_json_to({'type': 'chat_message', 'message': 'Oi', 'client_id': 'n-2'})
        await _recv(a)
        await _recv(b)
        assert await notif.receive_nothing(timeout=0.5)
        assert pushes == []
        for c in (a, b, notif):
            await c.disconnect()

    async def test_limits(self, couple, pushes):
        from asgiref.sync import sync_to_async
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        a, _ = await self._connect(match.id, man)

        await a.send_json_to({'type': 'chat_message', 'message': 'x' * 2001, 'client_id': 'long'})
        err = await _recv(a)
        assert err['type'] == 'error' and err['code'] == 'too_long' and err['client_id'] == 'long'

        for i in range(15):
            await a.send_json_to({'type': 'chat_message', 'message': f'm{i}'})
            await _recv(a)
        await a.send_json_to({'type': 'chat_message', 'message': 'demais', 'client_id': 'r'})
        err = await _recv(a)
        assert err['code'] == 'rate_limited'

        await a.send_to(text_data='não é json')
        err = await _recv(a)
        assert err['code'] == 'invalid_payload'
        await a.disconnect()

    async def test_ping_reaction_and_presence(self, couple, pushes):
        from asgiref.sync import sync_to_async
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        msg = await sync_to_async(Message.objects.create)(conversation=match.conversation, sender=woman, content='Oi')
        a, _ = await self._connect(match.id, man)
        assert await sync_to_async(presence.is_present)(match.id, man.id)

        await a.send_json_to({'type': 'ping'})
        assert (await _recv(a))['type'] == 'pong'

        await a.send_json_to({'type': 'reaction', 'message_id': msg.id, 'emoji': '🔥'})
        event = await _recv(a)
        assert event == {'type': 'reaction', 'message_id': msg.id, 'user_id': man.id, 'emoji': '🔥'}
        assert await sync_to_async(MessageReaction.objects.filter(message=msg, emoji='🔥').exists)()

        await a.send_json_to({'type': 'reaction', 'message_id': msg.id, 'emoji': '💩'})
        assert (await _recv(a))['code'] == 'invalid_reaction'

        await a.send_json_to({'type': 'reaction', 'message_id': msg.id, 'emoji': None})
        await _recv(a)
        assert not await sync_to_async(MessageReaction.objects.filter(message=msg).exists)()

        await a.disconnect()
        assert not await sync_to_async(presence.is_present)(match.id, man.id)

    async def test_match_ended_closes_socket(self, couple, pushes):
        from asgiref.sync import sync_to_async
        from apps.matching.services import notify_match_ended
        man, woman = couple
        match = await sync_to_async(_match)(man, woman)
        b, _ = await self._connect(match.id, woman)

        await sync_to_async(MatchService.unmatch)(man, match.id, reason='no_chemistry')
        # Nos testes o on_commit roda na hora (transaction=True); por garantia:
        refreshed = await sync_to_async(Match.objects.select_related('user_1', 'user_2').get)(pk=match.id)
        await sync_to_async(notify_match_ended)(refreshed, man)

        event = await _recv(b)
        assert event['type'] == 'match_ended' and event['ended_by'] == man.id
        output = await b.receive_output()
        assert output['type'] == 'websocket.close'


@pytest.mark.django_db(transaction=True)
async def test_ticket_middleware(couple):
    from asgiref.sync import sync_to_async
    man, woman = couple
    match = await sync_to_async(_match)(man, woman)
    ticket = await sync_to_async(make_ws_ticket)(man)
    app = JWTAuthMiddlewareStack(URLRouter(websocket_urlpatterns))

    good = WebsocketCommunicator(app, f'/ws/chat/{match.id}/?ticket={ticket}')
    connected, _ = await good.connect()
    assert connected
    await good.disconnect()

    bad = WebsocketCommunicator(app, f'/ws/chat/{match.id}/?ticket=forjado')
    connected, _ = await bad.connect()
    assert not connected


# ---------------------------------------------------------------------------
# Abertura do chat num pedido só
# ---------------------------------------------------------------------------

@pytest.mark.django_db
class TestCurrentChat:
    def test_returns_match_and_latest_messages(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        Message.objects.bulk_create([
            Message(conversation=match.conversation, sender=man if i % 2 else woman, content=f'msg {i}') for i in range(60)
        ])
        data = auth_client(woman).get('/api/chat/current/').data
        assert data['match']['id'] == match.id
        assert data['match']['has_conversation_started'] is True
        assert len(data['messages']) == 50 and data['messages'][-1]['content'] == 'msg 59'
        same = auth_client(woman).get('/api/matching/current/').data
        assert same['id'] == match.id and same['last_message_at'] == data['match']['last_message_at']

    def test_no_match_is_204(self, couple, auth_client):
        man, _ = couple
        assert auth_client(man).get('/api/chat/current/').status_code == 204

    def test_expired_on_open(self, couple, auth_client):
        from datetime import timedelta
        from django.utils import timezone
        man, woman = couple
        match = _match(man, woman)
        Match.objects.filter(pk=match.pk).update(created_at=timezone.now() - timedelta(days=3))
        assert auth_client(man).get('/api/chat/current/').status_code == 204
        match.refresh_from_db()
        assert match.status == 'expired'

    def test_few_queries(self, couple, auth_client, django_assert_max_num_queries):
        man, woman = couple
        match = _match(man, woman)
        Message.objects.create(conversation=match.conversation, sender=man, content='Oi')
        client = auth_client(woman)
        with django_assert_max_num_queries(6):
            assert client.get('/api/chat/current/').status_code == 200
