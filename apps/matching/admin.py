from django.contrib import admin
from .models import Like, Match


@admin.register(Like)
class LikeAdmin(admin.ModelAdmin):
    list_display = ['from_user', 'to_user', 'like_type', 'comment_target', 'created_at', 'is_active']
    list_filter = ['like_type', 'is_active', 'created_at']
    search_fields = ['from_user__email', 'to_user__email']
    raw_id_fields = ['from_user', 'to_user']


@admin.register(Match)
class MatchAdmin(admin.ModelAdmin):
    list_display = ['user_1', 'user_2', 'status', 'unmatch_reason', 'created_at', 'unmatched_at']
    list_filter = ['status', 'unmatch_reason', 'created_at']
    search_fields = ['user_1__email', 'user_2__email']
    raw_id_fields = ['user_1', 'user_2', 'unmatched_by']
