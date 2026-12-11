from rest_framework import serializers

from .models import Block, Report


class BlockedUserSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source='blocked_id', read_only=True)
    display_name = serializers.SerializerMethodField()
    photo = serializers.SerializerMethodField()

    class Meta:
        model = Block
        fields = ('user_id', 'display_name', 'photo', 'created_at')

    def get_display_name(self, obj):
        profile = getattr(obj.blocked, 'profile', None)
        return profile.display_name if profile else 'Usuário'

    def get_photo(self, obj):
        profile = getattr(obj.blocked, 'profile', None)
        photo = profile.photos.filter(is_primary=True).first() if profile else None
        if not photo:
            return None
        request = self.context.get('request')
        url = photo.image.url
        return request.build_absolute_uri(url) if request and url.startswith('/') else url


class ReportCreateSerializer(serializers.Serializer):
    user_id = serializers.IntegerField()
    reason = serializers.ChoiceField(choices=Report.REASON_CHOICES)
    details = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')
    block = serializers.BooleanField(required=False, default=True)
