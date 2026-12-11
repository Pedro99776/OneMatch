import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Clock, Loader2, Mail, ShieldAlert, ShieldCheck } from 'lucide-react';
import { authAPI, profileAPI, apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import VerificationModal from './VerificationModal';
import SectionCard from '../ui/SectionCard';

/**
 * Confiança da conta: e-mail confirmado e selo de verificado.
 */
export default function TrustCard() {
  const { user, loadUser } = useAuth();
  const toast = useToast();
  const [verification, setVerification] = useState(null);
  const [showVerify, setShowVerify] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const refreshVerification = useCallback(() => {
    profileAPI.getVerification().then(({ data }) => setVerification(data)).catch(() => {});
  }, []);

  useEffect(() => { refreshVerification(); }, [refreshVerification]);

  const sendCode = async () => {
    setBusy(true);
    try {
      await authAPI.requestEmailVerification();
      setCodeSent(true);
      toast.success('Enviamos um código de 6 dígitos para o seu e-mail.');
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await authAPI.confirmEmailVerification(code.trim());
      await loadUser();
      setCodeSent(false);
      setCode('');
      toast.success('E-mail confirmado!');
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const vStatus = verification?.status;

  return (
    <SectionCard icon={ShieldCheck} tone="sky" title="Confiança da conta" subtitle="E-mail confirmado e selo de verificado" bodyClassName="space-y-4">

      {/* E-mail */}
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${user?.email_verified ? 'bg-green-500/10' : 'bg-amber-500/10'}`}>
          <Mail className={`w-5 h-5 ${user?.email_verified ? 'text-green-400' : 'text-amber-400'}`} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-200">E-mail {user?.email_verified ? 'confirmado' : 'não confirmado'}</p>
          <p className="text-xs text-gray-500 truncate">{user?.email}</p>
          {!user?.email_verified && !codeSent && (
            <button onClick={sendCode} disabled={busy} className="mt-2 text-xs font-semibold text-purple-400 hover:text-purple-300">
              {busy ? 'Enviando...' : 'Enviar código de confirmação'}
            </button>
          )}
          {!user?.email_verified && codeSent && (
            <form onSubmit={confirmCode} className="mt-2 flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                className="input-field !py-2 text-sm tracking-[0.3em] w-32"
                aria-label="Código de 6 dígitos"
              />
              <button type="submit" disabled={busy || code.length !== 6} className="btn-primary !py-2 !px-4 text-sm disabled:opacity-40">
                <span>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirmar'}</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Selo de verificado */}
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${vStatus === 'approved' ? 'bg-sky-500/10' : 'bg-purple-500/10'}`}>
          {vStatus === 'pending' ? <Clock className="w-5 h-5 text-purple-400" />
            : vStatus === 'rejected' ? <ShieldAlert className="w-5 h-5 text-amber-400" />
              : <BadgeCheck className={`w-5 h-5 ${vStatus === 'approved' ? 'text-sky-400' : 'text-purple-400'}`} />}
        </div>
        <div className="flex-1 min-w-0">
          {vStatus === 'approved' && (
            <>
              <p className="text-sm font-medium text-gray-200">Perfil verificado</p>
              <p className="text-xs text-gray-500">O selo aparece no seu card e no seu perfil.</p>
            </>
          )}
          {vStatus === 'pending' && (
            <>
              <p className="text-sm font-medium text-gray-200">Verificação em análise</p>
              <p className="text-xs text-gray-500">Você recebe uma notificação quando terminarmos.</p>
            </>
          )}
          {(vStatus === 'none' || vStatus === 'rejected' || !vStatus) && (
            <>
              <p className="text-sm font-medium text-gray-200">
                {vStatus === 'rejected' ? 'Verificação não aprovada' : 'Ganhe o selo de verificado'}
              </p>
              <p className="text-xs text-gray-500">
                {vStatus === 'rejected' && verification?.rejection_reason
                  ? verification.rejection_reason
                  : 'Mostra que você é você. Perfis verificados passam mais confiança.'}
              </p>
              <button onClick={() => setShowVerify(true)} className="mt-2 text-xs font-semibold text-purple-400 hover:text-purple-300">
                {vStatus === 'rejected' ? 'Tentar de novo' : 'Verificar com uma selfie'}
              </button>
            </>
          )}
        </div>
      </div>

      {showVerify && (
        <VerificationModal
          onClose={() => setShowVerify(false)}
          onSubmitted={(data) => {
            setVerification(data);
            setShowVerify(false);
            toast.success('Selfie enviada! Avisamos quando a análise terminar.');
          }}
        />
      )}
    </SectionCard>
  );
}
