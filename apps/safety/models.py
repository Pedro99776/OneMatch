from django.db import models

from apps.accounts.models import CustomUser


class Block(models.Model):
    """
    Bloqueio é sempre mútuo na prática: quem bloqueia e quem é bloqueado
    deixam de se ver no feed, não podem se curtir e o match entre eles acaba.
    """
    blocker = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='blocks_made')
    blocked = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='blocks_received')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('blocker', 'blocked')
        verbose_name = 'Bloqueio'
        verbose_name_plural = 'Bloqueios'

    def __str__(self):
        return f'{self.blocker_id} bloqueou {self.blocked_id}'


class Report(models.Model):
    REASON_CHOICES = [
        ('fake_profile', 'Perfil falso ou golpe'),
        ('inappropriate_photos', 'Fotos inapropriadas'),
        ('harassment', 'Assédio ou mensagens ofensivas'),
        ('underage', 'Parece ser menor de idade'),
        ('spam', 'Spam ou propaganda'),
        ('offline_behavior', 'Comportamento ruim em um encontro'),
        ('other', 'Outro'),
    ]
    STATUS_OPEN = 'open'
    STATUS_CHOICES = [
        (STATUS_OPEN, 'Aberta'),
        ('action_taken', 'Conta desativada'),
        ('dismissed', 'Sem ação'),
    ]

    # SET_NULL: a denúncia continua válida mesmo que quem denunciou apague a conta
    reporter = models.ForeignKey(CustomUser, null=True, on_delete=models.SET_NULL, related_name='reports_made')
    reported = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='reports_received')
    reason = models.CharField(max_length=30, choices=REASON_CHOICES)
    details = models.TextField(max_length=1000, blank=True, default='')
    # Match em que aconteceu (dá acesso à conversa para a moderação)
    match = models.ForeignKey('matching.Match', null=True, blank=True, on_delete=models.SET_NULL)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_OPEN, db_index=True)
    moderator_note = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Denúncia'
        verbose_name_plural = 'Denúncias'

    def __str__(self):
        return f'Denúncia #{self.pk} contra {self.reported_id} ({self.get_reason_display()})'
