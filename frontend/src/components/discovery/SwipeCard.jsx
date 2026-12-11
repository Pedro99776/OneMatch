import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Heart, Info, User, X } from 'lucide-react';
import { haptic } from '../../services/haptics';
import { CommentLikeButton, locationLabel, orderedPhotos } from '../profile/ProfileDetails';

const TAP_SLOP = 6; // px: abaixo disso o gesto é um toque, não um arrasto
const FLICK_SPEED = 0.5; // px/ms: um arrasto curto e rápido também conta
const VELOCITY_WINDOW = 100; // ms: a velocidade vem dos últimos movimentos
const EXIT_SPEED = 1.4; // px/ms: saída pelos botões ou setas
const EXIT_MIN_MS = 160;
const EXIT_MAX_MS = 380;
const SETTLE_MS = 300;
const NEXT_SCALE = 0.93;
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
// Saída: começa na velocidade do dedo e desacelera um pouco
const EXIT_EASE = 'cubic-bezier(0.3, 0.6, 0.5, 1)';

const LIKE_TINT = 'inset 0 0 0 3px rgb(var(--act-500)), inset 0 0 56px rgb(var(--act-500) / 0.45)';
const PASS_TINT = 'inset 0 0 0 3px rgb(var(--gray-300) / 0.8), inset 0 0 56px rgb(0 0 0 / 0.5)';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Foto, barras da galeria e nome. Usada no card da frente e no de trás. */
function CardFace({ profile, photos, index, onlyActive = false, action = null }) {
  const location = locationLabel(profile);
  const meta = [location, profile.job_title].filter(Boolean).join(' · ');

  return (
    <>
      {photos.length ? (
        photos.map((p, i) => ((onlyActive && i !== index) ? null : (
          <img
            key={p.id ?? p.image}
            src={p.image}
            alt={i === index ? profile.display_name : ''}
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-200 ease-out ${i === index ? 'opacity-100' : 'opacity-0'}`}
            draggable={false}
            decoding="async"
          />
        )))
      ) : (
        <div className="absolute inset-0 flex items-center justify-center"><User className="w-32 h-32 text-gray-600/30" /></div>
      )}

      {photos.length > 1 && (
        <div className="absolute top-2.5 inset-x-3 flex gap-1 pointer-events-none" aria-hidden="true">
          {photos.map((p, i) => (
            <span
              key={p.id ?? p.image}
              className={`h-[3px] flex-1 rounded-full transition-colors duration-200 ${i === index ? 'bg-white' : 'bg-white/35'}`}
            />
          ))}
        </div>
      )}

      {/* Sombra escura só embaixo da foto, para o nome ser legível */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />

      <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 flex items-end gap-3 pointer-events-none">
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-[32px] leading-tight text-white flex items-center gap-2">
            <span className="truncate">
              <span className="font-semibold">{profile.display_name}</span>
              {profile.age ? <span className="font-normal">, {profile.age}</span> : null}
            </span>
            {profile.is_verified && <BadgeCheck className="w-6 h-6 text-sky-400 flex-shrink-0" aria-label="Perfil verificado" />}
          </h2>
          {meta && <p className="mt-1 text-sm font-medium text-white/85 tabular-nums truncate">{meta}</p>}
        </div>
        {action}
      </div>
    </>
  );
}

/**
 * Card do feed. Arrastar para a direita curte, para a esquerda passa. Tocar no
 * terço esquerdo ou direito da foto troca de foto; no resto, abre o perfil.
 * O movimento é aplicado direto no elemento (sem re-renderizar a cada quadro)
 * para ficar fluido no Android.
 *
 * - `onSwipe(direction)` devolve false quando a ação não pode acontecer agora:
 *   o card volta para o lugar.
 * - `exitDirection` (botões e teclado) faz o card sair sozinho.
 * - `onExited()` avisa quando o card terminou de sair.
 * - `onPhotoChange(photo)` informa a foto que está na tela.
 */
export default function SwipeCard({
  profile, nextProfile, exitDirection, onSwipe, onExited, onOpen, onCommentLike, onPhotoChange, showInfoButton = true,
}) {
  const cardRef = useRef(null);
  const likeTintRef = useRef(null);
  const passTintRef = useRef(null);
  const likeIconRef = useRef(null);
  const passIconRef = useRef(null);
  const nextRef = useRef(null);
  const nextDimRef = useRef(null);
  const dragRef = useRef(null);
  const posRef = useRef({ x: 0, y: 0 });
  const flyingRef = useRef(false);
  const exitTimer = useRef(null);
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;

  const [photoIndex, setPhotoIndex] = useState(0);
  const photos = orderedPhotos(profile);
  const currentPhoto = photos[photoIndex] || null;

  useEffect(() => {
    onPhotoChange?.(currentPhoto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPhoto?.id, currentPhoto?.image]);

  useEffect(() => () => clearTimeout(exitTimer.current), []);

  const threshold = () => Math.min(120, (cardRef.current?.offsetWidth || 360) * 0.3);

  const feedbackEls = () => [likeTintRef, passTintRef, likeIconRef, passIconRef].map((r) => r.current).filter(Boolean);

  const setTransitions = (value) => {
    feedbackEls().forEach((el) => { el.style.transition = value; });
    if (nextRef.current) nextRef.current.style.transition = value;
    if (nextDimRef.current) nextDimRef.current.style.transition = value;
  };

  /** p de -1 (passar) a 1 (curtir): borda colorida, ícone crescendo e o próximo card chegando. */
  const setFeedback = (p) => {
    const like = clamp(p, 0, 1);
    const pass = clamp(-p, 0, 1);
    if (likeTintRef.current) likeTintRef.current.style.opacity = String(like);
    if (passTintRef.current) passTintRef.current.style.opacity = String(pass);
    if (likeIconRef.current) {
      likeIconRef.current.style.opacity = String(like);
      likeIconRef.current.style.transform = `scale(${0.6 + 0.4 * like})`;
    }
    if (passIconRef.current) {
      passIconRef.current.style.opacity = String(pass);
      passIconRef.current.style.transform = `scale(${0.6 + 0.4 * pass})`;
    }
    const reveal = Math.max(like, pass);
    if (nextRef.current) nextRef.current.style.transform = `scale(${NEXT_SCALE + 0.035 * reveal})`;
    if (nextDimRef.current) nextDimRef.current.style.opacity = String(1 - 0.5 * reveal);
  };

  /** Passou do ponto de decisão: o ícone dá um pulinho. */
  const snap = (ref) => {
    const inner = ref.current?.firstElementChild;
    if (!inner?.animate || prefersReducedMotion()) return;
    inner.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
      { duration: 220, easing: EASE },
    );
  };

  const settle = () => {
    const el = cardRef.current;
    if (!el) return;
    const t = `${SETTLE_MS}ms ${EASE}`;
    el.style.transition = `transform ${t}`;
    el.style.transform = '';
    posRef.current = { x: 0, y: 0 };
    setTransitions(`opacity ${t}, transform ${t}`);
    setFeedback(0);
  };

  /**
   * Sai na velocidade do gesto (ou numa velocidade padrão, pelos botões).
   * 'right' curte, 'left' passa, 'up' é o destaque (sobe reto, sem girar).
   */
  const flyOut = (direction, vx = 0, vy = 0) => {
    const el = cardRef.current;
    if (!el || flyingRef.current) return;
    flyingRef.current = true;
    dragRef.current = null;

    const up = direction === 'up';
    const sign = direction === 'left' ? -1 : 1;
    const rect = el.getBoundingClientRect();
    let distance;
    if (up) distance = rect.bottom + 40;
    else distance = sign > 0 ? window.innerWidth - rect.left + 40 : rect.right + 40;
    const speed = Math.max(Math.abs(up ? vy : vx), EXIT_SPEED);
    const ms = prefersReducedMotion() ? 0 : Math.round(clamp(distance / speed, EXIT_MIN_MS, EXIT_MAX_MS));
    const x = up ? posRef.current.x : posRef.current.x + sign * distance;
    const y = up ? posRef.current.y - distance : posRef.current.y + vy * ms * 0.25;
    const rotate = up ? 0 : x / 18;

    el.style.transition = `transform ${ms}ms ${EXIT_EASE}`;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rotate}deg)`;

    setTransitions(`opacity 120ms ease-out, transform 120ms ease-out`);
    setFeedback(sign);
    // O próximo card termina de chegar junto com a saída
    if (nextRef.current) {
      nextRef.current.style.transition = `transform ${ms}ms ${EASE}`;
      nextRef.current.style.transform = 'scale(1)';
    }
    if (nextDimRef.current) {
      nextDimRef.current.style.transition = `opacity ${ms}ms ${EASE}`;
      nextDimRef.current.style.opacity = '0';
    }

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.removeEventListener('transitionend', onEnd);
      onExitedRef.current?.();
    };
    const onEnd = (e) => {
      if (e.target === el && e.propertyName === 'transform') finish();
    };
    el.addEventListener('transitionend', onEnd);
    clearTimeout(exitTimer.current);
    exitTimer.current = setTimeout(finish, ms + 60);
  };

  // Botões (ou teclado) também fazem o card sair
  useEffect(() => {
    if (exitDirection && !flyingRef.current) flyOut(exitDirection);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exitDirection]);

  const onTap = (e) => {
    const el = cardRef.current;
    const rect = el.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    // Terços da foto (acima do nome) trocam de foto sem abrir o perfil
    if (photos.length > 1 && ry < 0.72 && (rx < 1 / 3 || rx > 2 / 3)) {
      setPhotoIndex((i) => (rx < 1 / 3 ? Math.max(0, i - 1) : Math.min(photos.length - 1, i + 1)));
      return;
    }
    onOpen?.();
  };

  const onPointerDown = (e) => {
    if (flyingRef.current || exitDirection || dragRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('button')) return; // botões dentro do card não arrastam
    dragRef.current = {
      id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, side: 0,
      samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }],
    };
    cardRef.current.setPointerCapture?.(e.pointerId);
    cardRef.current.style.transition = 'none';
    setTransitions('none');
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id || flyingRef.current) return;
    d.dx = e.clientX - d.x0;
    d.dy = e.clientY - d.y0;
    d.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > VELOCITY_WINDOW) d.samples.shift();
    if (!d.moved && Math.hypot(d.dx, d.dy) < TAP_SLOP) return;
    d.moved = true;

    posRef.current = { x: d.dx, y: d.dy * 0.2 };
    cardRef.current.style.transform = `translate3d(${d.dx}px, ${d.dy * 0.2}px, 0) rotate(${d.dx / 18}deg)`;
    const t = threshold();
    setFeedback(d.dx / t);

    const side = Math.abs(d.dx) >= t ? Math.sign(d.dx) : 0;
    if (side !== d.side) {
      d.side = side;
      if (side) {
        haptic.light();
        snap(side > 0 ? likeIconRef : passIconRef);
      }
    }
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    dragRef.current = null;
    if (!d.moved) {
      onTap(e);
      return;
    }
    const first = d.samples[0];
    const dt = Math.max(1, e.timeStamp - first.t);
    const vx = (e.clientX - first.x) / dt;
    const vy = (e.clientY - first.y) / dt;

    const t = threshold();
    let dir = 0;
    if (Math.abs(d.dx) >= t) dir = Math.sign(d.dx);
    else if (Math.abs(vx) > FLICK_SPEED && Math.abs(d.dx) > 40 && Math.sign(vx) === Math.sign(d.dx)) dir = Math.sign(d.dx);

    if (dir) {
      const direction = dir > 0 ? 'right' : 'left';
      if (onSwipe(direction) !== false) {
        flyOut(direction, vx, vy);
        return;
      }
    }
    settle();
  };

  const onPointerCancel = (e) => {
    if (dragRef.current?.id !== e.pointerId) return;
    dragRef.current = null;
    if (!flyingRef.current) settle();
  };

  const nextPhotos = nextProfile ? orderedPhotos(nextProfile) : [];

  return (
    <div className="theme-dark relative w-full h-full">
      {/* Próximo perfil, atrás: cresce enquanto o da frente sai */}
      {nextProfile && (
        <div
          ref={nextRef}
          className="absolute inset-0 rounded-card overflow-hidden bg-surface"
          style={{ transform: `scale(${NEXT_SCALE})` }}
          aria-hidden="true"
        >
          <CardFace profile={nextProfile} photos={nextPhotos} index={0} onlyActive />
          <div ref={nextDimRef} className="absolute inset-0 bg-black/35" />
        </div>
      )}

      <div
        ref={cardRef}
        role="button"
        tabIndex={0}
        aria-label={onOpen ? `Ver perfil completo de ${profile.display_name}` : `${profile.display_name}`}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && onOpen) { e.preventDefault(); onOpen(); } }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
        className="absolute inset-0 rounded-card overflow-hidden bg-surface shadow-soft select-none cursor-grab active:cursor-grabbing will-change-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-400"
        style={{ touchAction: 'none' }}
      >
        <CardFace
          profile={profile}
          photos={photos}
          index={photoIndex}
          action={showInfoButton && onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="w-10 h-10 flex-shrink-0 rounded-full bg-black/35 border border-white/25 flex items-center justify-center text-white hover:bg-black/50 transition-colors pointer-events-auto"
              aria-label="Ver perfil completo"
            >
              <Info className="w-5 h-5" />
            </button>
          ) : null}
        />

        {/* Borda tingida: framboesa para curtir, cinza para passar */}
        <div ref={likeTintRef} className="absolute inset-0 rounded-card pointer-events-none" style={{ opacity: 0, boxShadow: LIKE_TINT }} />
        <div ref={passTintRef} className="absolute inset-0 rounded-card pointer-events-none" style={{ opacity: 0, boxShadow: PASS_TINT }} />

        <div ref={likeIconRef} className="absolute top-8 left-6 pointer-events-none" style={{ opacity: 0, transform: 'scale(0.6)' }} aria-hidden="true">
          <span className="w-16 h-16 rounded-full bg-act-500 text-white flex items-center justify-center shadow-soft">
            <Heart className="w-8 h-8 fill-white" strokeWidth={0} />
          </span>
        </div>
        <div ref={passIconRef} className="absolute top-8 right-6 pointer-events-none" style={{ opacity: 0, transform: 'scale(0.6)' }} aria-hidden="true">
          <span className="w-16 h-16 rounded-full bg-white text-[#1e181d] flex items-center justify-center shadow-soft">
            <X className="w-8 h-8" strokeWidth={2.5} />
          </span>
        </div>

        {onCommentLike && currentPhoto && (
          <CommentLikeButton
            label="Curtir esta foto"
            onClick={() => onCommentLike({ kind: 'photo', id: currentPhoto.id, image: currentPhoto.image })}
            top
          />
        )}
      </div>
    </div>
  );
}
