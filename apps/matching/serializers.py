from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

from apps.accounts.models import Profile
from apps.accounts.serializers import ProfilePhotoSerializer, ProfilePromptSerializer, age_of
from .models import Like, Match
from .rules import FIRST_MESSAGE_WINDOW, STALE_AFTER


class LikeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Like
        fields = ('id', 'from_user', 'to_user', 'like_type', 'created_at')
        read_only_fields = ('from_user', 'created_at')


def activity_status(last_active_at):
    """Status aproximado: não expõe o horário exato da última atividade."""
    if not last_active_at:
        return 'away'
    delta = timezone.now() - last_active_at
    if delta <= timedelta(minutes=10):
        return 'online'
    if delta <= timedelta(hours=24):
        return 'recent'
    return 'away'


def active_minutes_ago(last_active_at):
    """
    Há quantos minutos a pessoa usou o app, arredondado para não expor o
    horário exato: de 5 em 5 minutos na primeira hora, depois em horas cheias.
    None depois de 24 h (aparece só "Offline").
    """
    if not last_active_at:
        return None
    minutes = int((timezone.now() - last_active_at).total_seconds() // 60)
    if minutes > 24 * 60:
        return None
    if minutes < 5:
        return max(1, minutes)
    if minutes < 60:
        return minutes // 5 * 5
    return minutes // 60 * 60


class PartnerProfileSerializer(serializers.ModelSerializer):
    """Perfil do parceiro no match — exposto para o frontend."""
    photos = ProfilePhotoSerializer(many=True, read_only=True)
    prompts = ProfilePromptSerializer(many=True, read_only=True)
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    age = serializers.SerializerMethodField()
    is_verified = serializers.BooleanField(source='user.is_verified', read_only=True)
    activity_status = serializers.SerializerMethodField()
    active_minutes_ago = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = (
            'id', 'user_id', 'display_name', 'bio', 'gender', 'looking_for', 'city', 'state',
            'photos', 'prompts', 'age', 'is_verified', 'activity_status', 'active_minutes_ago',
            'height_cm', 'education', 'university', 'job_title', 'company',
            'religion', 'politics', 'children',
        )

    def get_age(self, obj):
        return age_of(obj.user.date_of_birth)

    def get_activity_status(self, obj):
        return activity_status(obj.last_active_at)

    def get_active_minutes_ago(self, obj):
        return active_minutes_ago(obj.last_active_at)


class MatchSerializer(serializers.ModelSerializer):
    """
    Retorna os dados do match com o perfil dos dois usuários.
    O frontend decide qual é o parceiro pelo próprio user_id.
    """
    profile_user_1 = PartnerProfileSerializer(source='user_1.profile', read_only=True)
    profile_user_2 = PartnerProfileSerializer(source='user_2.profile', read_only=True)
    user_1_id = serializers.IntegerField(source='user_1.id', read_only=True)
    user_2_id = serializers.IntegerField(source='user_2.id', read_only=True)
    # Proteção do Match Único
    has_conversation_started = serializers.SerializerMethodField()
    first_message_deadline = serializers.SerializerMethodField()
    last_message_at = serializers.SerializerMethodField()
    is_stale = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            'id', 'status', 'created_at',
            'user_1_id', 'user_2_id',
            'profile_user_1', 'profile_user_2',
            'has_conversation_started', 'first_message_deadline', 'last_message_at', 'is_stale',
        )

    def _last_text_message_at(self, obj):
        if not hasattr(obj, '_last_text_at'):
            from apps.chat.models import Message
            obj._last_text_at = (
                Message.objects.filter(conversation__match=obj, kind=Message.KIND_TEXT)
                .order_by('-created_at').values_list('created_at', flat=True).first()
            )
        return obj._last_text_at

    def get_has_conversation_started(self, obj):
        return self._last_text_message_at(obj) is not None

    def get_first_message_deadline(self, obj):
        if self._last_text_message_at(obj) is not None:
            return None
        return obj.created_at + FIRST_MESSAGE_WINDOW

    def get_last_message_at(self, obj):
        return self._last_text_message_at(obj)

    def get_is_stale(self, obj):
        last = self._last_text_message_at(obj)
        return bool(last and timezone.now() - last > STALE_AFTER)


class EndedMatchSerializer(serializers.ModelSerializer):
    """Último match encerrado: quem encerrou, motivo e a despedida (se houver)."""
    partner = serializers.SerializerMethodField()
    ended_by_me = serializers.SerializerMethodField()
    farewell = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = ('id', 'status', 'unmatched_at', 'unmatch_reason', 'ended_by_me', 'partner', 'farewell')

    def _me(self):
        return self.context['request'].user

    def get_partner(self, obj):
        other = obj.user_2 if obj.user_1_id == self._me().id else obj.user_1
        profile = getattr(other, 'profile', None)
        photo = profile.photos.filter(is_primary=True).first() if profile else None
        return {
            'display_name': profile.display_name if profile else 'Seu match',
            'photo': photo.image.url if photo else None,
        }

    def get_ended_by_me(self, obj):
        return obj.unmatched_by_id == self._me().id

    def get_farewell(self, obj):
        from apps.chat.models import Message
        conversation = getattr(obj, 'conversation', None)
        if not conversation:
            return None
        msg = conversation.messages.filter(kind=Message.KIND_FAREWELL).order_by('-created_at').first()
        return msg.content if msg else None
