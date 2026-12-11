from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.urls import path, reverse
from django.utils import timezone
from django.utils.html import format_html

from .models import CustomUser, Profile, ProfilePhoto, VerificationRequest


@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ('Informações Adicionais', {'fields': (
            'phone', 'date_of_birth', 'is_premium', 'email_verified', 'is_verified',
        )}),
    )
    list_display = ['email', 'username', 'is_active', 'email_verified', 'is_verified', 'is_premium', 'is_staff']
    list_filter = UserAdmin.list_filter + ('email_verified', 'is_verified')


class ProfilePhotoInline(admin.TabularInline):
    model = ProfilePhoto
    extra = 0
    max_num = 6


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ['display_name', 'user', 'city', 'state', 'has_active_match', 'is_paused', 'last_active_at']
    list_filter = ['has_active_match', 'is_paused', 'gender', 'looking_for']
    search_fields = ['display_name', 'user__email', 'city']
    readonly_fields = ['last_active_at']
    inlines = [ProfilePhotoInline]


def _notify_verification(request_obj):
    from apps.notifications.services import send_push_to_user
    if request_obj.status == VerificationRequest.STATUS_APPROVED:
        title, body = 'Perfil verificado ✅', 'Seu perfil agora mostra o selo de verificado.'
    else:
        title, body = 'Verificação não aprovada', 'Abra o app para ver o motivo e tentar de novo.'
    try:
        send_push_to_user(request_obj.user, title, body, {'type': 'verification'})
    except Exception:  # noqa: BLE001 - push é opcional
        pass


@admin.register(VerificationRequest)
class VerificationRequestAdmin(admin.ModelAdmin):
    """
    Fila de verificação: compare a selfie (com o gesto pedido) com as fotos do
    perfil. Aprovar liga o selo; recusar pede um motivo, que o app mostra.
    """
    list_display = ['id', 'user', 'gesture', 'status', 'created_at', 'reviewed_at']
    list_filter = ['status', 'created_at']
    search_fields = ['user__email']
    readonly_fields = ['user', 'gesture', 'selfie_preview', 'profile_photos', 'created_at', 'reviewed_at']
    fields = ['user', 'gesture', 'selfie_preview', 'profile_photos', 'status', 'rejection_reason', 'created_at', 'reviewed_at']
    actions = ['approve', 'reject']

    def get_urls(self):
        custom = [
            path(
                '<int:pk>/selfie/',
                self.admin_site.admin_view(self.selfie_view),
                name='accounts_verificationrequest_selfie',
            ),
        ]
        return custom + super().get_urls()

    def selfie_view(self, request, pk):
        """Entrega a selfie (storage privado) só para quem está no admin."""
        if not self.has_view_permission(request):
            raise Http404
        obj = get_object_or_404(VerificationRequest, pk=pk)
        try:
            handle = obj.selfie.open('rb')
        except (FileNotFoundError, OSError, ValueError):
            raise Http404
        return FileResponse(handle, content_type='image/jpeg')

    @admin.display(description='Selfie')
    def selfie_preview(self, obj):
        if not obj.pk or not obj.selfie:
            return '—'
        url = reverse('admin:accounts_verificationrequest_selfie', args=[obj.pk])
        return format_html('<a href="{0}" target="_blank"><img src="{0}" style="max-height:320px;border-radius:8px"></a>', url)

    @admin.display(description='Fotos do perfil')
    def profile_photos(self, obj):
        profile = getattr(obj.user, 'profile', None)
        if profile is None:
            return '—'
        imgs = [
            format_html('<img src="{}" style="max-height:160px;margin:0 6px 6px 0;border-radius:8px">', p.image.url)
            for p in profile.photos.all()
        ]
        return format_html(''.join(str(i) for i in imgs)) if imgs else 'Sem fotos'

    def _apply(self, obj, new_status):
        obj.status = new_status
        obj.reviewed_at = timezone.now()
        if new_status == VerificationRequest.STATUS_REJECTED and not obj.rejection_reason:
            obj.rejection_reason = 'Não conseguimos confirmar que a selfie é da mesma pessoa das fotos.'
        obj.save()
        user = obj.user
        user.is_verified = new_status == VerificationRequest.STATUS_APPROVED
        user.save(update_fields=['is_verified'])
        _notify_verification(obj)

    def save_model(self, request, obj, form, change):
        status_changed = change and 'status' in form.changed_data
        if status_changed and obj.status != VerificationRequest.STATUS_PENDING:
            self._apply(obj, obj.status)
        else:
            super().save_model(request, obj, form, change)

    @admin.action(description='Aprovar verificação (liga o selo)')
    def approve(self, request, queryset):
        count = 0
        for obj in queryset.select_related('user').filter(status=VerificationRequest.STATUS_PENDING):
            self._apply(obj, VerificationRequest.STATUS_APPROVED)
            count += 1
        self.message_user(request, f'{count} verificação(ões) aprovada(s).', messages.SUCCESS)

    @admin.action(description='Recusar verificação (motivo padrão se vazio)')
    def reject(self, request, queryset):
        count = 0
        for obj in queryset.select_related('user').filter(status=VerificationRequest.STATUS_PENDING):
            self._apply(obj, VerificationRequest.STATUS_REJECTED)
            count += 1
        self.message_user(request, f'{count} verificação(ões) recusada(s).', messages.SUCCESS)
