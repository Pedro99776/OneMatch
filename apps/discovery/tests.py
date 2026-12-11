"""Testes do feed: privacidade, exclusões e relaxamento de filtros."""
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.accounts.models import Profile
from apps.matching.models import Like, Match, Pass
from apps.safety.models import Block

FEED = '/api/discover/feed/'


@pytest.fixture
def viewer(make_user):
    return make_user(gender='M', looking_for='F')


@pytest.mark.django_db
class TestFeedPrivacy:
    def test_feed_hides_private_fields(self, viewer, make_user, auth_client):
        make_user(gender='F', looking_for='M', latitude=-23.56, longitude=-46.64)
        resp = auth_client(viewer).get(FEED)
        assert resp.status_code == 200
        item = resp.data['results'][0]
        for private in ('latitude', 'longitude', 'filter_education', 'min_age_preference',
                        'max_distance_km', 'email'):
            assert private not in item
        assert item['age'] == 30
        assert item['distance_km'] >= 1
        assert 'is_verified' in item

    def test_identical_coordinates_do_not_break_distance(self, viewer, make_user, auth_client):
        # Mesmas coordenadas do viewer (fixture padrão): ACOS(1.0000000002) quebrava
        make_user(gender='F', looking_for='M')
        resp = auth_client(viewer).get(FEED)
        assert resp.status_code == 200
        assert resp.data['results'][0]['distance_km'] == 1


@pytest.mark.django_db
class TestFeedExclusions:
    def _ids(self, viewer, auth_client, **params):
        resp = auth_client(viewer).get(FEED, params)
        assert resp.status_code == 200
        return {p['id'] for p in resp.data['results']}, resp.data

    def test_basic_exclusions(self, viewer, make_user, auth_client):
        visible = make_user(gender='F', looking_for='M')
        wrong_gender = make_user(gender='M', looking_for='M')
        not_into_men = make_user(gender='F', looking_for='F')
        incomplete = make_user(gender='F', looking_for='M', complete=False)
        paused = make_user(gender='F', looking_for='M', is_paused=True)
        in_match = make_user(gender='F', looking_for='M', has_active_match=True)
        inactive = make_user(gender='F', looking_for='M')
        inactive.is_active = False
        inactive.save()

        ids, data = self._ids(viewer, auth_client)
        assert ids == {visible.profile.id}
        assert data['relaxed_filters'] is False
        for hidden in (wrong_gender, not_into_men, incomplete, paused, in_match, inactive):
            assert hidden.profile.id not in ids

    def test_blocks_in_both_directions(self, viewer, make_user, auth_client):
        blocked_by_me = make_user(gender='F', looking_for='M')
        blocked_me = make_user(gender='F', looking_for='M')
        Block.objects.create(blocker=viewer, blocked=blocked_by_me)
        Block.objects.create(blocker=blocked_me, blocked=viewer)
        ids, _ = self._ids(viewer, auth_client)
        assert ids == set()

    def test_pending_like_recent_pass_and_exclude_param(self, viewer, make_user, auth_client):
        liked = make_user(gender='F', looking_for='M')
        passed = make_user(gender='F', looking_for='M')
        old_pass = make_user(gender='F', looking_for='M')
        seen = make_user(gender='F', looking_for='M')
        Like.objects.create(from_user=viewer, to_user=liked)
        Pass.objects.create(from_user=viewer, to_user=passed)
        Pass.objects.create(from_user=viewer, to_user=old_pass)
        Pass.objects.filter(to_user=old_pass).update(created_at=timezone.now() - timedelta(days=91))

        ids, _ = self._ids(viewer, auth_client, exclude=f'{seen.id},abc,')
        assert ids == {old_pass.profile.id}

    def test_reencounter_cooldown(self, viewer, make_user, auth_client):
        ex = make_user(gender='F', looking_for='M')
        Match.objects.create(
            user_1=viewer, user_2=ex, status='unmatched', unmatched_at=timezone.now() - timedelta(days=10),
        )
        ids, _ = self._ids(viewer, auth_client)
        assert ex.profile.id not in ids

        Match.objects.filter(user_2=ex).update(unmatched_at=timezone.now() - timedelta(days=91))
        ids, _ = self._ids(viewer, auth_client)
        assert ex.profile.id in ids

    def test_user_with_active_match_gets_empty_feed(self, viewer, make_user, auth_client):
        make_user(gender='F', looking_for='M')
        Profile.objects.filter(user=viewer).update(has_active_match=True)
        _, data = self._ids(viewer, auth_client)
        assert data['results'] == []

    def test_paused_user_sees_paused_flag(self, viewer, make_user, auth_client):
        make_user(gender='F', looking_for='M')
        Profile.objects.filter(user=viewer).update(is_paused=True)
        _, data = self._ids(viewer, auth_client)
        assert data == {'results': [], 'relaxed_filters': False, 'paused': True}


@pytest.mark.django_db
class TestFeedFilters:
    def test_age_preferences_are_bidirectional(self, viewer, make_user, auth_client):
        # viewer tem 30 anos e aceita 18-99
        too_old_for_her = make_user(gender='F', looking_for='M', age=25, max_age_preference=28)
        ok = make_user(gender='F', looking_for='M', age=27)
        resp = auth_client(viewer).get(FEED)
        ids = {p['id'] for p in resp.data['results']}
        assert ids == {ok.profile.id}
        assert too_old_for_her.profile.id not in ids

    def test_distance_filter_and_relaxed_fallback(self, viewer, make_user, auth_client):
        Profile.objects.filter(user=viewer).update(max_distance_km=10)
        far = make_user(gender='F', looking_for='M', latitude=-22.90, longitude=-43.20)  # Rio
        resp = auth_client(viewer).get(FEED)
        # Ninguém dentro de 10 km: volta só com gênero e avisa o app
        assert resp.data['relaxed_filters'] is True
        assert [p['id'] for p in resp.data['results']] == [far.profile.id]
        assert resp.data['results'][0]['distance_km'] is None

        near = make_user(gender='F', looking_for='M', latitude=-23.56, longitude=-46.64)
        resp = auth_client(viewer).get(FEED)
        assert resp.data['relaxed_filters'] is False
        assert [p['id'] for p in resp.data['results']] == [near.profile.id]

    def test_advanced_filters_keep_unfilled_profiles(self, viewer, make_user, auth_client):
        Profile.objects.filter(user=viewer).update(filter_min_height=170, filter_religion=['catolico'])
        tall = make_user(gender='F', looking_for='M', height_cm=175, religion='catolico')
        short = make_user(gender='F', looking_for='M', height_cm=160)
        unfilled = make_user(gender='F', looking_for='M')
        other_religion = make_user(gender='F', looking_for='M', religion='ateu')
        ids = {p['id'] for p in auth_client(viewer).get(FEED).data['results']}
        assert ids == {tall.profile.id, unfilled.profile.id}
        assert short.profile.id not in ids and other_religion.profile.id not in ids
