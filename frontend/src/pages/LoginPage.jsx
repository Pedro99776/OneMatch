import { Capacitor } from '@capacitor/core';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, ArrowLeft, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import BrandMark from '../components/BrandMark';
import AuthPanel from '../components/landing/AuthPanel';
import FormError from '../components/landing/FormError';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login, error, setError } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    const result = await login(email, password);
    setIsLoading(false);
    if (result.success) {
      // Redireciona para setup se perfil não está completo, senão para discover
      navigate(result.user?.has_profile ? '/discover' : '/profile/setup');
    }
  };

  return (
    <div className="min-h-dvh flex bg-canvas">
      {/* Esquerda: painel vinho (só em telas grandes) */}
      <AuthPanel />

      {/* Direita: formulário */}
      <div className="w-full lg:w-1/2 flex flex-col min-h-dvh">
        {/* Voltar para a página inicial (só na web; no app o login é a primeira tela) */}
        {!Capacitor.isNativePlatform() && (
          <div
            className="p-6 flex-shrink-0"
            style={{ paddingTop: 'calc(var(--sat, env(safe-area-inset-top)) + 24px)' }}
          >
            <Link to="/" className="inline-flex items-center gap-2 text-gray-400 hover:text-gray-100 transition-colors">
              <ArrowLeft className="w-5 h-5" />
              <span className="text-sm font-medium">Voltar</span>
            </Link>
          </div>
        )}

        <div
          className="flex-1 flex items-center justify-center px-6 pb-12"
          style={{ paddingBottom: 'calc(var(--sab, env(safe-area-inset-bottom)) + 48px)' }}
        >
          <div className="w-full max-w-sm">
            <div className="text-center mb-10 lg:text-left">
              <BrandMark tile size={64} showName={false} className="mb-5 lg:hidden" />
              <h1 className="text-3xl font-bold text-gray-100">Entrar</h1>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-gray-400 mb-2">E-mail</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    placeholder="seu@email.com"
                    className="input-field !pl-12"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-gray-400 mb-2">Senha</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null); }}
                    placeholder="Sua senha"
                    className="input-field !pl-12 !pr-12"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-100 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end -mt-2">
                <Link to="/forgot-password" className="text-sm text-act-400 hover:text-act-300 transition-colors">
                  Esqueci minha senha
                </Link>
              </div>

              <FormError>{error}</FormError>

              <button
                id="login-submit"
                type="submit"
                disabled={isLoading}
                className="btn-primary w-full !py-3.5 text-base disabled:opacity-50"
              >
                <span className="flex items-center justify-center gap-2">
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Entrar'}
                </span>
              </button>
            </form>

            <p className="text-center mt-8 text-gray-400 text-sm">
              Não tem uma conta?{' '}
              <Link to="/register" className="text-act-400 hover:text-act-300 font-medium transition-colors">
                Cadastre-se
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
