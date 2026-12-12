from django.contrib import admin
from .models import Conversation, DateProposal, Message, MessageReaction, PairAnswer


class MessageInline(admin.TabularInline):
    model = Message
    extra = 0
    fields = ['sender', 'kind', 'context', 'content', 'created_at', 'is_read']
    readonly_fields = fields
    can_delete = False


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = ['id', 'match', 'created_at']
    inlines = [MessageInline]


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ['conversation', 'sender', 'kind', 'created_at', 'is_read']
    list_filter = ['kind', 'is_read', 'created_at']
    search_fields = ['content', 'sender__email']
    raw_id_fields = ['conversation', 'sender']


@admin.register(MessageReaction)
class MessageReactionAdmin(admin.ModelAdmin):
    list_display = ['message', 'user', 'emoji', 'created_at']
    raw_id_fields = ['message', 'user']


@admin.register(DateProposal)
class DateProposalAdmin(admin.ModelAdmin):
    list_display = ['message', 'proposer', 'place', 'starts_at', 'status']
    list_filter = ['status']
    raw_id_fields = ['message', 'proposer']


@admin.register(PairAnswer)
class PairAnswerAdmin(admin.ModelAdmin):
    list_display = ['match', 'user', 'question', 'created_at']
    raw_id_fields = ['match', 'user']
