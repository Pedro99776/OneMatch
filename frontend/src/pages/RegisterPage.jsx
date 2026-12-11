import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, ArrowLeft, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import BrandMark from '../components/BrandMark';
import AuthPanel from '../components/landing/AuthPanel';
import FormError from '../components/landing/FormError';

export default function RegisterPage() {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState('');
  const { register, error, setError } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setLocalError('');
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (formData.password !== formData.confirmPassword) {
      setLocalError('As senhas não coincidem.');
      return;
    }

    setIsLoading(true);
    const result = await register({
      email: formData.email,
      password: formData.password,
    });
    setIsLoading(false);

    if (result.success) {
      navigate('/profile/setup');
    }
  };

  const displayError = localError || error;

  return (
    <div className="min-h-dvh flex bg-canvas">
      {/* Esquerda: painel vinho (só em telas grandes) */}
      <AuthPanel>
        Um match por vez.{' '}
        <span className="text-[#f7c6cf]">Enquanto ele dura, o Explorar pausa.</span>
      </AuthPanel>

      {/* Direita: formulário */}
      <div className="w-full lg:w-1/2 flex flex-col min-h-dvh">
        <div
          className="p-6 flex-shrink-0"
          style={{ paddingTop: 'calc(var(--sat, env(safe-area-inset-top)) + 24px)' }}
        >
          {/* No app a página inicial não existe: volta para o login */}
          <Link to={Capacitor.isNativePlatform() ? '/login' : '/'} className="inline-flex items-center gap-2 text-gray-400 hover:text-gray-100 transition-colors">
            <ArrowLeft className="w-5 h-5" />
            <span className="text-sm font-medium">Voltar</span>
          </Link>
        </div>

        <div
          className="flex-1 flex items-center justify-center px-6 pb-12"
          style={{ paddingBottom: 'calc(var(--sab, env(safe-area-inset-bottom)) + 48px)' }}
        >
          <div className="w-full max-w-sm">
            <div className="text-center mb-8 lg:text-left">
              <BrandMark tile size={64} showName={false} className="mb-5 lg:hidden" />
              <h1 className="text-3xl font-bold text-gray-100 mb-2">Criar conta</h1>
              <p className="text-gray-400">Comece pelo seu e-mail.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="register-email" className="block text-sm font-medium text-gray-400 mb-2">E-mail</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                  <input
                    id="register-email"
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="seu@email.com"
                    className="input-field !pl-12"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="register-password" className="block text-sm font-medium text-gray-400 mb-2">Senha</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                  <input
                    id="register-password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Crie uma senha"
                    className="input-field !pl-12 !pr-12"
                    autoComplete="new-password"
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

              <div>
                <label htmlFor="register-confirm-password" className="block text-sm font-medium text-gray-400 mb-2">Confirmar senha</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                  <input
                    id="register-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    name="confirmPassword"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    placeholder="Repita a senha"
                    className="input-field !pl-12"
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>

              <div className="pt-2 space-y-4">
                <FormError>{displayError}</FormError>

                <button
                  id="register-submit"
                  type="submit"
                  disabled={isLoading}
                  className="btn-primary w-full !py-3.5 text-base disabled:opacity-50"
                >
                  <span className="flex items-center justify-center gap-2">
                    {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Criar conta'}
                  </span>
                </button>
              </div>
            </form>

            <p className="text-center mt-8 text-gray-400 text-sm">
              Já tem uma conta?{' '}
              <Link to="/login" className="text-act-400 hover:text-act-300 font-medium transition-colors">
                Fazer login
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
