from django.db import models
from apps.accounts.models import CustomUser
from apps.matching.models import Match

MAX_MESSAGE_LENGTH = 2000
ALLOWED_REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥']


class Conversation(models.Model):
    """Conversa vinculada a um match"""
    match = models.OneToOneField(Match, on_delete=models.CASCADE, related_name='conversation')
    created_at = models.DateTimeField(auto_now_add=True)


class Message(models.Model):
    """Mensagem individual no chat em tempo real"""
    KIND_TEXT = 'text'
    KIND_LIKE_COMMENT = 'like_comment'
    KIND_FAREWELL = 'farewell'
    KIND_DATE = 'date_proposal'
    KIND_CHOICES = [
        (KIND_TEXT, 'Texto'),
        (KIND_LIKE_COMMENT, 'Comentário do like'),
        (KIND_FAREWELL, 'Despedida'),
        (KIND_DATE, 'Proposta de encontro'),
    ]

    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name='messages')
    sender = models.ForeignKey(CustomUser, on_delete=models.CASCADE)
    content = models.TextField(max_length=MAX_MESSAGE_LENGTH)
    created_at = models.DateTimeField(auto_now_add=True)
    is_read = models.BooleanField(default=False)
    kind = models.CharField(max_length=20, choices=KIND_CHOICES, default=KIND_TEXT, db_default='text')
    # Para comentários de like: a que parte do perfil se refere ("prompt:12", "photo:5")
    context = models.CharField(max_length=40, blank=True, default='', db_default='')

    class Meta:
        ordering = ['created_at']
        indexes = [models.Index(fields=['conversation', '-id'])]


class MessageReaction(models.Model):
    """Reação com emoji. Uma por pessoa por mensagem (trocar substitui)."""
    message = models.ForeignKey(Message, on_delete=models.CASCADE, related_name='reactions')
    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE)
    emoji = models.CharField(max_length=8)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('message', 'user')


class DateProposal(models.Model):
    """
    Encontro proposto dentro da conversa. Aparece como um card (mensagem do tipo
    date_proposal) que a outra pessoa aceita ou recusa. Uma proposta nova
    substitui a que ainda estava pendente ("Outro horário").
    """
    STATUS_PENDING = 'pending'
    STATUS_ACCEPTED = 'accepted'
    STATUS_DECLINED = 'declined'
    STATUS_REPLACED = 'replaced'
    STATUS_CANCELLED = 'cancelled'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Aguardando resposta'),
        (STATUS_ACCEPTED, 'Combinado'),
        (STATUS_DECLINED, 'Recusado'),
        (STATUS_REPLACED, 'Substituído por outra proposta'),
        (STATUS_CANCELLED, 'Cancelado'),
    ]

    message = models.OneToOneField(Message, on_delete=models.CASCADE, related_name='date_proposal')
    proposer = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='date_proposals')
    place = models.CharField(max_length=80)
    area = models.CharField(max_length=120, blank=True, default='')
    starts_at = models.DateTimeField()
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=STATUS_PENDING)
    responded_at = models.DateTimeField(null=True, blank=True)


class PairAnswer(models.Model):
    """
    Resposta da "pergunta a dois": nas primeiras 48 h do match os dois respondem
    a mesma pergunta, e as respostas só aparecem quando os dois responderam.
    """
    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name='pair_answers')
    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE)
    question = models.CharField(max_length=200)
    text = models.CharField(max_length=280)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['match', 'user'], name='pair_answer_once')]
