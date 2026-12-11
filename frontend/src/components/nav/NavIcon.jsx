import { useEffect, useState } from 'react';
import { haptic } from '../../services/haptics';

// Depois disso, a barra que montar já mostra o Explorar aberto, sem animação
const UNLOCK_WINDOW_MS = 1500;
const SHACKLE_MS = 300;
const SWAP_MS = 200;

// As duas navegações (barra e lateral) recebem o mesmo item: vibra uma vez só
let lastUnlockHaptic = 0;

const prefersReducedMotion = () => typeof window !== 'undefined'
  && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Cadeado desenhado à mão: a alça é um traço separado para poder abrir.
 * `open` levanta a alça e gira ~30° em torno da perna direita.
 */
export function LockIcon({ open = false, className = 'w-6 h-6', strokeWidth = 2 }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" overflow="visible" className={className} aria-hidden="true">
      <path d="M7 11V7a5 5 0 0 1 10 0v4" className={`nav-lock-shackle ${open ? 'nav-lock-shackle-open' : ''}`} />
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
    </svg>
  );
}

/** Anel fino com o quanto do perfil está preenchido. */
function ProgressRing({ value }) {
  return (
    <svg viewBox="0 0 32 32" className="absolute -inset-1 w-8 h-8 -rotate-90 pointer-events-none" aria-hidden="true">
      <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-line/15" />
      <circle
        cx="16"
        cy="16"
        r="14.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray={`${value} 100`}
        className="text-act-500 transition-[stroke-dasharray] duration-500"
      />
    </svg>
  );
}

/** Fase do cadeado abrindo: 'open' (alça sobe), 'swap' (troca pelo ícone), null (normal). */
function useUnlockPhase(item) {
  const at = item.unlockedAt || 0;
  // Calculado na renderização: o ícone normal não chega a piscar antes do cadeado
  const recent = !item.locked && at > 0 && Date.now() - at < UNLOCK_WINDOW_MS && !prefersReducedMotion();
  const [swapAt, setSwapAt] = useState(0);
  const [doneAt, setDoneAt] = useState(0);

  useEffect(() => {
    if (!recent) return undefined;
    if (lastUnlockHaptic !== at) {
      lastUnlockHaptic = at;
      haptic.light();
    }
    const swap = setTimeout(() => setSwapAt(at), SHACKLE_MS);
    const done = setTimeout(() => setDoneAt(at), SHACKLE_MS + SWAP_MS);
    return () => { clearTimeout(swap); clearTimeout(done); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.locked, at]);

  if (!recent || doneAt === at) return null;
  return swapAt === at ? 'swap' : 'open';
}

/**
 * Ícone do item de navegação.
 * - Bloqueado: cadeado no lugar do ícone (lockStyle 'icon') ou pequeno no canto ('badge').
 * - Chat no match: foto da pessoa, com anel quando há mensagem nova.
 * - Perfil: anel com o quanto do perfil está preenchido (some quando completo).
 * `ring` é a cor do fundo da barra, para o anel da foto ter um respiro.
 */
export default function NavIcon({ item, active, ring = 'surface' }) {
  const Icon = item.icon;
  const phase = useUnlockPhase(item);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const iconClass = `w-6 h-6 ${active ? 'text-act-400' : ''}`;

  useEffect(() => { setAvatarFailed(false); }, [item.avatar]);

  // Cadeado no lugar do ícone (e a animação de abrir)
  if (item.lockStyle === 'icon' && (item.locked || phase)) {
    return (
      <span className="relative inline-flex w-6 h-6 flex-shrink-0">
        <span className={`absolute inset-0 transition-opacity ${phase === 'swap' ? 'opacity-0' : 'opacity-100'}`} style={{ transitionDuration: `${SWAP_MS}ms` }}>
          <LockIcon open={!!phase} />
        </span>
        {phase && (
          <span className={`absolute inset-0 transition-opacity ${phase === 'swap' ? 'opacity-100' : 'opacity-0'}`} style={{ transitionDuration: `${SWAP_MS}ms` }}>
            <Icon className={iconClass} />
          </span>
        )}
      </span>
    );
  }

  // Foto do match no Chat
  if (!item.locked && item.avatar && !avatarFailed) {
    const offset = ring === 'canvas' ? 'ring-offset-canvas' : 'ring-offset-surface';
    return (
      <span className="relative inline-flex w-6 h-6 flex-shrink-0">
        <img
          src={item.avatar}
          alt=""
          onError={() => setAvatarFailed(true)}
          className={`w-6 h-6 rounded-full object-cover bg-surface-2 ${
            item.badge
              ? `ring-2 ring-act-500 ring-offset-2 ${offset}`
              : active ? 'ring-1 ring-act-400/70' : 'ring-1 ring-line/20'
          }`}
        />
        {item.badge && <span className="sr-only">Mensagem nova</span>}
      </span>
    );
  }

  return (
    <span className="relative inline-flex flex-shrink-0">
      <Icon className={iconClass} />
      {item.progress != null && item.progress < 100 && <ProgressRing value={item.progress} />}
      {item.locked && (
        <span className="absolute -bottom-1 -right-1.5 w-4 h-4 rounded-full bg-surface-2 border border-line/20 flex items-center justify-center text-gray-400">
          <LockIcon className="w-2.5 h-2.5" strokeWidth={2.5} />
        </span>
      )}
      {!item.locked && item.badge && (
        <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-act-500 border-2 border-surface" aria-label="Mensagem nova" />
      )}
    </span>
  );
}
