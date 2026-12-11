import { Heart, Sparkles, X } from 'lucide-react';

/** Passar, super like e curtir: a mesma barra no feed e no perfil completo. */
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
        className="w-16 h-16 rounded-full bg-surface border border-fg/10 shadow-soft flex items-center justify-center text-red-500 hover:bg-red-500/10 hover:border-red-500/50 transition-all hover:scale-105 active:scale-95 disabled:opacity-40"
      >
        <X className="w-7 h-7" strokeWidth={2.5} />
      </button>
      <button
        type="button"
        id="discovery-super-like"
        onClick={() => onLike(true)}
        disabled={likesDisabled}
        aria-label="Super like"
        title="Super like"
        className="w-12 h-12 rounded-full bg-surface border border-fg/10 shadow-soft flex items-center justify-center text-purple-500 hover:bg-purple-500/10 hover:border-purple-500/50 transition-all hover:scale-105 active:scale-95 disabled:opacity-40"
      >
        <Sparkles className="w-5 h-5" />
      </button>
      <button
        type="button"
        id="discovery-like"
        onClick={() => onLike(false)}
        disabled={likesDisabled}
        aria-label="Curtir"
        title="Curtir (→)"
        className="w-16 h-16 rounded-full gradient-bg shadow-soft flex items-center justify-center text-white transition-all hover:scale-105 active:scale-95 disabled:opacity-40"
      >
        <Heart className="w-7 h-7 fill-white" />
      </button>
    </div>
  );
}
