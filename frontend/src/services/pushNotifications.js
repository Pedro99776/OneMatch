import { PushNotifications } from '@capacitor/push-notifications';
import { Capacitor } from '@capacitor/core';
import api from './api';

// Flag para garantir que os listeners só são registrados UMA vez por sessão
let _listenersRegistered = false;

// Token FCM do dispositivo na sessão atual (usado para desativar no logout)
let _currentDeviceToken = null;

/**
 * Desativa o token do dispositivo no backend para que o usuário que saiu
 * não continue recebendo pushes (ex.: prévias de mensagens) neste aparelho.
 * Deve ser chamado ANTES de apagar as credenciais.
 */
export async function unregisterPushToken() {
  const token = _currentDeviceToken;
  _currentDeviceToken = null;
  if (!token) return;
  try {
    await api.delete('/api/auth/device-token/', { data: { token } });
  } catch (err) {
    console.error('Failed to unregister device token:', err);
  }
}

/**
 * Inicializa push notifications no dispositivo nativo.
 * - Pede permissão ao usuário
 * - Registra no FCM (Android) / APNs (iOS)
 * - Envia o token para o backend Django
 * - Trata notificações recebidas e tap
 */
export async function initPushNotifications() {
  // Push notifications só funcionam em plataformas nativas
  if (!Capacitor.isNativePlatform()) return;

  try {
    // Verifica/pede permissão
    let permission = await PushNotifications.checkPermissions();

    if (permission.receive === 'prompt') {
      permission = await PushNotifications.requestPermissions();
    }

    if (permission.receive !== 'granted') {
      console.log('Push notifications permission not granted');
      return;
    }

    // Registra no FCM/APNs
    await PushNotifications.register();

    // Só registra listeners uma vez (evita duplicatas em re-renders do React)
    if (_listenersRegistered) return;
    _listenersRegistered = true;

    // Listener: token de registro recebido
    PushNotifications.addListener('registration', async (token) => {
      try {
        _currentDeviceToken = token.value;
        await registerDeviceToken(token.value, Capacitor.getPlatform());
      } catch (err) {
        console.error('Failed to register device token:', err);
      }
    });

    // Listener: erro no registro
    PushNotifications.addListener('registrationError', (error) => {
      console.error('Push registration error:', error);
    });

    // Listener: notificação recebida com app em foreground
    PushNotifications.addListener('pushNotificationReceived', () => {
      // Em primeiro plano as telas já recebem os eventos pelo WebSocket
    });

    // Listener: usuário clicou na notificação
    PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
      const data = notification.notification.data;
      // Cada tipo de push abre a tela certa
      const routes = {
        match_created: '/chat',
        new_message: '/chat',
        match_ended: '/discover', // a tela de "match encerrado" aparece lá
        verification: '/profile',
      };
      const target = routes[data?.type];
      if (target && window.location.pathname !== target) {
        window.location.href = target;
      }
    });
  } catch (err) {
    console.error('Failed to initialize push notifications:', err);
  }
}

/**
 * Envia o device token para o backend Django para armazenamento.
 */
async function registerDeviceToken(token, platform) {
  return api.post('/api/auth/device-token/', { token, platform });
}
