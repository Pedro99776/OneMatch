"""Testes de conta: cadastro, login, sessão, perfil e fotos."""
import io

import pytest
from PIL import Image
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken

from apps.accounts.models import CustomUser, ProfilePhoto
from apps.accounts.tokens import make_ws_ticket, user_from_ws_ticket
from apps.conftest import years_ago

pytestmark = pytest.mark.django_db


# ---------- Cadastro e login ----------

def test_cadastro_normaliza_email_e_recusa_duplicado(api_client):
    r = api_client.post('/api/auth/register/', {'email': 'Ana@Teste.com', 'password': 'x1'}, format='json')
    assert r.status_code == 201
    assert CustomUser.objects.get().email == 'ana@teste.com'

    r = api_client.post('/api/auth/register/', {'email': 'ANA@teste.com', 'password': 'x2'}, format='json')
    assert r.status_code == 400
    assert 'Já existe' in r.data['email'][0]


def test_cadastro_aceita_senha_simples_por_decisao_de_produto(api_client):
    r = api_client.post('/api/auth/register/', {'email': 'b@teste.com', 'password': '123'}, format='json')
    assert r.status_code == 201


def test_cadastro_recusa_menor_de_idade(api_client):
    r = api_client.post('/api/auth/register/', {
        'email': 'c@teste.com', 'password': 'x', 'date_of_birth': years_ago(16).isoformat(),
    }, format='json')
    assert r.status_code == 400
    assert 'date_of_birth' in r.data


def test_cadastro_nao_permite_definir_data_de_troca(api_client):
    api_client.post('/api/auth/register/', {
        'email': 'd@teste.com', 'password': 'x', 'last_birth_date_change': '2020-01-01T00:00:00Z',
    }, format='json')
    assert CustomUser.objects.get(email='d@teste.com').last_birth_date_change is None


def test_login_ignora_maiusculas_e_tem_mensagem_unica(api_client, make_user):
    make_user(email='maria@teste.com', password='segredo1')
    ok = api_client.post('/api/auth/login/', {'email': 'Maria@Teste.com', 'password': 'segredo1'}, format='json')
    assert ok.status_code == 200
    assert {'access', 'refresh', 'user'} <= set(ok.data)

    wrong_pass = api_client.post('/api/auth/login/', {'email': 'maria@teste.com', 'password': 'x'}, format='json')
    no_user = api_client.post('/api/auth/login/', {'email': 'ninguem@teste.com', 'password': 'x'}, format='json')
    assert wrong_pass.status_code == no_user.status_code == 401
    assert wrong_pass.data['detail'] == no_user.data['detail'] == 'E-mail ou senha incorretos.'


# ---------- Sessão ----------

def _login(api_client, email, password):
    return api_client.post('/api/auth/login/', {'email': email, 'password': password}, format='json').data


def test_refresh_gira_e_revoga_o_anterior(api_client, make_user):
    make_user(email='r@teste.com', password='p1')
    tokens = _login(api_client, 'r@teste.com', 'p1')
    first = api_client.post('/api/auth/login/refresh/', {'refresh': tokens['refresh']}, format='json')
    assert first.status_code == 200 and 'refresh' in first.data
    reused = api_client.post('/api/auth/login/refresh/', {'refresh': tokens['refresh']}, format='json')
    assert reused.status_code == 401


def test_logout_revoga_refresh(api_client, make_user):
    make_user(email='l@teste.com', password='p1')
    tokens = _login(api_client, 'l@teste.com', 'p1')
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    assert api_client.post('/api/auth/logout/', {'refresh': tokens['refresh']}, format='json').status_code == 204
    api_client.credentials()
    r = api_client.post('/api/auth/login/refresh/', {'refresh': tokens['refresh']}, format='json')
    assert r.status_code == 401


def test_trocar_senha_derruba_outros_aparelhos_e_devolve_tokens(api_client, make_user):
    make_user(email='t@teste.com', password='antiga1')
    phone_a = _login(api_client, 't@teste.com', 'antiga1')
    phone_b = _login(api_client, 't@teste.com', 'antiga1')

    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {phone_a['access']}")
    r = api_client.post('/api/auth/profile/change-password/', {
        'current_password': 'antiga1', 'new_password': 'NovaSenha-Forte-2026',
    }, format='json')
    assert r.status_code == 200
    assert {'access', 'refresh'} <= set(r.data)

    api_client.credentials()
    assert api_client.post('/api/auth/login/refresh/', {'refresh': phone_b['refresh']}, format='json').status_code == 401
    assert api_client.post('/api/auth/login/refresh/', {'refresh': r.data['refresh']}, format='json').status_code == 200
    assert BlacklistedToken.objects.count() >= 2


def test_ticket_de_websocket(make_user, auth_client):
    user = make_user()
    r = auth_client(user).post('/api/auth/ws-ticket/')
    assert r.status_code == 200
    assert user_from_ws_ticket(r.data['ticket']) == user
    assert user_from_ws_ticket('adulterado') is None
    user.is_active = False
    user.save()
    assert user_from_ws_ticket(make_ws_ticket(user)) is None


def test_excluir_conta_exige_senha(make_user, auth_client):
    user = make_user(password='minha-senha')
    client = auth_client(user)
    assert client.delete('/api/auth/profile/delete-account/', {}, format='json').status_code == 400
    assert client.delete('/api/auth/profile/delete-account/', {'password': 'errada'}, format='json').status_code == 400
    assert client.delete('/api/auth/profile/delete-account/', {'password': 'minha-senha'}, format='json').status_code == 204
    assert not CustomUser.objects.filter(pk=user.pk).exists()


# ---------- Data de nascimento ----------

def test_alterar_data_de_nascimento(make_user, auth_client):
    user = make_user()
    user.last_birth_date_change = None
    user.save()
    client = auth_client(user)
    assert client.patch('/api/auth/me/', {'date_of_birth': years_ago(15).isoformat()}, format='json').status_code == 400
    assert client.patch('/api/auth/me/', {'date_of_birth': 'ontem'}, format='json').status_code == 400
    assert client.patch('/api/auth/me/', {'date_of_birth': years_ago(25).isoformat()}, format='json').status_code == 200
    # Trava de 90 dias
    assert client.patch('/api/auth/me/', {'date_of_birth': years_ago(26).isoformat()}, format='json').status_code == 400


# ---------- Fotos ----------

def test_upload_remove_exif_e_valida(make_user, auth_client, image_file):
    user = make_user()
    client = auth_client(user)

    r = client.post('/api/auth/profile/photos/', {'image': image_file(exif_gps=True)}, format='multipart')
    assert r.status_code == 201, r.data
    stored = ProfilePhoto.objects.get()
    with stored.image.open('rb') as f:
        assert not Image.open(io.BytesIO(f.read())).getexif()

    fake = image_file()
    fake.file = io.BytesIO(b'nao sou imagem')
    fake.size = 14
    assert client.post('/api/auth/profile/photos/', {'image': fake}, format='multipart').status_code == 400
    assert client.post('/api/auth/profile/photos/', {}, format='multipart').status_code == 400


def test_primeira_foto_vira_principal_e_troca_de_principal_e_unica(make_user, auth_client, image_file):
    user = make_user()
    client = auth_client(user)
    first = client.post('/api/auth/profile/photos/', {'image': image_file()}, format='multipart').data
    second = client.post('/api/auth/profile/photos/', {'image': image_file()}, format='multipart').data
    assert first['is_primary'] is True
    assert second['is_primary'] is False

    r = client.patch(f"/api/auth/profile/photos/{second['id']}/", {'is_primary': True}, format='json')
    assert r.status_code == 200
    primaries = list(ProfilePhoto.objects.filter(is_primary=True).values_list('id', flat=True))
    assert primaries == [second['id']]
    # A principal passa a ser a primeira da ordem
    assert ProfilePhoto.objects.order_by('order').first().id == second['id']


def test_patch_de_foto_nao_troca_imagem(make_user, auth_client, image_file):
    user = make_user()
    client = auth_client(user)
    photo = client.post('/api/auth/profile/photos/', {'image': image_file()}, format='multipart').data
    before = ProfilePhoto.objects.get(pk=photo['id']).image.name
    client.patch(f"/api/auth/profile/photos/{photo['id']}/", {'image': image_file(fmt='PNG'), 'caption': 'oi'}, format='multipart')
    after = ProfilePhoto.objects.get(pk=photo['id'])
    assert after.image.name == before
    assert after.caption == 'oi'


def test_usuario_nao_mexe_em_foto_de_outro(make_user, auth_client, image_file):
    owner, other = make_user(), make_user()
    photo = auth_client(owner).post('/api/auth/profile/photos/', {'image': image_file()}, format='multipart').data
    assert auth_client(other).delete(f"/api/auth/profile/photos/{photo['id']}/").status_code == 404


# ---------- Perfil ----------

def test_perfil_valida_faixas(make_user, auth_client):
    user = make_user()
    client = auth_client(user)
    assert client.patch('/api/auth/profile/me/', {'max_distance_km': 5000}, format='json').status_code == 400
    assert client.patch('/api/auth/profile/me/', {'min_age_preference': 40, 'max_age_preference': 30}, format='json').status_code == 400
    assert client.patch('/api/auth/profile/me/', {'min_age_preference': 16}, format='json').status_code == 400
    assert client.patch('/api/auth/profile/me/', {'height_cm': 400}, format='json').status_code == 400
    assert client.patch('/api/auth/profile/me/', {'max_distance_km': 80, 'height_cm': 175}, format='json').status_code == 200


# ---------------------------------------------------------------------------
# Recuperar senha e confirmar e-mail
# ---------------------------------------------------------------------------
import re as _re

from django.core import mail as _mail


def _code_from_last_email():
    return _re.search(r'\b(\d{6})\b', _mail.outbox[-1].body).group(1)


@pytest.mark.django_db
class TestPasswordReset:
    def test_full_flow_revokes_sessions(self, make_user, api_client):
        user = make_user(email='reset@teste.com')
        old_refresh = api_client.post('/api/auth/login/', {'email': 'reset@teste.com', 'password': 'senha-teste-123'},
                                      format='json').data['refresh']

        resp = api_client.post('/api/auth/password-reset/request/', {'email': 'RESET@teste.com'}, format='json')
        assert resp.status_code == 200
        assert len(_mail.outbox) == 1
        code = _code_from_last_email()

        resp = api_client.post('/api/auth/password-reset/confirm/',
                               {'email': 'reset@teste.com', 'code': code, 'new_password': '1234'}, format='json')
        assert resp.status_code == 200
        user.refresh_from_db()
        assert user.check_password('1234')  # sem regra de força, como no cadastro
        assert user.email_verified is True

        # código de uso único, sessão antiga revogada
        resp = api_client.post('/api/auth/password-reset/confirm/',
                               {'email': 'reset@teste.com', 'code': code, 'new_password': 'outra'}, format='json')
        assert resp.status_code == 400
        assert api_client.post('/api/auth/login/refresh/', {'refresh': old_refresh}, format='json').status_code == 401

    def test_unknown_email_gets_same_answer(self, api_client, db):
        resp = api_client.post('/api/auth/password-reset/request/', {'email': 'ninguem@teste.com'}, format='json')
        assert resp.status_code == 200
        assert _mail.outbox == []

    def test_wrong_codes_lock_after_attempts(self, make_user, api_client):
        make_user(email='lock@teste.com')
        api_client.post('/api/auth/password-reset/request/', {'email': 'lock@teste.com'}, format='json')
        code = _code_from_last_email()
        wrong = '000000' if code != '000000' else '111111'
        for _ in range(5):
            api_client.post('/api/auth/password-reset/confirm/',
                            {'email': 'lock@teste.com', 'code': wrong, 'new_password': 'x'}, format='json')
        # mesmo o código certo não vale mais depois de 5 erros
        resp = api_client.post('/api/auth/password-reset/confirm/',
                               {'email': 'lock@teste.com', 'code': code, 'new_password': 'x'}, format='json')
        assert resp.status_code == 400

    def test_new_code_invalidates_old_one(self, make_user, api_client):
        make_user(email='twice@teste.com')
        api_client.post('/api/auth/password-reset/request/', {'email': 'twice@teste.com'}, format='json')
        first = _code_from_last_email()
        api_client.post('/api/auth/password-reset/request/', {'email': 'twice@teste.com'}, format='json')
        second = _code_from_last_email()
        if first != second:
            resp = api_client.post('/api/auth/password-reset/confirm/',
                                   {'email': 'twice@teste.com', 'code': first, 'new_password': 'x'}, format='json')
            assert resp.status_code == 400
        resp = api_client.post('/api/auth/password-reset/confirm/',
                               {'email': 'twice@teste.com', 'code': second, 'new_password': 'x'}, format='json')
        assert resp.status_code == 200

    def test_expired_code(self, make_user, api_client):
        from datetime import timedelta
        from django.utils import timezone
        from apps.accounts.models import EmailCode
        make_user(email='late@teste.com')
        api_client.post('/api/auth/password-reset/request/', {'email': 'late@teste.com'}, format='json')
        code = _code_from_last_email()
        EmailCode.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        resp = api_client.post('/api/auth/password-reset/confirm/',
                               {'email': 'late@teste.com', 'code': code, 'new_password': 'x'}, format='json')
        assert resp.status_code == 400


@pytest.mark.django_db
class TestEmailVerification:
    def test_verify_email(self, make_user, auth_client):
        user = make_user()
        client = auth_client(user)
        assert client.get('/api/auth/me/').data['email_verified'] is False
        assert client.post('/api/auth/email/verify/request/').status_code == 200
        assert client.post('/api/auth/email/verify/confirm/', {'code': '12'}, format='json').status_code == 400
        code = _code_from_last_email()
        resp = client.post('/api/auth/email/verify/confirm/', {'code': code}, format='json')
        assert resp.status_code == 200 and resp.data['email_verified'] is True
        assert client.get('/api/auth/me/').data['email_verified'] is True


# ---------------------------------------------------------------------------
# Verificação por selfie
# ---------------------------------------------------------------------------

@pytest.mark.django_db
class TestVerification:
    def _upload_photo(self, client, image_file):
        return client.post('/api/auth/profile/photos/', {'image': image_file()}, format='multipart')

    def test_flow_and_admin_approval(self, make_user, auth_client, image_file):
        from apps.accounts.admin import VerificationRequestAdmin
        from apps.accounts.models import VerificationRequest
        from django.contrib.admin.sites import AdminSite

        user = make_user()
        client = auth_client(user)
        status_resp = client.get('/api/auth/verification/').data
        assert status_resp['status'] == 'none'
        gesture = status_resp['gesture']

        # precisa de foto no perfil antes
        resp = client.post('/api/auth/verification/', {'gesture': gesture, 'selfie': image_file()}, format='multipart')
        assert resp.status_code == 400

        self._upload_photo(client, image_file)
        assert client.post('/api/auth/verification/', {'gesture': 'inventado', 'selfie': image_file()},
                           format='multipart').status_code == 400
        resp = client.post('/api/auth/verification/', {'gesture': gesture, 'selfie': image_file()}, format='multipart')
        assert resp.status_code == 201 and resp.data['status'] == 'pending'
        # só um pedido em análise por vez
        assert client.post('/api/auth/verification/', {'gesture': gesture, 'selfie': image_file()},
                           format='multipart').status_code == 409

        admin = VerificationRequestAdmin(VerificationRequest, AdminSite())
        admin._apply(VerificationRequest.objects.get(), VerificationRequest.STATUS_APPROVED)
        user.refresh_from_db()
        assert user.is_verified is True
        assert client.get('/api/auth/verification/').data['status'] == 'approved'

    def test_rejection_reason_is_shown(self, make_user, auth_client, image_file):
        from apps.accounts.admin import VerificationRequestAdmin
        from apps.accounts.models import VerificationRequest
        from django.contrib.admin.sites import AdminSite

        user = make_user()
        client = auth_client(user)
        self._upload_photo(client, image_file)
        gesture = client.get('/api/auth/verification/').data['gesture']
        client.post('/api/auth/verification/', {'gesture': gesture, 'selfie': image_file()}, format='multipart')
        VerificationRequestAdmin(VerificationRequest, AdminSite())._apply(
            VerificationRequest.objects.get(), VerificationRequest.STATUS_REJECTED,
        )
        data = client.get('/api/auth/verification/').data
        assert data['status'] == 'rejected' and data['rejection_reason']
        # pode tentar de novo
        assert client.post('/api/auth/verification/', {'gesture': data['gesture'], 'selfie': image_file()},
                           format='multipart').status_code == 201

    def test_selfie_not_publicly_served(self, make_user, auth_client, image_file, client):
        from apps.accounts.models import VerificationRequest
        user = make_user()
        api = auth_client(user)
        self._upload_photo(api, image_file)
        gesture = api.get('/api/auth/verification/').data['gesture']
        api.post('/api/auth/verification/', {'gesture': gesture, 'selfie': image_file()}, format='multipart')
        req = VerificationRequest.objects.get()
        # rota do admin exige login de staff
        resp = client.get(f'/admin/accounts/verificationrequest/{req.pk}/selfie/')
        assert resp.status_code in (302, 403)

        staff = make_user(email='staff@teste.com')
        staff.is_staff = True
        staff.is_superuser = True
        staff.save()
        client.force_login(staff)
        resp = client.get(f'/admin/accounts/verificationrequest/{req.pk}/selfie/')
        assert resp.status_code == 200


# ---------------------------------------------------------------------------
# Última atividade
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_last_active_is_touched_with_throttle(make_user, api_client):
    from django.core.cache import cache
    cache.clear()
    user = make_user(email='active@teste.com')
    token = api_client.post('/api/auth/login/', {'email': 'active@teste.com', 'password': 'senha-teste-123'},
                            format='json').data['access']
    api_client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
    api_client.get('/api/auth/me/')
    user.profile.refresh_from_db()
    first = user.profile.last_active_at
    assert first is not None
    api_client.get('/api/auth/me/')
    user.profile.refresh_from_db()
    assert user.profile.last_active_at == first  # não grava de novo dentro de 5 min


@pytest.mark.django_db
def test_profile_accepts_empty_strings_for_optional_numbers(make_user, auth_client):
    user = make_user(filter_min_height=160, height_cm=180)
    resp = auth_client(user).patch('/api/auth/profile/me/', {
        'filter_min_height': '', 'filter_max_height': '', 'height_cm': '',
    }, format='json')
    assert resp.status_code == 200, resp.data
    assert resp.data['filter_min_height'] is None and resp.data['height_cm'] is None


@pytest.mark.django_db
def test_change_password_has_no_length_rules(make_user, api_client):
    make_user(email='curta@teste.com', password='antiga1')
    tokens = _login(api_client, 'curta@teste.com', 'antiga1')
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    r = api_client.post('/api/auth/profile/change-password/', {
        'current_password': 'antiga1', 'new_password': '12',
    }, format='json')
    assert r.status_code == 200
