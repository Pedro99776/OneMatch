"""
Orçamento de consultas ao banco por chamada da API.

A API roda longe do banco (cada consulta é uma ida e volta de ~140 ms), então o
número de consultas é o que mais pesa no tempo de resposta. Estes testes falham
quando uma mudança aumenta esse número, antes de chegar ao servidor.

Se uma chamada ficar mais barata, baixe o limite dela aqui. Se precisar mesmo
de mais consultas, suba o limite e explique no commit.
"""
import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.management.commands.seed_e2e import create_e2e_data

# (rota, quem chama, máximo de consultas). Valores medidos em dez/2026.
BUDGETS = [
    ('/api/auth/me/', 'ana', 2),
    ('/api/auth/profile/me/', 'ana', 6),
    ('/api/discover/feed/', 'ana', 10),
    ('/api/matching/current/', 'bia', 4),
    ('/api/chat/current/', 'bia', 6),
]


@pytest.fixture
def people(db):
    return create_e2e_data()


def _client(user):
    client = APIClient()
    # Token de verdade (não force_authenticate): conta a consulta do usuário, como em produção
    client.credentials(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(user)}')
    return client


@pytest.mark.parametrize('url,who,budget', BUDGETS, ids=[b[0] for b in BUDGETS])
def test_query_budget(people, url, who, budget):
    client = _client(people[who])
    client.get(url)  # aquece caches por processo, como num servidor já em uso
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(url)
    assert response.status_code == 200, response.content[:200]
    used = len(ctx.captured_queries)
    detail = '\n'.join(q['sql'][:160] for q in ctx.captured_queries)
    assert used <= budget, f'{url} fez {used} consultas (limite {budget}):\n{detail}'


def _count(client, url):
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(url)
    assert response.status_code == 200
    return len(ctx.captured_queries), response


def test_feed_queries_do_not_grow_with_profiles(people, make_user, image_file):
    """O feed busca fotos e respostas de todos os perfis de uma vez (sem uma consulta por perfil)."""
    from apps.accounts.models import ProfilePhoto, ProfilePrompt
    client = _client(people['ana'])
    client.get('/api/discover/feed/')
    few, response = _count(client, '/api/discover/feed/')
    shown_before = len(response.data.get('results', response.data))

    for i in range(6):
        man = make_user(gender='M', looking_for='F', age=30 + i)
        ProfilePhoto.objects.create(profile=man.profile, image=image_file(), is_primary=True)
        ProfilePrompt.objects.create(profile=man.profile, question='Não vivo sem...', answer=f'Resposta {i}')
    many, response = _count(client, '/api/discover/feed/')
    shown_after = len(response.data.get('results', response.data))

    assert shown_after > shown_before, 'os perfis novos deveriam aparecer no feed'
    assert many == few, f'o feed fez {few} consultas com {shown_before} perfis e {many} com {shown_after}'
