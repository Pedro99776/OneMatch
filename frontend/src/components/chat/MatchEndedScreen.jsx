import { HeartCrack, Clock, User } from 'lucide-react';
import Portal from '../Portal';

/**
 * Explica a quem NÃO encerrou o que aconteceu com o match.
 * Nunca revela bloqueio: nesse caso aparece só "o match foi encerrado".
 */
export default function MatchEndedScreen({ ended, onContinue }) {
  const name = ended?.partner?.display_name || 'Seu match';
  const photo = ended?.partner?.photo;
  const expired = ended?.status === 'expired';
  const showFarewell = !expired && ended?.farewell;

  return (
    <Portal><div className="fixed inset-0 z-[70] bg-[#0a0a0f] flex flex-col items-center justify-center px-8 text-center animate-fade-in">
      <div className="relative mb-6">
        <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-[rgba(139,92,246,0.3)] opacity-80">
          {photo ? (
            <img src={photo} alt={name} className="w-full h-full object-cover grayscale" />
          ) : (
            <div className="w-full h-full gradient-bg flex items-center justify-center">
              <User className="w-10 h-10 text-white" />
            </div>
          )}
        </div>
        <div className="absolute -bottom-2 -right-2 w-10 h-10 rounded-full bg-[#1a1a2e] border border-[rgba(139,92,246,0.3)] flex items-center justify-center">
          {expired ? <Clock className="w-5 h-5 text-purple-400" /> : <HeartCrack className="w-5 h-5 text-pink-400" />}
        </div>
      </div>

      <h2 className="text-2xl font-bold font-heading mb-3">
        {expired ? 'O prazo acabou' : 'O match foi encerrado'}
      </h2>
      <p className="text-gray-400 max-w-sm mb-6 leading-relaxed">
        {expired
          ? `Ninguém mandou a primeira mensagem em 48 horas, então o match com ${name} expirou.`
          : `${name} decidiu seguir em frente.`}{' '}
        Vocês dois estão livres para conhecer outras pessoas.
      </p>

      {showFarewell && (
        <blockquote className="max-w-sm w-full mb-8 px-5 py-4 rounded-2xl bg-white/5 border border-[rgba(139,92,246,0.2)] text-left">
          <p className="text-[11px] uppercase tracking-wide text-gray-500 mb-1">Mensagem de {name}</p>
          <p className="text-sm text-gray-200 whitespace-pre-wrap break-words">“{ended.farewell}”</p>
        </blockquote>
      )}

      <button onClick={onContinue} className="back-button-intercept btn-primary !px-10 !py-4">
        <span>Voltar a explorar</span>
      </button>
    </div></Portal>
  );
}
