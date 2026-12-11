import { Heart, Star, X } from 'lucide-react';

/**
 * Passar, destaque e curtir: a mesma barra no feed e no perfil completo.
 * Curtir é o único botão cheio.
 */
export default function FeedActions({ onPass, onLike, likesDisabled = false, passDisabled = false, className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-5 ${className}`}>
      <button
        type="button"
        id="discovery-pass"
        onClick={onPass}
        disabled={passDisabled}
        aria-label="Passar"
        title="Passar (←)"
        className="w-16 h-16 rounded-full bg-surface border-2 border-line/20 flex items-center justify-center text-gray-300 hover:text-gray-100 hover:border-line/40 transition-[transform,color,border-color] active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40"
      >
        <X className="w-7 h-7" strokeWidth={2.25} />
      </button>
      <button
        type="button"
        id="discovery-super-like"
        onClick={() => onLike(true)}
        disabled={likesDisabled}
        aria-label="Destaque"
        title="Destaque"
        className="w-12 h-12 rounded-full bg-surface border-2 border-line/20 flex items-center justify-center text-act-400 hover:border-act-500/50 transition-[transform,border-color] active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40"
      >
        <Star className="w-5 h-5" strokeWidth={2.25} />
      </button>
      <button
        type="button"
        id="discovery-like"
        onClick={() => onLike(false)}
        disabled={likesDisabled}
        aria-label="Curtir"
        title="Curtir (→)"
        className="w-16 h-16 rounded-full bg-act-500 hover:bg-act-600 flex items-center justify-center text-white transition-[transform,background-color] active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <Heart className="w-7 h-7 fill-white" strokeWidth={0} />
      </button>
    </div>
  );
}
