import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Clock, Loader2, Mail, ShieldAlert } from 'lucide-react';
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

  const linkClass = 'mt-2 text-sm font-semibold text-act-400 hover:text-act-300 transition-colors';

  return (
    <SectionCard title="Confiança da conta" subtitle="E-mail confirmado e selo de verificado" bodyClassName="space-y-5">

      {/* E-mail */}
      <div className="flex items-start gap-3">
        <Mail className={`w-5 h-5 mt-0.5 flex-shrink-0 ${user?.email_verified ? 'text-green-500' : 'text-amber-500'}`} aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-100">E-mail {user?.email_verified ? 'confirmado' : 'não confirmado'}</p>
          <p className="text-sm text-gray-400 truncate">{user?.email}</p>
          {!user?.email_verified && !codeSent && (
            <button type="button" onClick={sendCode} disabled={busy} className={linkClass}>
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
                className="input-field !py-2 text-base tracking-[0.3em] tabular-nums w-36"
                aria-label="Código de 6 dígitos"
              />
              <button type="submit" disabled={busy || code.length !== 6} className="btn-primary !min-h-0 !py-2 !px-4 text-sm disabled:opacity-40">
                <span>{busy ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Confirmando" /> : 'Confirmar'}</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Selo de verificado */}
      <div className="flex items-start gap-3">
        {vStatus === 'pending' ? <Clock className="w-5 h-5 mt-0.5 flex-shrink-0 text-gray-400" aria-hidden="true" />
          : vStatus === 'rejected' ? <ShieldAlert className="w-5 h-5 mt-0.5 flex-shrink-0 text-amber-500" aria-hidden="true" />
            : <BadgeCheck className={`w-5 h-5 mt-0.5 flex-shrink-0 ${vStatus === 'approved' ? 'text-sky-500' : 'text-gray-400'}`} aria-hidden="true" />}
        <div className="flex-1 min-w-0">
          {vStatus === 'approved' && (
            <>
              <p className="text-sm font-medium text-gray-100">Perfil verificado</p>
              <p className="text-sm text-gray-400">O selo aparece no seu card e no seu perfil.</p>
            </>
          )}
          {vStatus === 'pending' && (
            <>
              <p className="text-sm font-medium text-gray-100">Verificação em análise</p>
              <p className="text-sm text-gray-400">Você recebe uma notificação quando terminarmos.</p>
            </>
          )}
          {(vStatus === 'none' || vStatus === 'rejected' || !vStatus) && (
            <>
              <p className="text-sm font-medium text-gray-100">
                {vStatus === 'rejected' ? 'Verificação não aprovada' : 'Ganhe o selo de verificado'}
              </p>
              <p className="text-sm text-gray-400">
                {vStatus === 'rejected' && verification?.rejection_reason
                  ? verification.rejection_reason
                  : 'Mostra que você é você. Perfis verificados passam mais confiança.'}
              </p>
              <button type="button" onClick={() => setShowVerify(true)} className={linkClass}>
                {vStatus === 'rejected' ? 'Tentar de novo' : 'Verificar com uma selfie'}
              </button>
            </>
          )}
        </div>
      </div>

      <VerificationModal
        open={showVerify}
        onClose={() => setShowVerify(false)}
        onSubmitted={(data) => {
          setVerification(data);
          setShowVerify(false);
          toast.success('Selfie enviada! Avisamos quando a análise terminar.');
        }}
      />
    </SectionCard>
  );
}
