from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from django.contrib.auth import get_user_model
from .models import Profile, ProfilePhoto, ProfilePrompt, DeviceToken
from .validators import birth_date_error

User = get_user_model()


def age_of(birth_date):
    """Idade em anos completos, ou None sem data de nascimento."""
    if not birth_date:
        return None
    from django.utils import timezone
    from .validators import age_on
    return age_on(birth_date, timezone.localdate())


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Retorna dados do usuário e status do perfil junto com os tokens JWT."""

    def validate(self, attrs):
        # O simplejwt lança a AuthenticationFailed do DRF (não a dele próprio)
        from rest_framework.exceptions import AuthenticationFailed

        # E-mail sem diferenciar maiúsculas (o teclado do celular costuma
        # capitalizar a primeira letra). Usa o e-mail como está no banco.
        typed_email = (attrs.get(User.USERNAME_FIELD) or '').strip()
        stored = User.objects.filter(email__iexact=typed_email).values_list('email', flat=True).first()
        attrs[User.USERNAME_FIELD] = stored or typed_email

        try:
            data = super().validate(attrs)
        except AuthenticationFailed:
            # Mensagem única: não revela se o e-mail está cadastrado
            raise AuthenticationFailed("E-mail ou senha incorretos.")

        user = self.user
        has_profile = Profile.objects.filter(
            user=user,
            display_name__gt='',  # Perfil com nome preenchido = setup completo
        ).exists()

        data['user'] = {
            'id': user.id,
            'email': user.email,
            'username': user.username,
            'is_premium': user.is_premium,
            'has_profile': has_profile,
            'last_birth_date_change': user.last_birth_date_change,
            'email_verified': user.email_verified,
            'is_verified': user.is_verified,
        }

        return data

class UserSerializer(serializers.ModelSerializer):
    username = serializers.CharField(required=False, allow_blank=True)
    
    class Meta:
        model = User
        fields = ('id', 'email', 'username', 'password', 'phone', 'date_of_birth', 'last_birth_date_change')
        extra_kwargs = {
            'password': {'write_only': True},
            # A unicidade é checada em validate_email, sem diferenciar maiúsculas
            'email': {'validators': []},
        }
        # Só o servidor define quando a data de nascimento foi alterada
        read_only_fields = ('last_birth_date_change',)

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError('Já existe uma conta com este e-mail.')
        return email

    def validate_date_of_birth(self, value):
        if value is None:
            return value
        error = birth_date_error(value)
        if error:
            raise serializers.ValidationError(error)
        return value

    def create(self, validated_data):
        import uuid
        if 'username' not in validated_data or not validated_data['username']:
            email = validated_data.get('email', '')
            base_username = email.split('@')[0] if email else 'user'
            validated_data['username'] = f"{base_username}_{uuid.uuid4().hex[:8]}"
        user = User.objects.create_user(**validated_data)
        return user

class ProfilePhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProfilePhoto
        fields = ('id', 'image', 'is_primary', 'order', 'caption')


class ProfilePhotoUpdateSerializer(ProfilePhotoSerializer):
    """Edição de uma foto existente: legenda e ordem. A imagem só entra pelo upload validado."""
    class Meta(ProfilePhotoSerializer.Meta):
        read_only_fields = ('image',)

class ProfilePromptSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProfilePrompt
        fields = ('id', 'question', 'answer', 'order')

class ProfileSerializer(serializers.ModelSerializer):
    photos = ProfilePhotoSerializer(many=True, read_only=True)
    prompts = ProfilePromptSerializer(many=True, read_only=True)
    # user_id é exposto para que o frontend saiba qual ID enviar no like
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    
    class Meta:
        model = Profile
        fields = (
            'id', 'user_id', 'display_name', 'bio', 'gender', 'looking_for', 
            'city', 'state', 'latitude', 'longitude', 'has_active_match', 'photos', 'prompts',
            'max_distance_km', 'min_age_preference', 'max_age_preference',
            'height_cm', 'education', 'university', 'job_title', 'company',
            'religion', 'politics', 'children',
            'filter_min_height', 'filter_max_height', 'filter_education',
            'filter_religion', 'filter_politics',
            'is_paused', 'push_show_preview',
        )
        read_only_fields = ('has_active_match', 'user_id')

    # Campos numéricos opcionais: o app manda '' quando o campo fica vazio
    NULLABLE_NUMBERS = ('height_cm', 'filter_min_height', 'filter_max_height', 'latitude', 'longitude')

    def to_internal_value(self, data):
        if hasattr(data, 'copy'):
            data = data.copy()
            for field in self.NULLABLE_NUMBERS:
                if field in data and data[field] == '':
                    data[field] = None
        return super().to_internal_value(data)

    def validate_max_distance_km(self, value):
        if not 2 <= value <= 200:
            raise serializers.ValidationError('A distância deve ficar entre 2 e 200 km.')
        return value

    def _validate_height(self, value):
        if value is not None and not 100 <= value <= 250:
            raise serializers.ValidationError('A altura deve ficar entre 100 e 250 cm.')
        return value

    validate_height_cm = _validate_height
    validate_filter_min_height = _validate_height
    validate_filter_max_height = _validate_height

    def validate(self, attrs):
        instance = self.instance
        min_age = attrs.get('min_age_preference', getattr(instance, 'min_age_preference', 18))
        max_age = attrs.get('max_age_preference', getattr(instance, 'max_age_preference', 99))
        if not (18 <= min_age <= 99 and 18 <= max_age <= 99):
            raise serializers.ValidationError({'min_age_preference': 'As idades devem ficar entre 18 e 99 anos.'})
        if min_age > max_age:
            raise serializers.ValidationError({'min_age_preference': 'A idade mínima não pode ser maior que a máxima.'})

        min_h = attrs.get('filter_min_height', getattr(instance, 'filter_min_height', None))
        max_h = attrs.get('filter_max_height', getattr(instance, 'filter_max_height', None))
        if min_h and max_h and min_h > max_h:
            raise serializers.ValidationError({'filter_min_height': 'A altura mínima não pode ser maior que a máxima.'})
        return attrs


class PublicProfileSerializer(serializers.ModelSerializer):
    """
    Perfil como outra pessoa o vê no feed.
    Nunca inclui coordenadas, filtros ou preferências de busca: só a
    distância já calculada pelo servidor, arredondada em km.
    """
    photos = ProfilePhotoSerializer(many=True, read_only=True)
    prompts = ProfilePromptSerializer(many=True, read_only=True)
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    distance_km = serializers.SerializerMethodField()
    age = serializers.SerializerMethodField()
    is_verified = serializers.BooleanField(source='user.is_verified', read_only=True)

    class Meta:
        model = Profile
        fields = (
            'id', 'user_id', 'display_name', 'bio', 'gender', 'looking_for',
            'city', 'state', 'photos', 'prompts',
            'height_cm', 'education', 'university', 'job_title', 'company',
            'religion', 'politics', 'children',
            'distance_km', 'age', 'is_verified',
        )
        read_only_fields = fields

    def get_age(self, obj):
        return age_of(obj.user.date_of_birth)

    def get_distance_km(self, obj):
        distance = getattr(obj, 'distance', None)  # anotado pelo SwipeFeedView
        if distance is None:
            return None
        return max(1, round(distance))  # nunca "0 km"


class DeviceTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeviceToken
        fields = ('id', 'token', 'platform')
