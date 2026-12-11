from django.contrib.auth import get_user_model
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Block
from .serializers import BlockedUserSerializer, ReportCreateSerializer
from .services import block_user, report_user

User = get_user_model()


def _target_or_error(request, user_id):
    if user_id is None:
        return None, Response({'error': 'user_id é obrigatório.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        target = User.objects.get(pk=user_id)
    except (User.DoesNotExist, ValueError, TypeError):
        return None, Response({'error': 'Usuário não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
    if target == request.user:
        return None, Response({'error': 'Você não pode fazer isso com você mesmo.'}, status=status.HTTP_400_BAD_REQUEST)
    return target, None


class BlockListCreateView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'safety'

    def get(self, request):
        blocks = (
            Block.objects.filter(blocker=request.user)
            .select_related('blocked__profile')
            .order_by('-created_at')
        )
        return Response(BlockedUserSerializer(blocks, many=True, context={'request': request}).data)

    def post(self, request):
        target, error = _target_or_error(request, request.data.get('user_id'))
        if error:
            return error
        block_user(request.user, target)
        return Response({'success': True}, status=status.HTTP_201_CREATED)


class BlockDeleteView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def delete(self, request, user_id):
        Block.objects.filter(blocker=request.user, blocked_id=user_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReportCreateView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'safety'

    def post(self, request):
        serializer = ReportCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        target, error = _target_or_error(request, data['user_id'])
        if error:
            return error
        report_user(request.user, target, data['reason'], data['details'], also_block=data['block'])
        return Response(
            {'success': True, 'message': 'Denúncia enviada. Obrigado por ajudar a manter o OneMatch seguro.'},
            status=status.HTTP_201_CREATED,
        )
