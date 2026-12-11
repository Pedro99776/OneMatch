import math
from datetime import timedelta

from django.db.models import F, Q, Value
from django.db.models.functions import ACos, Cos, Greatest, Least, Radians, Sin
from django.utils import timezone
from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Profile
from apps.accounts.serializers import PublicProfileSerializer
from apps.matching.models import Like, Match, Pass
from apps.matching.rules import REENCOUNTER_COOLDOWN
from apps.matching.services import expire_due_match_for
from apps.safety.services import hidden_user_ids

BATCH_SIZE = 20
PASS_COOLDOWN = timedelta(days=90)
MAX_EXCLUDE_IDS = 200


def _parse_exclude(raw):
    """IDs que o app já mostrou nesta sessão (?exclude=1,2,3), para não repetir."""
    ids = set()
    for part in (raw or '').split(',')[:MAX_EXCLUDE_IDS]:
        part = part.strip()
        if part.isdigit():
            ids.add(int(part))
    return ids


def _recent_match_partner_ids(user):
    """Parceiros de matches encerrados que ainda estão na carência de reencontro."""
    now = timezone.now()
    ids = set()
    for status, cooldown in REENCOUNTER_COOLDOWN.items():
        ended = Match.objects.filter(
            Q(user_1=user) | Q(user_2=user), status=status, unmatched_at__gte=now - cooldown,
        ).values_list('user_1_id', 'user_2_id')
        for a, b in ended:
            ids.add(b if a == user.id else a)
    return ids


class SwipeFeedView(APIView):
    """
    Perfis para o feed de descoberta.

    Resposta: {"results": [...], "relaxed_filters": bool, "paused": bool}
      - relaxed_filters: nenhum perfil passou nos filtros de idade, distância e
        avançados; os resultados respeitam só gênero (o app avisa a pessoa).
      - paused: a própria pessoa está em modo pausa e não vê o feed.

    Nunca aparecem: a própria pessoa, quem tem match ativo, quem está em pausa,
    contas desativadas, bloqueios (nos dois sentidos), likes pendentes que eu
    dei, passes dos últimos 90 dias, ex-matches na carência de reencontro e os
    IDs já mostrados nesta sessão (?exclude=).

    A ordem ainda é aleatória: o ranking por pontos ainda não foi feito.
    """
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        user = request.user
        expire_due_match_for(user)
        my_profile = Profile.objects.filter(user=user).first()

        empty = {'results': [], 'relaxed_filters': False, 'paused': False}
        if my_profile is None or my_profile.has_active_match:
            return Response(empty)
        if my_profile.is_paused:
            return Response({**empty, 'paused': True})

        base = self._base_queryset(user, request.query_params.get('exclude'))
        base = self._gender_filter(base, my_profile)

        strict = self._preference_filters(base, user, my_profile)
        results = list(strict.select_related('user').prefetch_related('photos', 'prompts').order_by('?')[:BATCH_SIZE])
        relaxed = False

        if not results:
            # Gênero é inegociável; idade, distância e filtros avançados são relaxados
            results = list(base.select_related('user').prefetch_related('photos', 'prompts').order_by('?')[:BATCH_SIZE])
            relaxed = bool(results)

        data = PublicProfileSerializer(results, many=True, context={'request': request}).data
        return Response({'results': data, 'relaxed_filters': relaxed, 'paused': False})

    # ------------------------------------------------------------------

    def _base_queryset(self, user, raw_exclude):
        pending_likes = Like.objects.filter(from_user=user, is_active=True).values_list('to_user_id', flat=True)
        recent_passes = Pass.objects.filter(
            from_user=user, created_at__gte=timezone.now() - PASS_COOLDOWN
        ).values_list('to_user_id', flat=True)

        never_show = (
            hidden_user_ids(user)
            | _recent_match_partner_ids(user)
            | _parse_exclude(raw_exclude)
            | {user.id}
        )

        return (
            Profile.objects.filter(
                display_name__gt='',
                has_active_match=False,
                is_paused=False,
                user__is_active=True,
            )
            .exclude(user_id__in=never_show)
            .exclude(user_id__in=pending_likes)
            .exclude(user_id__in=recent_passes)
        )

    def _gender_filter(self, qs, my_profile):
        if my_profile.looking_for and my_profile.looking_for != 'A':
            qs = qs.filter(gender=my_profile.looking_for)
        if my_profile.gender:
            qs = qs.filter(Q(looking_for=my_profile.gender) | Q(looking_for='A'))
        return qs

    def _preference_filters(self, qs, user, my_profile):
        today = timezone.localdate()

        # Idade bidirecional: o outro me aceita...
        if user.date_of_birth:
            my_age = today.year - user.date_of_birth.year - (
                (today.month, today.day) < (user.date_of_birth.month, user.date_of_birth.day)
            )
            qs = qs.filter(min_age_preference__lte=my_age, max_age_preference__gte=my_age)

        # ...e eu aceito o outro
        min_age, max_age = my_profile.min_age_preference, my_profile.max_age_preference
        try:
            oldest_birth = today.replace(year=today.year - max_age - 1) + timedelta(days=1)
        except ValueError:
            oldest_birth = today.replace(year=today.year - max_age - 1, day=28) + timedelta(days=1)
        try:
            youngest_birth = today.replace(year=today.year - min_age)
        except ValueError:
            youngest_birth = today.replace(year=today.year - min_age, day=28)
        qs = qs.filter(user__date_of_birth__gte=oldest_birth, user__date_of_birth__lte=youngest_birth)

        # Filtros avançados: quem não preencheu o campo continua aparecendo
        if my_profile.filter_min_height:
            qs = qs.filter(Q(height_cm__gte=my_profile.filter_min_height) | Q(height_cm__isnull=True))
        if my_profile.filter_max_height:
            qs = qs.filter(Q(height_cm__lte=my_profile.filter_max_height) | Q(height_cm__isnull=True))
        if my_profile.filter_education:
            qs = qs.filter(Q(education__in=my_profile.filter_education) | Q(education=''))
        if my_profile.filter_religion:
            qs = qs.filter(Q(religion__in=my_profile.filter_religion) | Q(religion=''))
        if my_profile.filter_politics:
            qs = qs.filter(Q(politics__in=my_profile.filter_politics) | Q(politics=''))

        # Distância: bounding box (barato) + Haversine (preciso).
        # Escala: migrar para PostGIS quando houver muitos usuários na mesma região.
        lat, lon, max_km = my_profile.latitude, my_profile.longitude, my_profile.max_distance_km
        if lat is not None and lon is not None:
            lat_delta = max_km / 111.0
            lon_delta = max_km / (111.0 * max(abs(math.cos(math.radians(lat))), 0.01))
            qs = qs.filter(
                latitude__gte=lat - lat_delta, latitude__lte=lat + lat_delta,
                longitude__gte=lon - lon_delta, longitude__lte=lon + lon_delta,
            ).annotate(
                # Least/Greatest: com coordenadas idênticas (ex.: duas pessoas no
                # centro da mesma cidade) o arredondamento passa de 1.0 e o ACOS
                # do Postgres dá erro, derrubando o feed inteiro.
                distance=ACos(
                    Least(Value(1.0), Greatest(Value(-1.0),
                        Cos(Radians(lat)) * Cos(Radians(F('latitude'))) *
                        Cos(Radians(F('longitude')) - Radians(lon)) +
                        Sin(Radians(lat)) * Sin(Radians(F('latitude')))
                    ))
                ) * 6371.0
            ).filter(distance__lte=max_km)
        return qs
