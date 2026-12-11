from rest_framework import serializers
from .models import Message


class MessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.CharField(source='sender.profile.display_name', read_only=True)
    sender_id = serializers.IntegerField(source='sender.id', read_only=True)
    # {user_id: emoji} de quem reagiu
    reactions = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = ['id', 'content', 'created_at', 'sender_id', 'sender_name', 'is_read', 'kind', 'context', 'reactions']

    def get_reactions(self, obj):
        return {str(r.user_id): r.emoji for r in obj.reactions.all()}
