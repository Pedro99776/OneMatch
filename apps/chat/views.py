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
            .select_related('sender__profile', 'date_proposal')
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
            .select_related('sender__profile', 'date_proposal')
            .prefetch_related('reactions')
            .order_by('-id')[:PAGE_SIZE]
        )
        page.reverse()
        from .pair_question import state_for

        match_data = MatchSerializer(match).data
        # As respostas da pergunta a dois vêm junto do match (load_current_match)
        answers = {uid: text for uid, text in (
            (match.user_1_id, getattr(match, 'pair_answer_1', None)),
            (match.user_2_id, getattr(match, 'pair_answer_2', None)),
        ) if text}
        match_data['pair_question'] = state_for(match, request.user.id, answers)
        return Response({
            'match': match_data,
            'messages': MessageSerializer(page, many=True).data,
        })


class DateProposalView(APIView):
    """
    POST /api/chat/<match_id>/dates/ {place, area?, starts_at}
      -> 201 {"message": {...mensagem com o card...}, "replaced": [ids]}
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, match_id):
        from .dates import DateError, propose
        try:
            message, replaced = propose(request.user, match_id, request.data)
        except DateError as e:
            return Response({'error': e.detail}, status=e.status)
        return Response({'message': message, 'replaced': replaced}, status=status.HTTP_201_CREATED)


class DateResponseView(APIView):
    """
    POST /api/chat/<match_id>/dates/<message_id>/ {action: accept|decline|cancel}
      -> {"date": {...}}
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, match_id, message_id):
        from .dates import DateError, respond
        try:
            date = respond(request.user, match_id, message_id, request.data.get('action'))
        except DateError as e:
            return Response({'error': e.detail}, status=e.status)
        return Response({'date': date})


class PairQuestionView(APIView):
    """POST /api/chat/<match_id>/pair-question/ {answer} -> estado da pergunta para quem respondeu."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, match_id):
        from .pair_question import PairQuestionError, answer
        try:
            state = answer(request.user, match_id, request.data.get('answer'))
        except PairQuestionError as e:
            return Response({'error': e.detail}, status=e.status)
        return Response({'pair_question': state})
