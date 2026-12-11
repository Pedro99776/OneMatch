"""Testes do Match Único: likes, match, limites, encerramento e expiração."""
from datetime import timedelta

import pytest
from django.core.management import call_command
from django.utils import timezone

from apps.accounts.models import Profile
from apps.chat.models import Conversation, Message
from apps.matching.models import Like, Match
from apps.matching.services import FREE_DAILY_LIKES, MatchService, expire_match_if_due
from apps.safety.models import Block


def like(client, target, **extra):
    return client.post('/api/matching/like/', {'to_user_id': target.id, **extra}, format='json')


def make_match(man, woman, auth_client):
    like(auth_client(man), woman)
    resp = like(auth_client(woman), man)
    assert resp.status_code == 200 and resp.data['is_match']
    return Match.objects.get(pk=resp.data['match_id'])


@pytest.mark.django_db
class TestLikes:
    def test_one_way_like_is_not_a_match(self, couple, auth_client):
        man, woman = couple
        resp = like(auth_client(man), woman)
        assert resp.status_code == 200
        assert resp.data['is_match'] is False
        assert Like.objects.filter(from_user=man, to_user=woman, is_active=True).exists()

    def test_mutual_like_creates_match_and_conversation(self, couple, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        assert match.status == 'active'
        assert Conversation.objects.filter(match=match).exists()
        assert Profile.objects.filter(user__in=[man, woman], has_active_match=True).count() == 2
        assert not Like.objects.filter(is_active=True).exists()

    def test_cannot_like_with_active_match(self, couple, make_user, auth_client):
        man, woman = couple
        make_match(man, woman, auth_client)
        other = make_user(gender='F', looking_for='M')
        resp = like(auth_client(man), other)
        assert resp.status_code == 403
        assert resp.data['code'] == 'has_active_match'

    def test_target_with_active_match_is_unavailable(self, couple, make_user, auth_client):
        man, woman = couple
        make_match(man, woman, auth_client)
        rival = make_user(gender='M', looking_for='F')
        resp = like(auth_client(rival), woman)
        assert resp.status_code == 409
        assert resp.data['code'] == 'target_unavailable'

    def test_like_completing_third_party_match_is_blocked(self, make_user, auth_client):
        """A curtiu B e C. B e C curtem A de volta: só um match pode nascer."""
        a = make_user(gender='M', looking_for='F')
        b = make_user(gender='F', looking_for='M')
        c = make_user(gender='F', looking_for='M')
        like(auth_client(a), b)
        like(auth_client(a), c)
        assert like(auth_client(b), a).data['is_match'] is True
        resp = like(auth_client(c), a)
        assert resp.status_code == 409
        assert Match.objects.filter(status='active').count() == 1

    def test_incompatible_gender_is_unavailable(self, make_user, auth_client):
        man = make_user(gender='M', looking_for='F')
        other_man = make_user(gender='M', looking_for='F')
        resp = like(auth_client(man), other_man)
        assert resp.status_code == 409

    def test_paused_and_blocked_targets_are_unavailable(self, couple, make_user, auth_client):
        man, woman = couple
        Profile.objects.filter(user=woman).update(is_paused=True)
        assert like(auth_client(man), woman).status_code == 409

        other = make_user(gender='F', looking_for='M')
        Block.objects.create(blocker=other, blocked=man)
        assert like(auth_client(man), other).status_code == 409

    def test_daily_limit_for_free_users(self, make_user, auth_client):
        man = make_user(gender='M', looking_for='F')
        client = auth_client(man)
        for _ in range(FREE_DAILY_LIKES):
            target = make_user(gender='F', looking_for='F')  # não curte de volta
            Profile.objects.filter(user=target).update(looking_for='M')
            assert like(client, target).status_code == 200
        extra = make_user(gender='F', looking_for='M')
        resp = like(client, extra)
        assert resp.status_code == 429
        assert resp.data['code'] == 'daily_limit'

    def test_like_comments_become_first_messages(self, couple, auth_client):
        man, woman = couple
        like(auth_client(man), woman, comment='Também amo trilhas!', comment_target='prompt:1')
        resp = like(auth_client(woman), man, comment='Oi! Qual a sua favorita?')
        match = Match.objects.get(pk=resp.data['match_id'])
        msgs = list(Message.objects.filter(conversation__match=match).order_by('id'))
        assert [m.content for m in msgs] == ['Também amo trilhas!', 'Oi! Qual a sua favorita?']
        assert all(m.kind == Message.KIND_LIKE_COMMENT for m in msgs)
        assert msgs[0].context == 'prompt:1'
        assert msgs[0].sender_id == man.id

    def test_cannot_like_self(self, make_user, auth_client):
        user = make_user()
        assert like(auth_client(user), user).status_code == 400


@pytest.mark.django_db
class TestCurrentMatch:
    def test_partner_payload_has_no_private_data(self, couple, auth_client):
        man, woman = couple
        make_match(man, woman, auth_client)
        resp = auth_client(man).get('/api/matching/current/')
        assert resp.status_code == 200
        flat = str(resp.data)
        assert woman.email not in flat
        assert 'latitude' not in flat and 'last_login' not in flat
        assert resp.data['has_conversation_started'] is False
        assert resp.data['first_message_deadline']
        for key in ('profile_user_1', 'profile_user_2'):
            assert resp.data[key]['activity_status'] in ('online', 'recent', 'away')

    def test_no_match_returns_204(self, make_user, auth_client):
        assert auth_client(make_user()).get('/api/matching/current/').status_code == 204


@pytest.mark.django_db
class TestUnmatch:
    def test_unmatch_with_reason_and_farewell(self, couple, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        resp = auth_client(man).post(
            f'/api/matching/{match.id}/unmatch/',
            {'reason': 'no_chemistry', 'farewell': 'Foi bom conversar, boa sorte!'}, format='json',
        )
        assert resp.status_code == 200
        match.refresh_from_db()
        assert match.status == 'unmatched'
        assert match.unmatch_reason == 'no_chemistry'
        assert match.unmatched_by == man
        assert Profile.objects.filter(user__in=[man, woman], has_active_match=False).count() == 2
        farewell = Message.objects.get(conversation__match=match, kind=Message.KIND_FAREWELL)
        assert farewell.sender == man

        ended = auth_client(woman).get('/api/matching/last-ended/')
        assert ended.status_code == 200
        assert ended.data['ended_by_me'] is False
        assert ended.data['farewell'] == 'Foi bom conversar, boa sorte!'

    def test_invalid_reason_and_long_farewell(self, couple, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        client = auth_client(man)
        assert client.post(f'/api/matching/{match.id}/unmatch/', {'reason': 'xyz'}, format='json').status_code == 400
        assert client.post(
            f'/api/matching/{match.id}/unmatch/', {'farewell': 'x' * 301}, format='json'
        ).status_code == 400

    def test_outsider_cannot_unmatch(self, couple, make_user, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        outsider = make_user()
        assert auth_client(outsider).post(f'/api/matching/{match.id}/unmatch/').status_code == 404
        match.refresh_from_db()
        assert match.status == 'active'


@pytest.mark.django_db
class TestExpiry:
    def _age_match(self, match, hours):
        Match.objects.filter(pk=match.pk).update(created_at=timezone.now() - timedelta(hours=hours))
        match.refresh_from_db()

    def test_match_without_messages_expires_after_48h(self, couple, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        assert expire_match_if_due(match) is False  # ainda no prazo
        self._age_match(match, 49)
        assert expire_match_if_due(match) is True
        match.refresh_from_db()
        assert match.status == 'expired'
        assert match.unmatch_reason == 'first_message_timeout'
        assert Profile.objects.filter(user__in=[man, woman], has_active_match=False).count() == 2

    def test_like_comment_does_not_count_as_first_message(self, couple, auth_client):
        man, woman = couple
        like(auth_client(man), woman, comment='Oi!')
        resp = like(auth_client(woman), man)
        match = Match.objects.get(pk=resp.data['match_id'])
        self._age_match(match, 49)
        assert expire_match_if_due(match) is True

    def test_text_message_keeps_match(self, couple, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        Message.objects.create(conversation=match.conversation, sender=man, content='Oi!')
        self._age_match(match, 72)
        assert expire_match_if_due(match) is False

    def test_lazy_expiry_on_current_match(self, couple, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        self._age_match(match, 49)
        assert auth_client(woman).get('/api/matching/current/').status_code == 204

    def test_management_command(self, couple, auth_client):
        man, woman = couple
        match = make_match(man, woman, auth_client)
        self._age_match(match, 49)
        call_command('expire_matches')
        match.refresh_from_db()
        assert match.status == 'expired'


@pytest.mark.django_db
class TestPass:
    def test_pass_is_idempotent(self, couple, auth_client):
        man, woman = couple
        client = auth_client(man)
        assert client.post('/api/matching/pass/', {'to_user_id': woman.id}, format='json').status_code == 200
        assert client.post('/api/matching/pass/', {'to_user_id': woman.id}, format='json').status_code == 200


@pytest.mark.django_db
def test_service_unmatch_by_none_frees_profiles(couple, auth_client):
    man, woman = couple
    match = make_match(man, woman, auth_client)
    assert MatchService.unmatch(None, match.id, reason='blocked') is True
    assert MatchService.get_active_match(man) is None
