import axios from 'axios';
import { Preferences } from '@capacitor/preferences';

// Base URL — em dev aponta para o proxy do Vite (que redireciona ao Django na porta 8000)
export const API_BASE_URL = import.meta.env.VITE_API_URL || '';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// =============================================
// Sessão: armazenamento dos tokens
// =============================================

export async function clearStoredSession() {
  await Preferences.remove({ key: 'access_token' });
  await Preferences.remove({ key: 'refresh_token' });
  await Preferences.remove({ key: 'auth_user' });
  await Preferences.remove({ key: 'auth_profile' });
}

export async function storeTokens({ access, refresh }) {
  if (access) await Preferences.set({ key: 'access_token', value: access });
  if (refresh) await Preferences.set({ key: 'refresh_token', value: refresh });
}

// Interceptor: adiciona token JWT em toda requisição autenticada
api.interceptors.request.use(
  async (config) => {
    const { value: token } = await Preferences.get({ key: 'access_token' });
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// =============================================
// Renovação do access token
// =============================================
// O servidor gira o refresh token a cada uso e revoga o anterior. Por isso:
//  - o refresh novo PRECISA ser salvo;
//  - só pode haver UMA renovação em andamento: várias requisições que recebem
//    401 ao mesmo tempo esperam a mesma promessa (senão a segunda usaria um
//    refresh já revogado e derrubaria a sessão).
let refreshPromise = null;

export function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const { value: refreshToken } = await Preferences.get({ key: 'refresh_token' });
      if (!refreshToken) throw new Error('No refresh token');
      const { data } = await axios.post(`${API_BASE_URL}/api/auth/login/refresh/`, {
        refresh: refreshToken,
      });
      await storeTokens(data);
      return data.access;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

const AUTH_PATHS_WITHOUT_REFRESH = ['/api/auth/login/', '/api/auth/register/', '/api/auth/password-reset/'];

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config || {};
    const url = originalRequest.url || '';
    const isPublicAuthRequest = AUTH_PATHS_WITHOUT_REFRESH.some((p) => url.includes(p));

    if (error.response?.status === 401 && !originalRequest._retry && !isPublicAuthRequest) {
      originalRequest._retry = true;

      try {
        const access = await refreshAccessToken();
        originalRequest.headers.Authorization = `Bearer ${access}`;
        return api(originalRequest);
      } catch (refreshError) {
        const status = refreshError.response?.status;
        if (status === 401 || status === 400 || status === 403 || refreshError.message === 'No refresh token') {
          await clearStoredSession();
          if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
            window.location.href = '/login';
          }
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

// Mensagem de erro amigável a partir de uma resposta da API
export function apiErrorMessage(err, fallback = 'Algo deu errado. Tente novamente.') {
  if (!err?.response) return 'Sem conexão com o servidor. Verifique sua internet.';
  const data = err.response.data;
  if (!data) return fallback;
  if (typeof data === 'string') return fallback;
  if (data.error) return Array.isArray(data.error) ? data.error[0] : data.error;
  if (data.message) return data.message;
  if (data.detail) return data.detail;
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const value = data[firstKey];
    return Array.isArray(value) ? value[0] : String(value);
  }
  return fallback;
}

// =============================================
// API Methods — mapeiam para o Django REST API
// =============================================

// Auth
export const authAPI = {
  register: (data) => api.post('/api/auth/register/', data),
  login: (data) => api.post('/api/auth/login/', data),
  logout: (refresh) => api.post('/api/auth/logout/', { refresh }),
  logoutAllDevices: () => api.post('/api/auth/logout/', { all_devices: true }),
  getMe: () => api.get('/api/auth/me/'),
  getWsTicket: () => api.post('/api/auth/ws-ticket/'),
  requestPasswordReset: (email) => api.post('/api/auth/password-reset/request/', { email }),
  confirmPasswordReset: (data) => api.post('/api/auth/password-reset/confirm/', data),
  requestEmailVerification: () => api.post('/api/auth/email/verify/request/'),
  confirmEmailVerification: (code) => api.post('/api/auth/email/verify/confirm/', { code }),
};

// Profile
export const profileAPI = {
  getMe: () => api.get('/api/auth/profile/me/'),
  updateMe: (data) => api.put('/api/auth/profile/me/', data),
  patchMe: (data) => api.patch('/api/auth/profile/me/', data),
  updateDateOfBirth: (date_of_birth) => api.patch('/api/auth/me/', { date_of_birth }),
  uploadPhoto: (formData) =>
    api.post('/api/auth/profile/photos/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  updatePhoto: (photoId, data) => api.patch(`/api/auth/profile/photos/${photoId}/`, data),
  deletePhoto: (photoId) => api.delete(`/api/auth/profile/photos/${photoId}/`),
  reorderPhotos: (orders) => api.post('/api/auth/profile/photos/reorder/', { orders }),

  getPrompts: () => api.get('/api/auth/profile/prompts/'),
  createPrompt: (data) => api.post('/api/auth/profile/prompts/', data),
  updatePrompt: (id, data) => api.patch(`/api/auth/profile/prompts/${id}/`, data),
  deletePrompt: (id) => api.delete(`/api/auth/profile/prompts/${id}/`),

  changePassword: (data) => api.post('/api/auth/profile/change-password/', data),
  deleteAccount: (password) => api.delete('/api/auth/profile/delete-account/', { data: { password } }),

  getVerification: () => api.get('/api/auth/verification/'),
  submitVerification: (formData) =>
    api.post('/api/auth/verification/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
};

// Discovery
export const discoveryAPI = {
  getFeed: (excludeIds = []) =>
    api.get('/api/discover/feed/', {
      params: excludeIds.length ? { exclude: excludeIds.slice(-200).join(',') } : {},
    }),
};

// Matching
export const matchingAPI = {
  giveLike: (toUserId, isSuperLike = false, comment = null) =>
    api.post('/api/matching/like/', {
      to_user_id: toUserId,
      is_super_like: isSuperLike,
      ...(comment ? { comment: comment.text, comment_target: comment.target } : {}),
    }),
  givePass: (toUserId) => api.post('/api/matching/pass/', { to_user_id: toUserId }),
  getCurrentMatch: () => api.get('/api/matching/current/'),
  getReceivedLikes: () => api.get('/api/matching/likes/received/'),
  getSentLikes: () => api.get('/api/matching/likes/sent/'),
  getLastEndedMatch: () => api.get('/api/matching/last-ended/'),
  unmatch: (matchId, data = {}) => api.post(`/api/matching/${matchId}/unmatch/`, data),
};

// Chat
export const chatAPI = {
  // Match + últimas mensagens num pedido só (abertura do chat)
  getCurrent: () => api.get('/api/chat/current/'),
  getMessages: (matchId, beforeId = null) =>
    api.get(`/api/chat/${matchId}/messages/`, {
      params: beforeId ? { before: beforeId } : {},
    }),
  // Encontro marcado: {place, area, starts_at} -> {message, replaced}
  proposeDate: (matchId, data) => api.post(`/api/chat/${matchId}/dates/`, data),
  // action: 'accept' | 'decline' | 'cancel' -> {date}
  respondDate: (matchId, messageId, action) => api.post(`/api/chat/${matchId}/dates/${messageId}/`, { action }),
  // Pergunta a dois -> {pair_question}
  answerPairQuestion: (matchId, answer) => api.post(`/api/chat/${matchId}/pair-question/`, { answer }),
};

// Segurança entre usuários
export const safetyAPI = {
  block: (userId) => api.post('/api/safety/blocks/', { user_id: userId }),
  unblock: (userId) => api.delete(`/api/safety/blocks/${userId}/`),
  listBlocks: () => api.get('/api/safety/blocks/'),
  report: (data) => api.post('/api/safety/reports/', data),
};

export default api;
