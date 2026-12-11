import { useEffect, useRef } from 'react';
import { Heart } from 'lucide-react';
import PortraitIllustration from './PortraitIllustration';

const MAX_TILT = 4;
const clamp = (v) => Math.max(-MAX_TILT, Math.min(MAX_TILT, v));

/**
 * Cartão de perfil de exemplo, igual ao do Explorar.
 * Com mouse, inclina de leve seguindo o ponteiro; em toque ou com
 * movimento reduzido fica parado.
 */
export default function ProfilePreviewCard({ className = '' }) {
  const wrapRef = useRef(null);
  const cardRef = useRef(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const card = cardRef.current;
    if (!wrap || !card) return undefined;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    if (!mq.matches) return undefined;

    let frame = 0;
    let rx = 0;
    let ry = 0;
    const apply = () => {
      frame = 0;
      card.style.transform = `perspective(1000px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    };
    const onMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = wrap.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      ry = clamp(px * MAX_TILT * 2);
      rx = clamp(-py * MAX_TILT * 2);
      card.classList.add('is-tilting');
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      card.classList.remove('is-tilting');
      card.style.transform = '';
    };

    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerleave', onLeave);
    return () => {
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={wrapRef} className={`p-4 -m-4 ${className}`} aria-hidden="true">
      <article
        ref={cardRef}
        className="lp-tilt rounded-card overflow-hidden bg-surface border border-line/10 shadow-soft"
      >
        <div className="relative aspect-[4/5]">
          <PortraitIllustration className="absolute inset-0 w-full h-full" />
          {/* Véu escuro só para o nome ficar legível sobre a foto */}
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5">
            <p className="font-heading text-3xl text-white leading-tight">
              Marina <span className="font-normal text-white/85 tabular-nums">27</span>
            </p>
            <p className="mt-1 text-sm text-white/85 tabular-nums">3 km · Arquiteta</p>
          </div>
        </div>

        <div className="p-4">
          <div className="relative rounded-2xl bg-soft p-4 pr-14">
            <p className="text-sm font-semibold text-gray-400">Meu domingo ideal é...</p>
            <p className="mt-1.5 font-heading italic text-lg leading-snug text-gray-100">
              Feira cedo, almoço demorado e um filme que eu já vi três vezes.
            </p>
            <span className="absolute right-3 bottom-3 w-9 h-9 rounded-full bg-surface border border-line/10 flex items-center justify-center text-act-400">
              <Heart className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </span>
          </div>
        </div>
      </article>
    </div>
  );
}
