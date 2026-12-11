import { useState } from 'react';
import { User } from 'lucide-react';
import Portal from '../Portal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import '../../styles/chat.css';

/**
 * Explica a quem NÃO encerrou o que aconteceu com o match.
 * Nunca revela bloqueio: nesse caso aparece só "o match foi encerrado".
 * Também deixa pausar o próprio perfil antes de voltar ao Explorar.
 */
export default function MatchEndedScreen({ ended, onContinue }) {
  const { profile, updateProfile } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const name = ended?.partner?.display_name || 'Seu match';
  const photo = ended?.partner?.photo;
  const expired = ended?.status === 'expired';
  const showFarewell = !expired && ended?.farewell;

  const continueTo = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onContinue?.();
    } finally {
      setBusy(false);
    }
  };

  const pauseAndContinue = async () => {
    if (busy) return;
    setBusy(true);
    // Mesma chamada do ajuste "Pausar meu perfil" em Privacidade
    const result = await updateProfile({ is_paused: true });
    if (result.success) toast.success('Perfil pausado. Volte quando quiser, em Perfil ou no Explorar.');
    else toast.error('Não foi possível pausar agora. Dá para pausar depois em Perfil.');
    try {
      await onContinue?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Portal><div className="chat-ended-in fixed inset-0 z-[70] bg-canvas flex items-center justify-center px-8 overflow-y-auto">
      <div className="w-full max-w-[520px] flex flex-col items-center text-center py-10">
        <div className="w-24 h-24 rounded-full overflow-hidden bg-surface-2 mb-6">
          {photo ? (
            <img src={photo} alt={name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <User className="w-10 h-10 text-gray-500" />
            </div>
          )}
        </div>

        <h2 className="text-3xl font-heading font-semibold text-gray-100 mb-3">
          {expired ? 'O prazo acabou' : 'O match foi encerrado'}
        </h2>
        <p className="text-gray-400 max-w-sm mb-6 leading-relaxed">
          {expired
            ? `Ninguém mandou a primeira mensagem em 48 horas, então o match com ${name} expirou.`
            : `${name} decidiu seguir em frente.`}{' '}
          Vocês dois estão livres para conhecer outras pessoas.
        </p>

        {showFarewell && (
          <blockquote className="max-w-sm w-full mb-8 px-5 py-4 rounded-2xl bg-soft text-left">
            <p className="text-xs font-semibold text-gray-400 mb-1">Mensagem de {name}</p>
            <p className="font-heading text-lg leading-snug text-gray-100 whitespace-pre-wrap break-words">{ended.farewell}</p>
          </blockquote>
        )}

        <button onClick={continueTo} disabled={busy} className="back-button-intercept btn-primary w-full max-w-xs disabled:opacity-60">
          <span>Voltar a explorar</span>
        </button>
        {!profile?.is_paused && (
          <button
            type="button"
            onClick={pauseAndContinue}
            disabled={busy}
            className="mt-3 px-4 py-2.5 text-sm font-semibold text-gray-400 hover:text-gray-100 transition-colors disabled:opacity-50"
          >
            Pausar meu perfil por uns dias
          </button>
        )}
      </div>
    </div></Portal>
  );
}
