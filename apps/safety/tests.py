"""Testes de bloqueio, denúncia e moderação."""
import pytest
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import Profile
from apps.matching.models import Match
from apps.safety.models import Block, Report
from apps.safety.services import deactivate_reported_user


def _match(man, woman):
    from apps.chat.models import Conversation
    match = Match.objects.create(user_1=man, user_2=woman)
    Profile.objects.filter(user__in=[man, woman]).update(has_active_match=True)
    Conversation.objects.create(match=match)
    return match


@pytest.mark.django_db
class TestBlocks:
    def test_block_ends_match_and_lists(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        client = auth_client(man)
        resp = client.post('/api/safety/blocks/', {'user_id': woman.id}, format='json')
        assert resp.status_code == 201
        match.refresh_from_db()
        assert match.status == 'unmatched' and match.unmatch_reason == 'blocked'
        assert Profile.objects.filter(user__in=[man, woman], has_active_match=False).count() == 2

        listed = client.get('/api/safety/blocks/').data
        assert [b['user_id'] for b in listed] == [woman.id]
        assert 'email' not in listed[0]

        # idempotente
        assert client.post('/api/safety/blocks/', {'user_id': woman.id}, format='json').status_code == 201
        assert Block.objects.count() == 1

    def test_unblock(self, couple, auth_client):
        man, woman = couple
        Block.objects.create(blocker=man, blocked=woman)
        assert auth_client(man).delete(f'/api/safety/blocks/{woman.id}/').status_code == 204
        assert not Block.objects.exists()

    def test_cannot_block_self_or_unknown(self, make_user, auth_client):
        user = make_user()
        client = auth_client(user)
        assert client.post('/api/safety/blocks/', {'user_id': user.id}, format='json').status_code == 400
        assert client.post('/api/safety/blocks/', {'user_id': 999999}, format='json').status_code == 404


@pytest.mark.django_db
class TestReports:
    def test_report_links_match_and_blocks_by_default(self, couple, auth_client):
        man, woman = couple
        match = _match(man, woman)
        resp = auth_client(woman).post(
            '/api/safety/reports/', {'user_id': man.id, 'reason': 'harassment', 'details': 'Mensagens ofensivas'},
            format='json',
        )
        assert resp.status_code == 201, resp.data
        report = Report.objects.get()
        assert report.reporter == woman and report.reported == man
        assert report.match_id == match.id
        assert Block.objects.filter(blocker=woman, blocked=man).exists()

    def test_report_without_block(self, couple, auth_client):
        man, woman = couple
        resp = auth_client(woman).post(
            '/api/safety/reports/', {'user_id': man.id, 'reason': 'fake_profile', 'block': False}, format='json',
        )
        assert resp.status_code == 201
        assert not Block.objects.exists()

    def test_invalid_reason(self, couple, auth_client):
        man, woman = couple
        resp = auth_client(woman).post('/api/safety/reports/', {'user_id': man.id, 'reason': 'xyz'}, format='json')
        assert resp.status_code == 400

    def test_deactivate_reported_user(self, couple, auth_client, api_client):
        man, woman = couple
        match = _match(man, woman)
        refresh = RefreshToken.for_user(man)
        Report.objects.create(reporter=woman, reported=man, reason='harassment')

        deactivate_reported_user(man)

        man.refresh_from_db()
        match.refresh_from_db()
        assert man.is_active is False
        assert match.status == 'unmatched'
        assert Report.objects.get().status == 'action_taken'
        resp = api_client.post('/api/auth/login/refresh/', {'refresh': str(refresh)}, format='json')
        assert resp.status_code == 401
