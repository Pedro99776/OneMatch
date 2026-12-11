from django.shortcuts import get_object_or_404
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Conversation, Message
from .serializers import MessageSerializer

PAGE_SIZE = 50


class MessageListView(APIView):
    """
    Histórico do chat em páginas de 50, da mais antiga para a mais nova.
      GET /api/chat/<match_id>/messages/              -> as 50 mais recentes
      GET /api/chat/<match_id>/messages/?before=<id>  -> as 50 anteriores a <id>
    Se vierem 50, provavelmente há mais para trás.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, match_id):
        conversation = get_object_or_404(Conversation.objects.select_related('match'), match_id=match_id)
        match = conversation.match
        if request.user.id not in (match.user_1_id, match.user_2_id):
            return Response({"error": "Acesso negado ou chat não existe."}, status=status.HTTP_403_FORBIDDEN)

        messages = (
            Message.objects.filter(conversation=conversation)
            .select_related('sender__profile')
            .prefetch_related('reactions')
            .order_by('-id')
        )
        before = request.query_params.get('before')
        if before:
            try:
                messages = messages.filter(id__lt=int(before))
            except ValueError:
                return Response({"error": "Parâmetro 'before' inválido."}, status=status.HTTP_400_BAD_REQUEST)

        page = list(messages[:PAGE_SIZE])
        page.reverse()
        return Response(MessageSerializer(page, many=True).data)


class CurrentChatView(APIView):
    """
    Tudo o que o chat precisa para abrir, num pedido só:
      GET /api/chat/current/ -> {"match": {...}, "messages": [50 mais recentes]}
    Sem match ativo: 204.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.matching.serializers import MatchSerializer
        from apps.matching.services import load_current_match

        match = load_current_match(request.user)
        if not match:
            return Response(status=status.HTTP_204_NO_CONTENT)

        page = list(
            Message.objects.filter(conversation__match=match)
            .select_related('sender__profile')
            .prefetch_related('reactions')
            .order_by('-id')[:PAGE_SIZE]
        )
        page.reverse()
        return Response({
            'match': MatchSerializer(match).data,
            'messages': MessageSerializer(page, many=True).data,
        })
