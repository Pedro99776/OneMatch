from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.throttling import ScopedRateThrottle
from django.contrib.auth import get_user_model
from .models import Profile, ProfilePhoto, ProfilePrompt, DeviceToken, EmailCode, VerificationRequest
from . import email_codes
from .serializers import (
    UserSerializer, ProfileSerializer, ProfilePhotoSerializer, ProfilePhotoUpdateSerializer,
    ProfilePromptSerializer, DeviceTokenSerializer,
)
from .tokens import issue_tokens, make_ws_ticket, revoke_all_refresh_tokens
from .validators import PhotoError, birth_date_error, clean_profile_photo

User = get_user_model()


class MeView(APIView):
    """Retorna dados do usuário logado + status do perfil."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        user = request.user
        has_profile = Profile.objects.filter(
            user=user,
            display_name__gt='',
        ).exists()
        return Response({
            'id': user.id,
            'email': user.email,
            'username': user.username,
            'is_premium': user.is_premium,
            'has_profile': has_profile,
            'date_of_birth': user.date_of_birth,
            'last_birth_date_change': user.last_birth_date_change,
            'email_verified': user.email_verified,
            'is_verified': user.is_verified,
        })
        
    def patch(self, request):
        """Permite atualizar dados do usuário base, como data de nascimento"""
        user = request.user
        if 'date_of_birth' in request.data:
            from django.utils import timezone
            from datetime import timedelta
            
            # Trava de 3 meses
            if user.last_birth_date_change:
                limit_date = user.last_birth_date_change + timedelta(days=90)
                if timezone.now() < limit_date:
                    return Response(
                        {"error": f"Você só poderá alterar sua data de nascimento novamente a partir de {limit_date.strftime('%d/%m/%Y')}."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            from datetime import date
            try:
                birth_date = date.fromisoformat(str(request.data['date_of_birth']))
            except ValueError:
                return Response({"error": "Data de nascimento inválida."}, status=status.HTTP_400_BAD_REQUEST)

            error = birth_date_error(birth_date)
            if error:
                return Response({"error": error}, status=status.HTTP_400_BAD_REQUEST)

            user.date_of_birth = birth_date
            user.last_birth_date_change = timezone.now()
            user.save()
            return Response({'status': 'updated', 'last_birth_date_change': user.last_birth_date_change})
        return Response({'status': 'no fields updated'}, status=status.HTTP_400_BAD_REQUEST)

class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    permission_classes = (permissions.AllowAny,)
    serializer_class = UserSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'register'

class ProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = ProfileSerializer
    permission_classes = (permissions.IsAuthenticated,)
    
    def get_object(self):
        # Match sem primeira mensagem em 48 h expira aqui também, para o
        # has_active_match devolvido já estar correto.
        from apps.matching.services import expire_due_match_for
        expire_due_match_for(self.request.user)
        # Retorna o perfil do usuário logado ou cria um vazio
        profile, created = Profile.objects.get_or_create(
            user=self.request.user,
            defaults={
                'max_distance_km': 50,
                'min_age_preference': 18,
                'max_age_preference': 99
            }
        )
        return profile

class ProfilePhotoUploadView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    
    def post(self, request, *args, **kwargs):
        profile = request.user.profile
        
        # Verifica limite de 6 fotos
        if profile.photos.count() >= 6:
            return Response(
                {"error": "Limite máximo de 6 fotos atingido."}, 
                status=status.HTTP_400_BAD_REQUEST
            )
            
        # O app envia o arquivo no campo 'image' (mesmo nome do model)
        photo = request.FILES.get('image')
        if not photo:
            return Response({"error": "Nenhuma imagem enviada."}, status=status.HTTP_400_BAD_REQUEST)

        # Valida pelo conteúdo real e regrava sem metadados EXIF (GPS)
        try:
            clean_photo = clean_profile_photo(photo)
        except PhotoError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)

        serializer = ProfilePhotoSerializer(data=request.data)
        if serializer.is_valid():
            existing = profile.photos.all()
            # A primeira foto é sempre a principal; só pode haver uma principal
            make_primary = not existing.exists() or serializer.validated_data.get('is_primary', False)
            if make_primary:
                existing.update(is_primary=False)
            next_order = (max((p.order for p in existing), default=-1) + 1)
            serializer.save(
                profile=profile, image=clean_photo,
                is_primary=make_primary, order=0 if make_primary else next_order,
            )
            if make_primary:
                _move_photo_to_front(profile, serializer.instance)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

class ProfilePhotoUpdateDeleteView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = (permissions.IsAuthenticated,)
    # Imagem só leitura aqui: trocar o arquivo exige passar pelo upload validado
    serializer_class = ProfilePhotoUpdateSerializer
    
    def get_queryset(self):
        return ProfilePhoto.objects.filter(profile=self.request.user.profile)

    def perform_update(self, serializer):
        becomes_primary = serializer.validated_data.get('is_primary') is True
        if serializer.validated_data.get('is_primary') is False and serializer.instance.is_primary:
            # Não dá para ficar sem foto principal: ignora o "desmarcar"
            serializer.validated_data.pop('is_primary')
        photo = serializer.save()
        if becomes_primary:
            ProfilePhoto.objects.filter(profile=photo.profile).exclude(pk=photo.pk).update(is_primary=False)
            _move_photo_to_front(photo.profile, photo)

    def perform_destroy(self, instance):
        profile, was_primary = instance.profile, instance.is_primary
        instance.image.delete(save=False)  # apaga o arquivo do storage também
        instance.delete()
        if was_primary:
            first = profile.photos.order_by('order').first()
            if first:
                first.is_primary = True
                first.save(update_fields=['is_primary'])


def _move_photo_to_front(profile, photo):
    """Coloca a foto na posição 0 e renumera as demais mantendo a ordem."""
    others = list(profile.photos.exclude(pk=photo.pk).order_by('order', 'id'))
    photo.order = 0
    for idx, other in enumerate(others, start=1):
        other.order = idx
    ProfilePhoto.objects.bulk_update([photo, *others], ['order'])


class ProfilePhotoReorderView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    
    def post(self, request, *args, **kwargs):
        # Recebe array com os novos ids das fotos na ordem desejada
        # Exemplo: {'orders': [5, 2, 8]} significa id 5 tem order 0, id 2 tem order 1, id 8 tem order 2
        photo_ids = request.data.get('orders', [])
        
        if not isinstance(photo_ids, list):
            return Response({"error": "Formato inválido. 'orders' deve ser uma lista de IDs."}, status=status.HTTP_400_BAD_REQUEST)
            
        profile = request.user.profile
        
        # Validar segurança (verificar se as fotos pertencem ao usuário)
        existing_photos = {p.id: p for p in profile.photos.all()}
        
        photos_to_update = []
        for idx, p_id in enumerate(photo_ids):
            if p_id in existing_photos:
                photo = existing_photos[p_id]
                photo.order = idx
                photos_to_update.append(photo)
                
        if photos_to_update:
            ProfilePhoto.objects.bulk_update(photos_to_update, ['order'])
            # A primeira da ordem é sempre a foto principal
            first = profile.photos.order_by('order', 'id').first()
            profile.photos.exclude(pk=first.pk).update(is_primary=False)
            profile.photos.filter(pk=first.pk).update(is_primary=True)

        return Response({"status": "Reordenado com sucesso."})


class ProfilePromptListCreateView(generics.ListCreateAPIView):
    permission_classes = (permissions.IsAuthenticated,)
    serializer_class = ProfilePromptSerializer
    
    def get_queryset(self):
        return ProfilePrompt.objects.filter(profile=self.request.user.profile)
        
    def perform_create(self, serializer):
        profile = self.request.user.profile
        if profile.prompts.count() >= 3:
            from rest_framework.exceptions import ValidationError
            raise ValidationError("Limite de 3 prompts atingido.")
        serializer.save(profile=profile)


class ProfilePromptDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = (permissions.IsAuthenticated,)
    serializer_class = ProfilePromptSerializer
    
    def get_queryset(self):
        return ProfilePrompt.objects.filter(profile=self.request.user.profile)


class ChangePasswordView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request, *args, **kwargs):
        user = request.user
        current_password = request.data.get('current_password')
        new_password = request.data.get('new_password')

        if not current_password or not new_password:
            return Response({"error": "current_password and new_password are required"}, status=status.HTTP_400_BAD_REQUEST)

        if not user.check_password(current_password):
            return Response({"error": "Senha atual incorreta."}, status=status.HTTP_400_BAD_REQUEST)

        # Valida a nova senha com os validadores do Django
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError
        try:
            validate_password(new_password, user)
        except ValidationError as e:
            return Response({"error": e.messages}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(new_password)
        user.save()

        # Encerra a sessão nos outros aparelhos e entrega tokens novos para este
        revoke_all_refresh_tokens(user)
        return Response(
            {"success": "Senha alterada com sucesso.", **issue_tokens(user)},
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """Revoga o refresh token deste aparelho (ou de todos, com all_devices=true)."""
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        from rest_framework_simplejwt.exceptions import TokenError
        from rest_framework_simplejwt.tokens import RefreshToken

        if request.data.get('all_devices'):
            revoke_all_refresh_tokens(request.user)
            return Response(status=status.HTTP_204_NO_CONTENT)

        refresh = request.data.get('refresh')
        if refresh:
            try:
                token = RefreshToken(refresh)
                # O simplejwt grava o user_id como texto
                if str(token.get('user_id')) == str(request.user.id):
                    token.blacklist()
            except TokenError:
                pass  # já expirado ou revogado: o objetivo (sair) já está cumprido
        return Response(status=status.HTTP_204_NO_CONTENT)


class WebSocketTicketView(APIView):
    """Ticket de 60 s para abrir o WebSocket sem colocar o JWT na URL."""
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        return Response({'ticket': make_ws_ticket(request.user)})


class DeleteAccountView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def delete(self, request, *args, **kwargs):
        user = request.user
        password = request.data.get('password')

        if not password:
            return Response({"error": "A senha atual é obrigatória para excluir a conta."}, status=status.HTTP_400_BAD_REQUEST)
            
        if not user.check_password(password):
            return Response({"error": "Senha incorreta."}, status=status.HTTP_400_BAD_REQUEST)

        user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DeviceTokenView(APIView):
    """Registra ou atualiza o token de push notification do dispositivo."""
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        token = request.data.get('token')
        platform = request.data.get('platform')

        if not token or not platform:
            return Response(
                {"error": "token e platform são obrigatórios."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if platform not in ('android', 'ios'):
            return Response(
                {"error": "platform deve ser 'android' ou 'ios'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Upsert: se o token já existe (mesmo dispositivo, outro usuário),
        # reatribui para o usuário atual
        device_token, created = DeviceToken.objects.update_or_create(
            token=token,
            defaults={
                'user': request.user,
                'platform': platform,
                'is_active': True,
            }
        )

        serializer = DeviceTokenSerializer(device_token)
        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )

    def delete(self, request):
        """Desativa o token (logout) para parar de enviar pushes a este aparelho."""
        token = request.data.get('token')
        if not token:
            return Response({"error": "token é obrigatório."}, status=status.HTTP_400_BAD_REQUEST)

        DeviceToken.objects.filter(token=token, user=request.user).update(is_active=False)
        return Response(status=status.HTTP_204_NO_CONTENT)


# =============================================
# Códigos por e-mail
# =============================================

def _find_user_by_email(email):
    email = (email or '').strip()
    if not email:
        return None
    return User.objects.filter(email__iexact=email, is_active=True).first()


class PasswordResetRequestView(APIView):
    """
    Envia um código de 6 dígitos para o e-mail. Responde sempre igual, exista a
    conta ou não, para não revelar quem está cadastrado.
    """
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'email_code'

    def post(self, request):
        user = _find_user_by_email(request.data.get('email'))
        if user is not None:
            email_codes.issue_code(user, EmailCode.PURPOSE_PASSWORD_RESET)
        return Response({'detail': 'Se houver uma conta com este e-mail, enviamos um código.'})


class PasswordResetConfirmView(APIView):
    """Troca a senha com o código recebido e desconecta todos os aparelhos."""
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'

    def post(self, request):
        new_password = request.data.get('new_password') or ''
        if not new_password:
            return Response({'error': 'Informe a nova senha.'}, status=status.HTTP_400_BAD_REQUEST)

        user = _find_user_by_email(request.data.get('email'))
        if user is None or not email_codes.consume_code(
            user, EmailCode.PURPOSE_PASSWORD_RESET, request.data.get('code'),
        ):
            return Response(
                {'error': 'Código inválido ou expirado. Peça um novo código.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Sem regras de força de senha: mesma política do cadastro.
        user.set_password(new_password)
        # Quem recebeu o código no e-mail provou que o e-mail é dele.
        user.email_verified = True
        user.save(update_fields=['password', 'email_verified'])
        revoke_all_refresh_tokens(user)
        return Response({'detail': 'Senha redefinida. Entre com a nova senha.'})


class EmailVerificationRequestView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'email_code'

    def post(self, request):
        if request.user.email_verified:
            return Response({'detail': 'Seu e-mail já está confirmado.', 'email_verified': True})
        email_codes.issue_code(request.user, EmailCode.PURPOSE_VERIFY_EMAIL)
        return Response({'detail': 'Enviamos um código para o seu e-mail.', 'email_verified': False})


class EmailVerificationConfirmView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        user = request.user
        if user.email_verified:
            return Response({'email_verified': True})
        if not email_codes.consume_code(user, EmailCode.PURPOSE_VERIFY_EMAIL, request.data.get('code')):
            return Response(
                {'error': 'Código inválido ou expirado.'}, status=status.HTTP_400_BAD_REQUEST,
            )
        user.email_verified = True
        user.save(update_fields=['email_verified'])
        return Response({'email_verified': True})


# =============================================
# Verificação de identidade por selfie
# =============================================

VERIFICATION_GESTURES = [
    'Faça um joinha 👍 com a mão direita',
    'Mostre dois dedos ✌️ ao lado do rosto',
    'Coloque a mão aberta 🖐️ ao lado do rosto',
    'Aponte para o seu queixo ☝️',
    'Faça um "ok" 👌 com a mão esquerda',
]


def _verification_payload(user):
    last = user.verification_requests.order_by('-created_at').first()
    if user.is_verified:
        state = 'approved'
    elif last is None:
        state = 'none'
    else:
        state = last.status
    import secrets
    return {
        'status': state,
        'is_verified': user.is_verified,
        'rejection_reason': last.rejection_reason if last and last.status == VerificationRequest.STATUS_REJECTED else '',
        'submitted_at': last.created_at if last else None,
        # Gesto sorteado para o próximo envio (o app mostra antes da câmera)
        'gesture': secrets.choice(VERIFICATION_GESTURES),
    }


class VerificationView(APIView):
    """GET: situação da verificação. POST: envia selfie + gesto pedido."""
    permission_classes = (permissions.IsAuthenticated,)

    def get_throttles(self):
        if self.request.method == 'POST':
            self.throttle_scope = 'verification'
            return [ScopedRateThrottle()]
        return super().get_throttles()

    def get(self, request):
        return Response(_verification_payload(request.user))

    def post(self, request):
        user = request.user
        if user.is_verified:
            return Response({'error': 'Seu perfil já é verificado.'}, status=status.HTTP_400_BAD_REQUEST)
        if user.verification_requests.filter(status=VerificationRequest.STATUS_PENDING).exists():
            return Response(
                {'error': 'Já existe uma verificação em análise. Aguarde a resposta.'},
                status=status.HTTP_409_CONFLICT,
            )
        profile = getattr(user, 'profile', None)
        if profile is None or not profile.photos.exists():
            return Response(
                {'error': 'Adicione ao menos uma foto ao perfil antes de pedir a verificação.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        gesture = (request.data.get('gesture') or '').strip()
        if gesture not in VERIFICATION_GESTURES:
            return Response({'error': 'Gesto inválido. Recarregue a tela.'}, status=status.HTTP_400_BAD_REQUEST)

        selfie = request.FILES.get('selfie')
        if not selfie:
            return Response({'error': 'Envie a selfie.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            clean = clean_profile_photo(selfie)
        except PhotoError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        VerificationRequest.objects.create(user=user, selfie=clean, gesture=gesture)
        return Response(_verification_payload(user), status=status.HTTP_201_CREATED)
