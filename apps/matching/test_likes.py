"""Aba Curtidas: o que aparece, o que fica escondido e a curtida grátis do dia."""
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.accounts.models import ProfilePrompt
from apps.matching.models import Like, LikeReveal, Pass
from apps.safety.models import Block

URL = '/api/matching/likes/received/'


@pytest.fixture
def me(make_user):
    return make_user(gender='F', looking_for='M')


def like_from(make_user, to, minutes_ago, **fields):
    liker = make_user(gender='M', looking_for='F')
    like = Like.objects.create(from_user=liker, to_user=to, **fields)
    Like.objects.filter(id=like.id).update(created_at=timezone.now() - timedelta(minutes=minutes_ago))
    return liker, like


def get(auth_client, user):
    resp = auth_client(user).get(URL)
    assert resp.status_code == 200
    return resp.data


def test_destaque_e_mensagem_sempre_aparecem_e_a_mais_antiga_sai_gratis(me, make_user, auth_client):
    oldest, oldest_like = like_from(make_user, me, 300)
    _, newer_like = like_from(make_user, me, 200)
    star, _ = like_from(make_user, me, 100, like_type='super')
    prompt = ProfilePrompt.objects.create(profile=me.profile, question='Não vivo sem...', answer='Café')
    writer, _ = like_from(make_user, me, 50, comment='Eu também!', comment_target=f'prompt:{prompt.id}')

    data = get(auth_client, me)
    by_id = {item['id']: item for item in data['results']}
    visible_users = {item['profile']['user_id'] for item in data['results'] if item['visible']}

    assert visible_users == {oldest.id, star.id, writer.id}
    assert by_id[oldest_like.id]['free_reveal'] is True
    assert by_id[newer_like.id] == {'id': newer_like.id, 'visible': False, 'created_at': by_id[newer_like.id]['created_at']}
    writer_item = next(i for i in data['results'] if i['visible'] and i['profile']['user_id'] == writer.id)
    assert writer_item['comment'] == 'Eu também!'
    assert writer_item['target'] == {'type': 'prompt', 'question': 'Não vivo sem...', 'answer': 'Café'}
    assert data['locked_count'] == 1 and data['next_free_tomorrow'] is True
    # Mais nova primeiro
    assert data['results'][0]['id'] == writer_item['id']


def test_a_escolha_do_dia_nao_muda_ao_recarregar(me, make_user, auth_client):
    like_from(make_user, me, 300)
    like_from(make_user, me, 200)
    first = get(auth_client, me)
    second = get(auth_client, me)
    assert [i['visible'] for i in first['results']] == [i['visible'] for i in second['results']]
    assert LikeReveal.objects.filter(user=me).count() == 1


def test_no_dia_seguinte_libera_mais_uma_e_a_de_ontem_continua(me, make_user, auth_client):
    _, a = like_from(make_user, me, 300)
    _, b = like_from(make_user, me, 200)
    get(auth_client, me)
    LikeReveal.objects.filter(like=a).update(revealed_on=timezone.localdate() - timedelta(days=1))
    data = get(auth_client, me)
    assert {i['id'] for i in data['results'] if i['visible']} == {a.id, b.id}
    assert data['locked_count'] == 0 and data['next_free_tomorrow'] is False


def test_premium_ve_todas(me, make_user, auth_client):
    like_from(make_user, me, 300)
    like_from(make_user, me, 200)
    me.is_premium = True
    me.save(update_fields=['is_premium'])
    data = get(auth_client, me)
    assert all(i['visible'] for i in data['results']) and data['locked_count'] == 0


def test_passados_bloqueados_e_indisponiveis_saem(me, make_user, auth_client):
    passed, _ = like_from(make_user, me, 300, like_type='super')
    Pass.objects.create(from_user=me, to_user=passed)
    blocker, _ = like_from(make_user, me, 200, like_type='super')
    Block.objects.create(blocker=blocker, blocked=me)
    busy, _ = like_from(make_user, me, 100, like_type='super')
    busy.profile.has_active_match = True
    busy.profile.save(update_fields=['has_active_match'])
    keep, _ = like_from(make_user, me, 50, like_type='super')

    data = get(auth_client, me)
    assert [i['profile']['user_id'] for i in data['results']] == [keep.id]


def test_curtidas_enviadas(me, make_user, auth_client):
    other = make_user(gender='M', looking_for='F')
    paused = make_user(gender='M', looking_for='F', is_paused=True)
    Like.objects.create(from_user=me, to_user=other, comment='Oi!')
    Like.objects.create(from_user=me, to_user=paused, like_type='super')
    Like.objects.create(from_user=me, to_user=make_user(gender='M', looking_for='F'), is_active=False)

    resp = auth_client(me).get('/api/matching/likes/sent/')
    assert resp.status_code == 200
    items = {i['profile']['user_id']: i for i in resp.data['results']}
    assert set(items) == {other.id, paused.id}
    assert items[other.id]['comment'] == 'Oi!' and items[other.id]['available'] is True
    assert items[paused.id]['is_super'] is True and items[paused.id]['available'] is False
