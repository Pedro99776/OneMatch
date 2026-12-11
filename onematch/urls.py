from django.contrib import admin
from django.http import JsonResponse
from django.urls import path, include


def health(_request):
    """Usado pelo Cloud Run / monitoramento para saber se o servidor está de pé."""
    return JsonResponse({'status': 'ok'})


def root(_request):
    """A raiz é só uma API: responde que está no ar em vez de 404."""
    return JsonResponse({'service': 'onematch-api', 'status': 'ok'})


admin.site.site_header = 'OneMatch — Administração'
admin.site.site_title = 'OneMatch'

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', root),
    path('health/', health),
    # Rotas de API
    path('api/auth/', include('apps.accounts.urls')),
    path('api/matching/', include('apps.matching.urls')),
    path('api/discover/', include('apps.discovery.urls')),
    path('api/chat/', include('apps.chat.urls')),
    path('api/safety/', include('apps.safety.urls')),
]
