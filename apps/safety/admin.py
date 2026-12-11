from django.contrib import admin, messages
from django.urls import reverse
from django.utils import timezone
from django.utils.html import format_html

from .models import Block, Report
from .services import deactivate_reported_user


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ['id', 'reported_link', 'reason', 'status', 'reports_against', 'created_at']
    list_filter = ['status', 'reason', 'created_at']
    search_fields = ['reported__email', 'reporter__email', 'details']
    readonly_fields = ['reporter', 'reported', 'reason', 'details', 'conversation_link', 'created_at', 'reviewed_at']
    fields = readonly_fields + ['status', 'moderator_note']
    actions = ['deactivate_accounts', 'dismiss']

    @admin.display(description='Denunciado')
    def reported_link(self, obj):
        url = reverse('admin:accounts_customuser_change', args=[obj.reported_id])
        return format_html('<a href="{}">{}</a>', url, obj.reported.email)

    @admin.display(description='Denúncias abertas contra a pessoa')
    def reports_against(self, obj):
        return Report.objects.filter(reported_id=obj.reported_id, status=Report.STATUS_OPEN).count()

    @admin.display(description='Conversa')
    def conversation_link(self, obj):
        conversation = getattr(obj.match, 'conversation', None) if obj.match else None
        if not conversation:
            return '—'
        url = reverse('admin:chat_conversation_change', args=[conversation.pk])
        return format_html('<a href="{}">Abrir conversa do match</a>', url)

    @admin.action(description='Desativar a conta denunciada (encerra sessões e match)')
    def deactivate_accounts(self, request, queryset):
        users = {report.reported for report in queryset.select_related('reported')}
        for user in users:
            deactivate_reported_user(user)
        self.message_user(request, f'{len(users)} conta(s) desativada(s).', messages.SUCCESS)

    @admin.action(description='Arquivar sem ação')
    def dismiss(self, request, queryset):
        updated = queryset.filter(status=Report.STATUS_OPEN).update(status='dismissed', reviewed_at=timezone.now())
        self.message_user(request, f'{updated} denúncia(s) arquivada(s).', messages.SUCCESS)


@admin.register(Block)
class BlockAdmin(admin.ModelAdmin):
    list_display = ['blocker', 'blocked', 'created_at']
    search_fields = ['blocker__email', 'blocked__email']
    raw_id_fields = ['blocker', 'blocked']
