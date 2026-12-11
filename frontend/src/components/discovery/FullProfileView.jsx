import { ArrowLeft, Flag, UserX } from 'lucide-react';
import Portal from '../Portal';
import ProfileDetails from '../profile/ProfileDetails';
import FeedActions from './FeedActions';

export { primaryPhoto, locationLabel } from '../profile/ProfileDetails';

/**
 * Perfil completo de alguém do feed (celular): fotos e respostas intercaladas,
 * cada uma com o botão de curtir com comentário (dois toques numa resposta
 * também curtem). No fim, bloquear e denunciar.
 */
export default function FullProfileView({ profile, onClose, onPass, onLike, onCommentLike, onBlock, onReport, likesDisabled }) {
  const commentLike = likesDisabled ? null : onCommentLike;
  return (
    <Portal><div className="fixed inset-0 z-[90] bg-canvas overflow-y-auto hide-scrollbar animate-fade-swap">
      <div className="w-full max-w-md mx-auto relative" style={{ paddingBottom: 'calc(var(--sab) + 120px)' }}>
        <button
          onClick={onClose}
          className="back-button-intercept fixed z-[110] w-11 h-11 rounded-full bg-black/50 flex items-center justify-center text-white hover:bg-black/70 transition-colors border border-white/20"
          style={{ top: 'calc(var(--sat) + 12px)', left: '16px' }}
          aria-label="Voltar"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>

        <ProfileDetails profile={profile} onCommentLike={commentLike} onLikePrompt={commentLike} />

        <SafetyActions onBlock={onBlock} onReport={onReport} className="px-5 sm:px-6 mt-10" />
      </div>

      <div
        className="fixed bottom-0 inset-x-0 px-4 pt-3 bg-canvas border-t border-line/10 z-[100]"
        style={{ paddingBottom: 'calc(var(--sab) + 12px)' }}
      >
        <FeedActions onPass={onPass} onLike={onLike} likesDisabled={likesDisabled} />
      </div>
    </div></Portal>
  );
}

export function SafetyActions({ onBlock, onReport, className = '' }) {
  const btn = 'flex items-center justify-center gap-2 py-3 rounded-full border border-line/20 text-sm font-medium text-gray-400 hover:text-red-400 hover:border-red-400/50 transition-colors';
  return (
    <div className={`grid grid-cols-2 gap-3 ${className}`}>
      <button type="button" onClick={onBlock} className={btn}><UserX className="w-4 h-4" /> Bloquear</button>
      <button type="button" onClick={onReport} className={btn}><Flag className="w-4 h-4" /> Denunciar</button>
    </div>
  );
}
