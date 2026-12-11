"""
Autenticação JWT que também registra a "última atividade" do usuário.

Fica aqui (e não num middleware do Django) porque o DRF só autentica o JWT
dentro da view. Para não escrever no banco a cada requisição, a atualização
acontece no máximo uma vez a cada 5 minutos por usuário (por instância).
"""
from django.core.cache import cache
from django.utils import timezone
from rest_framework_simplejwt.authentication import JWTAuthentication

TOUCH_INTERVAL_SECONDS = 300


def touch_last_active(user_id):
    """Atualiza Profile.last_active_at com limite de frequência."""
    if not user_id:
        return
    if not cache.add(f'last-active:{user_id}', 1, TOUCH_INTERVAL_SECONDS):
        return  # já atualizado há pouco
    from .models import Profile
    Profile.objects.filter(user_id=user_id).update(last_active_at=timezone.now())


class ActivityJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is not None:
            touch_last_active(result[0].pk)
        return result
