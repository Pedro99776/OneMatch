import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, Lock, Mail } from 'lucide-react';
import { authAPI, apiErrorMessage } from '../services/api';
import { useToast } from '../contexts/ToastContext';

/**
 * Recuperar senha em dois passos:
 * 1) informa o e-mail e recebe um código de 6 dígitos;
 * 2) digita o código e a nova senha. Todos os aparelhos são desconectados.
 */
export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const requestCode = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setError('');
    try {
      await authAPI.requestPasswordReset(email.trim());
      setInfo(`Se houver uma conta com ${email.trim()}, enviamos um código de 6 dígitos. Ele vale por 15 minutos. Confira também o spam.`);
      setStep('code');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const confirm = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await authAPI.confirmPasswordReset({ email: email.trim(), code: code.trim(), new_password: password });
      toast.success('Senha redefinida! Entre com a nova senha.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#0a0a0f] flex flex-col relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-[-15%] right-[-10%] w-[300px] h-[300px] rounded-full bg-purple-600/5 blur-[80px]" />
        <div className="absolute bottom-[-15%] left-[-10%] w-[300px] h-[300px] rounded-full bg-red-600/5 blur-[80px]" />
      </div>

      <div className="relative z-10 px-6" style={{ paddingTop: 'calc(var(--sat) + 16px)' }}>
        <Link to="/login" className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-gray-100 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Voltar para o login
        </Link>
      </div>

      <div className="relative z-10 flex-1 flex items-center justify-center px-6 pb-12">
        <div className="w-full max-w-sm animate-fade-in-up">
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto mb-5">
              <KeyRound className="w-8 h-8 text-purple-400" />
            </div>
            <h1 className="text-3xl font-bold font-heading mb-2">Esqueci a senha</h1>
            <p className="text-gray-400 text-sm">
              {step === 'email' ? 'Enviamos um código para o seu e-mail.' : 'Digite o código e escolha uma nova senha.'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm animate-fade-in">{error}</div>
          )}

          {step === 'email' ? (
            <form onSubmit={requestCode} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-2" htmlFor="reset-email">E-mail</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                  <input id="reset-email" type="email" required autoComplete="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" className="input-field !pl-12" />
                </div>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full !py-3.5 disabled:opacity-50">
                <span className="flex justify-center">{loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Enviar código'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={confirm} className="space-y-5">
              {info && <p className="text-xs text-gray-400 bg-white/5 rounded-xl p-3">{info}</p>}
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-2" htmlFor="reset-code">Código</label>
                <input id="reset-code" required inputMode="numeric" autoComplete="one-time-code" value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000" className="input-field text-center text-xl tracking-[0.5em]" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-2" htmlFor="reset-password">Nova senha</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                  <input id="reset-password" type={showPassword ? 'text' : 'password'} required autoComplete="new-password"
                    value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Sua nova senha"
                    className="input-field !pl-12 !pr-12" />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-100 transition-colors">
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading || code.length !== 6 || !password} className="btn-primary w-full !py-3.5 disabled:opacity-50">
                <span className="flex justify-center">{loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Redefinir senha'}</span>
              </button>
              <button type="button" onClick={requestCode} disabled={loading} className="w-full text-sm text-purple-400 hover:text-purple-300">
                Não chegou? Enviar outro código
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
