import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI, profileAPI } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('auth_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [profile, setProfile] = useState(() => {
    const saved = localStorage.getItem('auth_profile');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const isAuthenticated = !!user;

  // Carrega perfil completo do usuário logado
  const loadProfile = useCallback(async () => {
    try {
      const { data } = await profileAPI.getMe();
      setProfile(data);
      localStorage.setItem('auth_profile', JSON.stringify(data));
      return data;
    } catch (err) {
      // Profile pode não existir ainda (primeiro login)
      if (err.response?.status === 404) {
        setProfile(null);
        localStorage.removeItem('auth_profile');
      }
      return null;
    }
  }, []);

  // Verifica se há token salvo e reidrata o estado ao montar
  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem('access_token');
      if (token) {
        try {
          // Busca dados do usuário usando o token armazenado
          const { data: userData } = await authAPI.getMe();
          setUser(userData);
          localStorage.setItem('auth_user', JSON.stringify(userData));

          // Tenta carregar o perfil completo também
          await loadProfile();
        } catch (error) {
          // Apenas apaga os tokens se o erro for definitivamente de autenticação (401/403)
          // Se for erro de rede (undefined status), mantém os tokens e o cache local
          if (error.response?.status === 401 || error.response?.status === 403 || error.response?.status === 400) {
            localStorage.removeItem('access_token');
            localStorage.removeItem('refresh_token');
            localStorage.removeItem('auth_user');
            localStorage.removeItem('auth_profile');
            setUser(null);
            setProfile(null);
          }
        }
      } else {
        // Se não tem token, garante que o cache também é limpo
        setUser(null);
        setProfile(null);
        localStorage.removeItem('auth_user');
        localStorage.removeItem('auth_profile');
      }
      setLoading(false);
    };
    initAuth();
  }, [loadProfile]);

  const login = async (email, password) => {
    setError(null);
    try {
      const { data } = await authAPI.login({ email, password });

      // Armazena tokens
      localStorage.setItem('access_token', data.access);
      localStorage.setItem('refresh_token', data.refresh);

      // Seta dados do usuário retornados pelo JWT customizado
      setUser(data.user);
      localStorage.setItem('auth_user', JSON.stringify(data.user));

      // Carrega perfil completo
      await loadProfile();

      return { success: true, user: data.user };
    } catch (err) {
      const msg = err.response?.data?.detail || 'Credenciais inválidas.';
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
      const errors = err.response?.data;
      let msg = 'Erro ao cadastrar.';
      if (errors) {
        const firstKey = Object.keys(errors)[0];
        msg = Array.isArray(errors[firstKey]) ? errors[firstKey][0] : errors[firstKey];
      }
      setError(msg);
      return { success: false, error: msg };
    }
  };

  const logout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('auth_user');
    localStorage.removeItem('auth_profile');
    setUser(null);
    setProfile(null);
  };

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
