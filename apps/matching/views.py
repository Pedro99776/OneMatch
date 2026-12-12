from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Match, Pass
from .likes import received_likes, sent_likes
from .serializers import EndedMatchSerializer, MatchSerializer
from .services import MatchService, load_current_match

User = get_user_model()

VALID_UNMATCH_REASONS = {'no_chemistry', 'no_reply', 'met_someone', 'uncomfortable', 'other', ''}


def _get_target(request):
    """Lê to_user_id e devolve (usuário, resposta de erro)."""
    to_user_id = request.data.get('to_user_id')
    if not to_user_id:
        return None, Response({"error": "to_user_id é obrigatório."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        to_user = User.objects.get(id=to_user_id)
    except (User.DoesNotExist, ValueError, TypeError):
        return None, Response({"error": "Usuário não encontrado."}, status=status.HTTP_404_NOT_FOUND)
    if request.user == to_user:
        return None, Response({"error": "Ação inválida para o próprio perfil."}, status=status.HTTP_400_BAD_REQUEST)
    return to_user, None


class GiveLikeView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'like'

    def post(self, request, *args, **kwargs):
        to_user, error = _get_target(request)
        if error:
            return error

        # Match vencido: o process_like confere o prazo (só de quem tem match)
        result = MatchService.process_like(
            request.user, to_user,
            is_super_like=bool(request.data.get('is_super_like', False)),
            comment=str(request.data.get('comment') or ''),
            comment_target=str(request.data.get('comment_target') or ''),
        )

        if result.get('success'):
            return Response(result, status=status.HTTP_200_OK)

        code = result.get('code', 'generic_error')
        if code == 'has_active_match':
            return Response(result, status=status.HTTP_403_FORBIDDEN)
        if code == 'daily_limit':
            return Response(result, status=status.HTTP_429_TOO_MANY_REQUESTS)
        # target_unavailable e generic_error → 409 (genérico, não revela o motivo)
        return Response(result, status=status.HTTP_409_CONFLICT)


class CurrentMatchView(APIView):
    """Retorna o match ativo atual do usuário, se houver."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request, *args, **kwargs):
        match = load_current_match(request.user)
        if match:
            return Response(MatchSerializer(match).data)
        return Response({"message": "Nenhum match ativo."}, status=status.HTTP_204_NO_CONTENT)


class LastEndedMatchView(APIView):
    """
    O match encerrado mais recente (últimos 7 dias), para o app mostrar a quem
    não encerrou o que aconteceu e a despedida, se houver.
    """
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        from datetime import timedelta
        match = (
            Match.objects.filter(Q(user_1=request.user) | Q(user_2=request.user))
            .exclude(status='active')
            .filter(unmatched_at__gte=timezone.now() - timedelta(days=7))
            .select_related('user_1__profile', 'user_2__profile')
            .order_by('-unmatched_at')
            .first()
        )
        if not match:
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(EndedMatchSerializer(match, context={'request': request}).data)


class UnmatchView(APIView):
    """Desfaz um match, com motivo e despedida opcionais."""
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request, match_id, *args, **kwargs):
        reason = str(request.data.get('reason') or '')
        if reason not in VALID_UNMATCH_REASONS:
            return Response({"error": "Motivo inválido."}, status=status.HTTP_400_BAD_REQUEST)
        farewell = str(request.data.get('farewell') or '')
        if len(farewell) > 300:
            return Response({"error": "A despedida pode ter no máximo 300 caracteres."}, status=status.HTTP_400_BAD_REQUEST)

        if MatchService.unmatch(request.user, match_id, reason=reason, farewell=farewell):
            return Response(
                {"message": "Match encerrado. Você já pode conhecer outras pessoas."},
                status=status.HTTP_200_OK
            )
        return Response(
            {"error": "Match não encontrado ou não pertence a você."},
            status=status.HTTP_404_NOT_FOUND
        )


class PassView(APIView):
    """Registra uma rejeição (pass) no feed."""
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'like'  # Usa o mesmo throttle de likes para evitar spam

    def post(self, request, *args, **kwargs):
        to_user, error = _get_target(request)
        if error:
            return error
        # Um pass repetido renova a data (a pessoa some por mais 90 dias)
        _, created = Pass.objects.get_or_create(from_user=request.user, to_user=to_user)
        if not created:
            Pass.objects.filter(from_user=request.user, to_user=to_user).update(created_at=timezone.now())
        return Response({"success": True}, status=status.HTTP_200_OK)


class ReceivedLikesView(APIView):
    """Curtidas recebidas: destaques e com mensagem sempre; das outras, uma por dia."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request, *args, **kwargs):
        return Response(received_likes(request.user, request))


class SentLikesView(APIView):
    """Curtidas enviadas que ainda esperam resposta."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request, *args, **kwargs):
        return Response(sent_likes(request.user, request))
