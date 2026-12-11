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
    KIND_CHOICES = [
        (KIND_TEXT, 'Texto'),
        (KIND_LIKE_COMMENT, 'Comentário do like'),
        (KIND_FAREWELL, 'Despedida'),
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
