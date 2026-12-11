from django.urls import path
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)
from .serializers import CustomTokenObtainPairSerializer
from .views import (
    RegisterView, ProfileView, ProfilePhotoUploadView, ProfilePhotoUpdateDeleteView, ProfilePhotoReorderView, MeView,
    ChangePasswordView, DeleteAccountView, ProfilePromptListCreateView, ProfilePromptDetailView, DeviceTokenView,
    LogoutView, WebSocketTicketView,
    PasswordResetRequestView, PasswordResetConfirmView,
    EmailVerificationRequestView, EmailVerificationConfirmView, VerificationView,
)

class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'


class ThrottledTokenRefreshView(TokenRefreshView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'refresh'


urlpatterns = [
    # Autenticação (JWT)
    path('register/', RegisterView.as_view(), name='auth_register'),
    path('login/', CustomTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('login/refresh/', ThrottledTokenRefreshView.as_view(), name='token_refresh'),
    path('logout/', LogoutView.as_view(), name='auth_logout'),
    path('ws-ticket/', WebSocketTicketView.as_view(), name='ws_ticket'),

    # Recuperar senha e confirmar e-mail (códigos de 6 dígitos)
    path('password-reset/request/', PasswordResetRequestView.as_view(), name='password_reset_request'),
    path('password-reset/confirm/', PasswordResetConfirmView.as_view(), name='password_reset_confirm'),
    path('email/verify/request/', EmailVerificationRequestView.as_view(), name='email_verify_request'),
    path('email/verify/confirm/', EmailVerificationConfirmView.as_view(), name='email_verify_confirm'),

    # Verificação de identidade (selfie)
    path('verification/', VerificationView.as_view(), name='verification'),
    
    # Usuário logado
    path('me/', MeView.as_view(), name='auth_me'),
    
    # Perfil
    path('profile/me/', ProfileView.as_view(), name='profile_me'),
    path('profile/photos/', ProfilePhotoUploadView.as_view(), name='profile_photos'),
    path('profile/photos/reorder/', ProfilePhotoReorderView.as_view(), name='profile_photos_reorder'),
    path('profile/photos/<int:pk>/', ProfilePhotoUpdateDeleteView.as_view(), name='profile_photo_update_delete'),
    
    # Prompts
    path('profile/prompts/', ProfilePromptListCreateView.as_view(), name='profile_prompts'),
    path('profile/prompts/<int:pk>/', ProfilePromptDetailView.as_view(), name='profile_prompt_detail'),
    
    # Segurança
    path('profile/change-password/', ChangePasswordView.as_view(), name='change_password'),
    path('profile/delete-account/', DeleteAccountView.as_view(), name='delete_account'),
    
    # Push Notifications
    path('device-token/', DeviceTokenView.as_view(), name='device_token'),
]
