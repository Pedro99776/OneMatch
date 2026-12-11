import { useEffect, useRef } from 'react';
import { BadgeCheck, Briefcase, Info, MapPin, User } from 'lucide-react';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';
import { CommentLikeButton, locationLabel, primaryPhoto, primaryPhotoOf } from '../profile/ProfileDetails';

const TAP_SLOP = 8; // px: abaixo disso o gesto é um toque, não um arrasto
const FLICK_SPEED = 0.6; // px/ms: um arrasto curto e rápido também conta

const tick = () => {
  if (Capacitor.isNativePlatform()) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
};

/**
 * Card do feed. Arrastar para a direita curte, para a esquerda passa; um toque
 * abre o perfil completo. O movimento é aplicado direto no elemento (sem
 * re-renderizar a cada quadro) para ficar fluido no Android.
 *
 * `onSwipe(direction)` devolve false quando a ação não pode acontecer agora:
 * o card volta para o lugar.
 */
export default function SwipeCard({ profile, nextProfile, exitDirection, onSwipe, onOpen, onCommentLike, showInfoButton = true }) {
  const cardRef = useRef(null);
  const likeStampRef = useRef(null);
  const passStampRef = useRef(null);
  const dragRef = useRef(null);

  const photo = primaryPhoto(profile);
  const location = locationLabel(profile);
  const nextPhoto = nextProfile ? primaryPhoto(nextProfile) : null;

  const setStamps = (like, pass) => {
    if (likeStampRef.current) likeStampRef.current.style.opacity = String(like);
    if (passStampRef.current) passStampRef.current.style.opacity = String(pass);
  };

  const threshold = () => Math.min(120, (cardRef.current?.offsetWidth || 360) * 0.3);

  const settle = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.transition = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)';
    el.style.transform = '';
    setStamps(0, 0);
  };

  // Botões (ou setas do teclado) também mostram o carimbo ao sair
  useEffect(() => {
    if (exitDirection === 'right') setStamps(1, 0);
    else if (exitDirection === 'left') setStamps(0, 1);
  }, [exitDirection]);

  const onPointerDown = (e) => {
    if (exitDirection || dragRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('button')) return; // botões dentro do card não arrastam
    dragRef.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, dy: 0, moved: false, side: 0 };
    cardRef.current.setPointerCapture?.(e.pointerId);
    cardRef.current.style.transition = 'none';
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    d.dx = e.clientX - d.x0;
    d.dy = e.clientY - d.y0;
    if (!d.moved && Math.hypot(d.dx, d.dy) < TAP_SLOP) return;
    d.moved = true;
    cardRef.current.style.transform = `translate3d(${d.dx}px, ${d.dy * 0.2}px, 0) rotate(${d.dx / 18}deg)`;
    const t = threshold();
    setStamps(Math.max(0, Math.min(1, d.dx / t)), Math.max(0, Math.min(1, -d.dx / t)));
    const side = Math.abs(d.dx) >= t ? Math.sign(d.dx) : 0;
    if (side !== d.side) {
      d.side = side;
      if (side) tick();
    }
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    dragRef.current = null;
    if (!d.moved) {
      settle();
      onOpen?.();
      return;
    }
    const speed = Math.abs(d.dx) / Math.max(performance.now() - d.t0, 1);
    const commit = Math.abs(d.dx) >= threshold() || (speed > FLICK_SPEED && Math.abs(d.dx) > 50);
    if (commit && onSwipe(d.dx > 0 ? 'right' : 'left') !== false) return;
    settle();
  };

  const onPointerCancel = (e) => {
    if (dragRef.current?.id !== e.pointerId) return;
    dragRef.current = null;
    settle();
  };

  const exitClass = exitDirection === 'right'
    ? 'animate-card-swipe-right'
    : exitDirection === 'left' ? 'animate-card-swipe-left' : '';

  return (
    <div className="theme-dark relative w-full h-full">
      {/* Próximo perfil, atrás: o arrasto revela quem vem depois */}
      {nextProfile && (
        <div className="absolute inset-0 rounded-3xl overflow-hidden bg-surface scale-[0.94] translate-y-3 opacity-70" aria-hidden="true">
          {nextPhoto && <img src={nextPhoto} alt="" className="w-full h-full object-cover" draggable={false} />}
          <div className="absolute inset-0 bg-black/30" />
        </div>
      )}

      <div key={profile.user_id} className="absolute inset-0 animate-card-enter">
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
          className={`relative w-full h-full rounded-3xl overflow-hidden bg-surface shadow-soft border border-white/5 select-none cursor-grab active:cursor-grabbing will-change-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${exitClass}`}
          style={{ touchAction: 'none' }}
        >
          {photo ? (
            <img src={photo} alt={profile.display_name} className="absolute inset-0 w-full h-full object-cover pointer-events-none" draggable={false} />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center"><User className="w-32 h-32 text-gray-600/30" /></div>
          )}

          <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/90 via-black/50 to-transparent pointer-events-none" />

          {/* Carimbos do arrasto */}
          <div ref={likeStampRef} style={{ opacity: 0 }} className="absolute top-8 left-6 px-5 py-1.5 rounded-xl border-4 border-green-400 text-green-400 font-black text-3xl rotate-[-14deg] tracking-wider pointer-events-none bg-black/20">
            CURTI
          </div>
          <div ref={passStampRef} style={{ opacity: 0 }} className="absolute top-8 right-6 px-5 py-1.5 rounded-xl border-4 border-red-400 text-red-400 font-black text-3xl rotate-[14deg] tracking-wider pointer-events-none bg-black/20">
            PASSO
          </div>

          {onCommentLike && photo && (
            <CommentLikeButton
              label="Curtir esta foto"
              onClick={() => {
                const p = primaryPhotoOf(profile);
                onCommentLike({ kind: 'photo', id: p.id, image: p.image });
              }}
              top
            />
          )}

          <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 pointer-events-none">
            <div className="flex justify-between items-end gap-3">
              <div className="min-w-0">
                <h2 className="text-3xl font-bold text-white mb-1.5 drop-shadow-md font-heading flex items-center gap-2">
                  <span className="truncate">{profile.display_name}{profile.age ? `, ${profile.age}` : ''}</span>
                  {profile.is_verified && <BadgeCheck className="w-6 h-6 text-sky-400 flex-shrink-0" aria-label="Perfil verificado" />}
                </h2>
                <div className="flex flex-col gap-1 text-sm font-medium text-white/90 drop-shadow-md">
                  {location && (
                    <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4 text-purple-300 flex-shrink-0" />{location}</span>
                  )}
                  {profile.job_title && (
                    <span className="flex items-center gap-1.5 min-w-0"><Briefcase className="w-4 h-4 text-purple-300 flex-shrink-0" /><span className="truncate">{profile.job_title}</span></span>
                  )}
                </div>
              </div>
              {showInfoButton && onOpen && (
                <button
                  type="button"
                  onClick={onOpen}
                  className="w-10 h-10 flex-shrink-0 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white hover:bg-white/30 transition-colors pointer-events-auto border border-white/20"
                  aria-label="Ver perfil completo"
                >
                  <Info className="w-5 h-5" />
                </button>
              )}
            </div>
            {profile.bio && (
              <p className="text-white/80 text-sm leading-relaxed mt-3 line-clamp-2 drop-shadow-md">{profile.bio}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
