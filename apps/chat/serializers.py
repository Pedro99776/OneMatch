from rest_framework import serializers
from .models import Message


class MessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.CharField(source='sender.profile.display_name', read_only=True)
    sender_id = serializers.IntegerField(source='sender.id', read_only=True)
    # {user_id: emoji} de quem reagiu
    reactions = serializers.SerializerMethodField()
    # Card do encontro (só nas mensagens do tipo date_proposal)
    date = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = ['id', 'content', 'created_at', 'sender_id', 'sender_name', 'is_read', 'kind', 'context', 'reactions', 'date']

    def get_reactions(self, obj):
        return {str(r.user_id): r.emoji for r in obj.reactions.all()}

    def get_date(self, obj):
        if obj.kind != Message.KIND_DATE:
            return None
        from .dates import serialize_date
        proposal = getattr(obj, 'date_proposal', None)
        return serialize_date(proposal) if proposal else None
