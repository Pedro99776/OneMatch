from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils.translation import gettext_lazy as _
from django.utils import timezone

class CustomUser(AbstractUser):
    """Usuário customizado com campos extras para o OneMatch"""
    email = models.EmailField(_('email address'), unique=True)
    phone = models.CharField(max_length=20, blank=True)
    is_verified = models.BooleanField(default=False)
    date_of_birth = models.DateField(null=True, blank=True)
    last_birth_date_change = models.DateTimeField(null=True, blank=True)
    is_premium = models.BooleanField(default=False)
    # E-mail confirmado por código. is_verified fica para a
    # verificação de identidade por selfie.
    email_verified = models.BooleanField(default=False, db_default=False)

    # Define o email como campo de login principal
    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username']
    
    def __str__(self):
        return self.email

class Profile(models.Model):
    """Perfil público do usuário"""
    GENDER_CHOICES = [
        ('M', 'Masculino'), 
        ('F', 'Feminino'),
    ]
    LOOKING_FOR_CHOICES = [
        ('M', 'Homens'), 
        ('F', 'Mulheres'), 
        ('A', 'Todos')
    ]
    
    user = models.OneToOneField(CustomUser, on_delete=models.CASCADE, related_name='profile')
    display_name = models.CharField(max_length=50, blank=True, default='')
    bio = models.TextField(max_length=500, blank=True)
    gender = models.CharField(max_length=1, choices=GENDER_CHOICES, blank=True, default='', db_index=True)
    looking_for = models.CharField(max_length=1, choices=LOOKING_FOR_CHOICES, blank=True, default='', db_index=True)
    
    # Localização (MVP com Cidade/Estado, preparado para PostGIS no futuro)
    city = models.CharField(max_length=100, blank=True, default='')
    state = models.CharField(max_length=50, blank=True, default='')
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    
    # Preferências de Descoberta
    max_distance_km = models.IntegerField(default=50)
    min_age_preference = models.IntegerField(default=18)
    max_age_preference = models.IntegerField(default=99)
    
    # Status do match (Chave do conceito)
    has_active_match = models.BooleanField(default=False, db_index=True)
    
    # === Atributos Pessoais (Vitals) ===
    height_cm = models.PositiveSmallIntegerField(null=True, blank=True)
    education = models.CharField(max_length=30, blank=True, default='')
    university = models.CharField(max_length=100, blank=True, default='')
    job_title = models.CharField(max_length=100, blank=True, default='')
    company = models.CharField(max_length=100, blank=True, default='')
    religion = models.CharField(max_length=30, blank=True, default='')
    politics = models.CharField(max_length=30, blank=True, default='')
    children = models.CharField(max_length=30, blank=True, default='')
    
    # === Filtros de Busca Avançados ===
    filter_min_height = models.PositiveSmallIntegerField(null=True, blank=True)
    filter_max_height = models.PositiveSmallIntegerField(null=True, blank=True)
    filter_education = models.JSONField(default=list, blank=True)
    filter_religion = models.JSONField(default=list, blank=True)
    filter_politics = models.JSONField(default=list, blank=True)

    # === Atividade e privacidade ===
    # Última atividade real (atualizada com limite de 1 escrita a cada 5 min).
    # O last_login quase não muda com JWT de longa duração.
    last_active_at = models.DateTimeField(null=True, blank=True, db_index=True)
    # Modo pausa: some do feed sem apagar a conta (o match atual continua)
    is_paused = models.BooleanField(default=False, db_default=False, db_index=True)
    # Mostrar o texto da mensagem na notificação (tela bloqueada)
    push_show_preview = models.BooleanField(default=True, db_default=True)

    def __str__(self):
        return f"{self.display_name} (usuário {self.user_id})"

class ProfilePhoto(models.Model):
    """Fotos do perfil (até 6)"""
    profile = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='photos')
    image = models.ImageField(upload_to='profiles/%Y/%m/')
    caption = models.CharField(max_length=150, blank=True, default='')
    is_primary = models.BooleanField(default=False)
    order = models.PositiveSmallIntegerField(default=0)
    
    class Meta:
        ordering = ['order']
        
    def __str__(self):
        return f"Foto de {self.profile.display_name}"

class ProfilePrompt(models.Model):
    """Cards de Perguntas/Respostas do perfil (estilo Hinge)"""
    profile = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='prompts')
    question = models.CharField(max_length=200)
    answer = models.TextField(max_length=500)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order']

    def __str__(self):
        return f"Prompt de {self.profile.display_name}: {self.question[:40]}"


class DeviceToken(models.Model):
    """Token de push notification (FCM/APNs) do dispositivo do usuário"""
    PLATFORM_CHOICES = [
        ('android', 'Android'),
        ('ios', 'iOS'),
    ]

    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='device_tokens')
    token = models.TextField(unique=True)
    platform = models.CharField(max_length=10, choices=PLATFORM_CHOICES)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=['user', 'is_active']),
        ]

    def __str__(self):
        return f"Token {self.platform} de {self.user.email} ({'ativo' if self.is_active else 'inativo'})"


class EmailCode(models.Model):
    """
    Código de 6 dígitos enviado por e-mail (recuperar senha, confirmar e-mail).
    Só o hash é guardado; expira em 15 minutos e aceita poucas tentativas.
    """
    PURPOSE_PASSWORD_RESET = 'password_reset'
    PURPOSE_VERIFY_EMAIL = 'verify_email'
    PURPOSE_CHOICES = [
        (PURPOSE_PASSWORD_RESET, 'Recuperar senha'),
        (PURPOSE_VERIFY_EMAIL, 'Confirmar e-mail'),
    ]

    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='email_codes')
    purpose = models.CharField(max_length=20, choices=PURPOSE_CHOICES)
    code_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['user', 'purpose', '-created_at'])]


def private_storage():
    """Storage sem acesso público (selfies de verificação)."""
    from django.core.files.storage import storages
    return storages['private']


class VerificationRequest(models.Model):
    """
    Pedido de verificação de identidade: selfie fazendo um gesto pedido pelo
    app. Um moderador compara com as fotos do perfil no Django Admin.
    """
    STATUS_PENDING = 'pending'
    STATUS_APPROVED = 'approved'
    STATUS_REJECTED = 'rejected'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Em análise'),
        (STATUS_APPROVED, 'Aprovado'),
        (STATUS_REJECTED, 'Recusado'),
    ]

    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name='verification_requests')
    selfie = models.ImageField(upload_to='verifications/%Y/%m/', storage=private_storage)
    gesture = models.CharField(max_length=60)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_PENDING, db_index=True)
    rejection_reason = models.CharField(max_length=200, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Pedido de verificação'
        verbose_name_plural = 'Pedidos de verificação'

    def __str__(self):
        return f"Verificação de {self.user.email} ({self.get_status_display()})"

