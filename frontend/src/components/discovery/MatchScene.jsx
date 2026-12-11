import { useEffect, useRef } from 'react';
import { User } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import Portal from '../Portal';
import { haptic } from '../../services/haptics';
import { primaryPhoto } from '../profile/ProfileDetails';
import '../../styles/discovery.css';

// Mesma cor de --moment no index.css
const MOMENT = '#5a1530';
const BLUSH = '#f7c6cf';
// Coração fechado do logo, em volta das duas fotos
const HEARTC = 'M50 86C22 66 8 50 10 33C12 18 26 10 38 12C46 13 50 20 50 27C50 20 54 13 62 12C74 10 88 18 90 33C92 50 78 66 50 86';
// As fotos se encostam aos 0,5 s
const TOUCH_MS = 500;

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Cor de --canvas do tema aplicado agora, em hex. */
function canvasColor() {
  const parts = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '#141014';
  return `#${parts.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

/** Barra de status (Android) e theme-color do navegador. */
function paintSystemBars(color, darkBackground) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  if (!Capacitor.isNativePlatform()) return;
  // Style.Dark = ícones claros (para fundo escuro)
  StatusBar.setStyle({ style: darkBackground ? Style.Dark : Style.Light }).catch(() => {});
  if (Capacitor.getPlatform() === 'android') StatusBar.setBackgroundColor({ color }).catch(() => {});
}

function Face({ src, name, className, style }) {
  return (
    <div
      className={`absolute top-[26%] w-[32%] aspect-square rounded-full overflow-hidden bg-white/10 ring-4 ring-moment ${className}`}
      style={style}
    >
      {src ? (
        <img src={src} alt={name} className="w-full h-full object-cover" draggable={false} />
      ) : (
        <div className="w-full h-full flex items-center justify-center"><User className="w-1/2 h-1/2 text-white/60" /></div>
      )}
    </div>
  );
}

/**
 * Deu match: tela cheia em vinho. As duas fotos chegam dos lados e se
 * encostam, o coração se desenha em volta e os textos sobem em sequência.
 *
 * - me / them: perfis (o meu e o da outra pessoa)
 * - comment: o comentário que eu mandei com o like, se houver
 */
export default function MatchScene({ me, them, comment = null, onChat, onLater }) {
  const name = them?.display_name || 'seu match';
  const onLaterRef = useRef(onLater);
  onLaterRef.current = onLater;

  // Barra de status em vinho enquanto a cena está aberta
  useEffect(() => {
    paintSystemBars(MOMENT, true);
    return () => {
      const theme = document.documentElement.getAttribute('data-theme');
      paintSystemBars(canvasColor(), theme !== 'light');
    };
  }, []);

  // Vibração quando as fotos se encostam
  useEffect(() => {
    if (prefersReducedMotion()) {
      haptic.success();
      return undefined;
    }
    const t = setTimeout(() => haptic.success(), TOUCH_MS);
    return () => clearTimeout(t);
  }, []);

  // Esc = continuar depois
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onLaterRef.current?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rise = (delay) => ({ animationDelay: `${delay}s` });
  const commentText = comment?.text?.trim();

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[110] bg-moment text-white overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="match-scene-title"
      >
        <div
          className="min-h-full w-full max-w-[480px] mx-auto flex flex-col items-center justify-center px-6 text-center"
          style={{ paddingTop: 'calc(var(--sat) + 24px)', paddingBottom: 'calc(var(--sab) + 24px)' }}
        >
          <div className="relative w-full max-w-[300px] aspect-square" aria-hidden="true">
            <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full overflow-visible">
              <path
                d={HEARTC}
                fill="none"
                stroke={BLUSH}
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength="1"
                className="match-heart"
              />
            </svg>
            <Face src={primaryPhoto(me)} name="" className="match-photo-left" style={{ left: '19.3%' }} />
            <Face src={primaryPhoto(them)} name="" className="match-photo-right" style={{ left: '48.7%' }} />
          </div>

          <p className="animate-rise font-semibold mt-2" style={{ ...rise(0.55), color: BLUSH }}>Deu match</p>
          <h1 id="match-scene-title" className="animate-rise font-heading text-4xl sm:text-5xl leading-tight mt-2 break-words max-w-full" style={rise(0.7)}>
            Você e {name}.
          </h1>
          <p className="animate-rise text-white/70 text-[15px] mt-3 max-w-xs" style={rise(0.85)}>
            Vocês têm 48 horas para a primeira mensagem.
          </p>

          {commentText && (
            <figure className="animate-rise w-full mt-6 rounded-2xl bg-white/10 px-4 py-3.5 text-left" style={rise(0.95)}>
              <figcaption className="text-xs font-semibold text-white/60 mb-1.5">Seu comentário abre a conversa</figcaption>
              {comment.answer && (
                <p className="font-heading italic text-sm leading-snug line-clamp-2 mb-1.5" style={{ color: BLUSH }}>“{comment.answer}”</p>
              )}
              <blockquote className="font-heading text-lg leading-snug text-white whitespace-pre-wrap break-words line-clamp-4">{commentText}</blockquote>
            </figure>
          )}

          <div className="animate-rise w-full mt-8 flex flex-col gap-1" style={rise(1.05)}>
            <button
              type="button"
              onClick={onChat}
              className="w-full min-h-[52px] px-6 rounded-full bg-white text-moment font-semibold text-base hover:bg-white/90 active:scale-[0.98] transition-[transform,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-moment"
            >
              <span className="block truncate">Escrever para {name}</span>
            </button>
            <button
              type="button"
              onClick={onLater}
              className="back-button-intercept min-h-[48px] rounded-full font-semibold text-white/75 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Continuar depois
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
