import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI, profileAPI, clearStoredSession, storeTokens, apiErrorMessage } from '../services/api';
import { Preferences } from '@capacitor/preferences';
import { initPushNotifications, unregisterPushToken } from '../services/pushNotifications';
import { clearDiscoveryCache } from '../pages/DiscoveryPage';
import { clearChatCache } from '../services/chatCache';
import { startNotifications, stopNotifications } from '../services/notifications';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const isAuthenticated = !!user;

  // Carrega perfil completo do usuário logado
  const loadProfile = useCallback(async () => {
    try {
      const { data } = await profileAPI.getMe();
      setProfile(data);
      await Preferences.set({ key: 'auth_profile', value: JSON.stringify(data) });
      return data;
    } catch (err) {
      // Profile pode não existir ainda (primeiro login)
      if (err.response?.status === 404) {
        setProfile(null);
        await Preferences.remove({ key: 'auth_profile' });
      }
      return null;
    }
  }, []);

  // Verifica se há token salvo e reidrata o estado ao montar
  useEffect(() => {
    const initAuth = async () => {
      const { value: token } = await Preferences.get({ key: 'access_token' });
      const { value: savedUser } = await Preferences.get({ key: 'auth_user' });
      const { value: savedProfile } = await Preferences.get({ key: 'auth_profile' });

      if (savedUser) setUser(JSON.parse(savedUser));
      if (savedProfile) setProfile(JSON.parse(savedProfile));

      if (token) {
        // Sessão já guardada no aparelho: abre na hora com ela e confirma com o
        // servidor em segundo plano (cada ida ao servidor custa mais de 1 s).
        if (savedUser && savedProfile) setLoading(false);
        try {
          // Conta e perfil ao mesmo tempo: um não depende do outro
          const [{ data: userData }] = await Promise.all([authAPI.getMe(), loadProfile()]);
          setUser(userData);
          await Preferences.set({ key: 'auth_user', value: JSON.stringify(userData) });
        } catch (error) {
          // Apenas apaga os tokens se o erro for definitivamente de autenticação (401/403)
          // Se for erro de rede (undefined status), mantém os tokens e o cache local
          if (error.response?.status === 401 || error.response?.status === 403 || error.response?.status === 400) {
            await clearStoredSession();
            setUser(null);
            setProfile(null);
          }
        }
      } else {
        // Se não tem token, garante que o cache também é limpo
        setUser(null);
        setProfile(null);
        await Preferences.remove({ key: 'auth_user' });
        await Preferences.remove({ key: 'auth_profile' });
      }
      setLoading(false);
    };
    initAuth();
  }, [loadProfile]);

  useEffect(() => {
    if (isAuthenticated && !loading) {
      initPushNotifications();
    }
  }, [isAuthenticated, loading]);

  // Canal de avisos em tempo real: aberto em qualquer tela enquanto houver login
  useEffect(() => {
    if (!isAuthenticated || loading) return undefined;
    startNotifications();
    return () => stopNotifications();
  }, [isAuthenticated, loading]);

  const login = async (email, password) => {
    setError(null);
    // Garante que nenhum dado de uma sessão anterior sobreviva ao novo login
    clearDiscoveryCache();
    clearChatCache();
    try {
      const { data } = await authAPI.login({ email, password });

      // Armazena tokens
      await storeTokens(data);

      // Seta dados do usuário retornados pelo JWT customizado
      setUser(data.user);
      await Preferences.set({ key: 'auth_user', value: JSON.stringify(data.user) });

      // Carrega perfil completo
      await loadProfile();

      return { success: true, user: data.user };
    } catch (err) {
      const msg = apiErrorMessage(err, 'E-mail ou senha incorretos.');
      setError(msg);
      return { success: false, error: msg };
    }
  };

  const register = async (userData) => {
    setError(null);
    try {
      await authAPI.register(userData);
      // Faz login automático após cadastro
      const result = await login(userData.email, userData.password);
      return result;
    } catch (err) {
      const msg = apiErrorMessage(err, 'Erro ao cadastrar.');
      setError(msg);
      return { success: false, error: msg };
    }
  };

  const logout = async () => {
    // Precisa rodar com o token ainda válido
    await unregisterPushToken();
    // Revoga o refresh token no servidor: mesmo que alguém o copie, não serve mais
    try {
      const { value: refresh } = await Preferences.get({ key: 'refresh_token' });
      if (refresh) await authAPI.logout(refresh);
    } catch {
      // Sem rede: sai localmente mesmo assim
    }
    await clearStoredSession();
    setUser(null);
    setProfile(null);
    clearDiscoveryCache();
    clearChatCache();
  };

  // Recarrega os dados da conta (ex.: depois de confirmar o e-mail)
  const loadUser = useCallback(async () => {
    try {
      const { data } = await authAPI.getMe();
      setUser(data);
      await Preferences.set({ key: 'auth_user', value: JSON.stringify(data) });
      return data;
    } catch {
      return null;
    }
  }, []);

  const updateProfile = async (data) => {
    try {
      const { data: updated } = await profileAPI.patchMe(data);
      setProfile(updated);
      // Atualiza has_profile no user, pois agora tem perfil completo
      setUser((prev) => prev ? { ...prev, has_profile: true } : prev);
      return { success: true, data: updated };
    } catch (err) {
      return { success: false, error: err.response?.data };
    }
  };

  const value = {
    user,
    profile,
    loading,
    error,
    isAuthenticated,
    login,
    register,
    logout,
    loadProfile,
    loadUser,
    updateProfile,
    setError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
