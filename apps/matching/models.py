from django.db import models
from apps.accounts.models import CustomUser


class Like(models.Model):
    """Registro de curtida. Usuário gratuito tem limite de 10/dia."""
    LIKE_TYPE_CHOICES = [
        ('normal', 'Normal'),
        ('super', 'Super Like'),
    ]

    from_user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='likes_given')
    to_user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='likes_received')
    like_type = models.CharField(max_length=10, choices=LIKE_TYPE_CHOICES, default='normal')
    created_at = models.DateTimeField(auto_now_add=True)
    is_active = models.BooleanField(default=True, db_index=True)  # False se expirou ou match foi feito

    # Like com comentário: resposta a uma foto ou prompt do perfil curtido.
    # Só é entregue se virar match (vira a primeira mensagem do chat).
    comment = models.TextField(max_length=300, blank=True, default='', db_default='')
    comment_target = models.CharField(max_length=40, blank=True, default='', db_default='')  # ex.: "prompt:12", "photo:5"

    class Meta:
        unique_together = ('from_user', 'to_user')


class Match(models.Model):
    """Match entre dois usuários — APENAS UM ATIVO POR USUÁRIO"""
    STATUS_CHOICES = [
        ('active', 'Ativo'),
        ('unmatched', 'Desfeito'),
        ('expired', 'Expirado'),
    ]
    REASON_CHOICES = [
        ('no_chemistry', 'Não rolou química'),
        ('no_reply', 'A conversa não andou'),
        ('met_someone', 'Conheci alguém'),
        ('uncomfortable', 'Me senti desconfortável'),
        ('other', 'Outro motivo'),
        ('blocked', 'Bloqueio'),
        ('first_message_timeout', 'Prazo da primeira mensagem'),
    ]

    user_1 = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='matches_as_user1')
    user_2 = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='matches_as_user2')
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='active')
    created_at = models.DateTimeField(auto_now_add=True)
    unmatched_at = models.DateTimeField(null=True, blank=True)
    unmatched_by = models.ForeignKey(CustomUser, null=True, blank=True, on_delete=models.SET_NULL, related_name='unmatched_matches')
    unmatch_reason = models.CharField(max_length=30, choices=REASON_CHOICES, blank=True, default='', db_default='')

    class Meta:
        constraints = [
            # Garante que cada usuário só tem UM match ativo
            models.UniqueConstraint(
                fields=['user_1'],
                condition=models.Q(status='active'),
                name='unique_active_match_user1'
            ),
            models.UniqueConstraint(
                fields=['user_2'],
                condition=models.Q(status='active'),
                name='unique_active_match_user2'
            ),
        ]

    def other_user_id(self, user_id):
        return self.user_2_id if self.user_1_id == user_id else self.user_1_id


class Pass(models.Model):
    """Registro de rejeição (pass) no feed para não mostrar novamente."""
    from_user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='passes_given')
    to_user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='passes_received')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('from_user', 'to_user')
        verbose_name = 'Pass'
        verbose_name_plural = 'Passes'


class LikeReveal(models.Model):
    """
    Curtida recebida liberada de graça: uma por dia, a mais antiga ainda
    escondida. Guardada para a escolha do dia não mudar ao recarregar e para
    a curtida continuar visível nos dias seguintes.
    """
    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='like_reveals')
    like = models.OneToOneField(Like, on_delete=models.CASCADE, related_name='reveal')
    revealed_on = models.DateField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['user', 'revealed_on'])]
