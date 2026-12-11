"""
Rotas do servidor de testes de fluxo: as mesmas da API, mais as fotos locais e
um reset do banco entre arquivos de teste. Só é carregado por settings_e2e.
"""
from django.conf import settings
from django.core.cache import caches
from django.http import JsonResponse
from django.urls import path, re_path
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from django.views.static import serve

from apps.accounts.management.commands.seed_e2e import reset_e2e_data

from .urls import urlpatterns as base_urlpatterns


@csrf_exempt
@require_POST
def e2e_reset(_request):
    if not getattr(settings, 'E2E', False):  # defesa extra: nunca fora do servidor de testes
        return JsonResponse({'error': 'indisponível'}, status=404)
    for alias in settings.CACHES:
        caches[alias].clear()
    users = reset_e2e_data()
    return JsonResponse({'ok': True, 'users': {k: u.id for k, u in users.items()}})


urlpatterns = [
    *base_urlpatterns,
    path('api/__e2e__/reset/', e2e_reset),
    re_path(r'^media/(?P<path>.*)$', serve, {'document_root': settings.MEDIA_ROOT}),
]
