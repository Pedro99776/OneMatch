import { useEffect, useRef, useState } from 'react';
import { Baby, BadgeCheck, BookOpen, Briefcase, Church, GraduationCap, Heart, Ruler, User, Vote } from 'lucide-react';
import { educationOptions, religionOptions, politicsOptions, childrenOptions } from '../../data/choices';
import '../../styles/discovery.css';

export function primaryPhotoOf(profile) {
  const photos = profile?.photos || [];
  return photos.find((p) => p.is_primary) || photos[0] || null;
}

export function primaryPhoto(profile) {
  return primaryPhotoOf(profile)?.image || null;
}

/** Fotos na ordem do card: a principal primeiro, depois as outras. */
export function orderedPhotos(profile) {
  const photos = profile?.photos || [];
  const primary = primaryPhotoOf(profile);
  return primary ? [primary, ...photos.filter((p) => p !== primary)] : [];
}

export function locationLabel(profile) {
  if (profile?.distance_km) return `a ${profile.distance_km} km`;
  return [profile?.city, profile?.state].filter(Boolean).join(', ');
}

const labelFrom = (options, value) => options?.find((o) => o.value === value)?.label;

const DOUBLE_TAP_MS = 320;
const HEART_POP_MS = 200;

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function vitalsOf(profile) {
  return [
    profile.height_cm && { icon: Ruler, text: `${profile.height_cm} cm` },
    profile.job_title && { icon: Briefcase, text: `${profile.job_title}${profile.company ? ` · ${profile.company}` : ''}` },
    profile.university && { icon: GraduationCap, text: profile.university },
    labelFrom(educationOptions, profile.education) && { icon: BookOpen, text: labelFrom(educationOptions, profile.education) },
    labelFrom(religionOptions, profile.religion) && { icon: Church, text: labelFrom(religionOptions, profile.religion) },
    labelFrom(politicsOptions, profile.politics) && { icon: Vote, text: labelFrom(politicsOptions, profile.politics) },
    labelFrom(childrenOptions, profile.children) && { icon: Baby, text: labelFrom(childrenOptions, profile.children) },
  ].filter(Boolean);
}

/** Foto principal com nome, idade e local. */
export function ProfileHero({ profile, onCommentLike, rounded = false }) {
  const primary = primaryPhotoOf(profile);
  const place = [profile.city, profile.distance_km ? `a ${profile.distance_km} km` : null].filter(Boolean).join(' · ')
    || [profile.city, profile.state].filter(Boolean).join(', ');

  return (
    <div className={`theme-dark relative w-full aspect-[4/5] bg-surface-2 overflow-hidden ${rounded ? 'rounded-card' : ''}`}>
      {primary ? (
        <img src={primary.image} alt={profile.display_name} className="w-full h-full object-cover" />
      ) : (
        <User className="w-24 h-24 text-gray-600/30 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
      )}
      {/* Sombra escura só embaixo da foto, para o nome ser legível */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex flex-col justify-end p-6">
        {primary?.caption && (
          <p className="text-white/90 text-sm mb-3 font-medium bg-black/45 inline-block px-3 py-1.5 rounded-field self-start">
            {primary.caption}
          </p>
        )}
        <h2 className="text-[32px] leading-tight font-heading text-white mb-1 flex items-center gap-2">
          <span className="truncate">
            <span className="font-semibold">{profile.display_name}</span>
            {profile.age ? <span className="font-normal">, {profile.age}</span> : null}
          </span>
          {profile.is_verified && <BadgeCheck className="w-6 h-6 text-sky-400 flex-shrink-0" aria-label="Perfil verificado" />}
        </h2>
        {place && <p className="text-sm font-medium text-white/85 tabular-nums">{place}</p>}
      </div>
      {primary && onCommentLike && (
        <CommentLikeButton label="Curtir esta foto" onClick={() => onCommentLike({ kind: 'photo', id: primary.id, image: primary.image })} top />
      )}
    </div>
  );
}

/**
 * Resposta do perfil. Com `onLikePrompt`, dois toques na resposta curtem e
 * abrem o comentário (com um coração no ponto do toque).
 */
function PromptCard({ prompt, onCommentLike, onLikePrompt }) {
  const lastTap = useRef(null);
  const timer = useRef(null);
  const [pop, setPop] = useState(null);
  const target = { kind: 'prompt', id: prompt.id, question: prompt.question, answer: prompt.answer };

  useEffect(() => () => clearTimeout(timer.current), []);

  const onPointerUp = (e) => {
    if (!onLikePrompt) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('button, a')) return;
    const prev = lastTap.current;
    const now = e.timeStamp;
    if (prev && now - prev.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30) {
      lastTap.current = null;
      const rect = e.currentTarget.getBoundingClientRect();
      setPop({ x: e.clientX - rect.left, y: e.clientY - rect.top, key: now });
      clearTimeout(timer.current);
      // O coração aparece primeiro; logo depois abre o comentário
      timer.current = setTimeout(() => {
        onLikePrompt(target);
        timer.current = setTimeout(() => setPop(null), 300);
      }, prefersReducedMotion() ? 0 : HEART_POP_MS);
      return;
    }
    lastTap.current = { t: now, x: e.clientX, y: e.clientY };
  };

  return (
    <div
      className={`relative rounded-card bg-surface border border-line/10 p-6 ${onCommentLike ? 'pr-16' : ''} ${onLikePrompt ? 'select-none' : ''}`}
      style={onLikePrompt ? { touchAction: 'manipulation' } : undefined}
      onPointerUp={onPointerUp}
      onMouseDown={(e) => { if (onLikePrompt && e.detail > 1) e.preventDefault(); }}
    >
      <h3 className="text-sm text-gray-400 mb-2">{prompt.question}</h3>
      <p className="font-heading text-[26px] leading-snug text-gray-100">{prompt.answer}</p>
      {pop && (
        <span key={pop.key} className="heart-pop" style={{ left: pop.x, top: pop.y }} aria-hidden="true">
          <Heart className="w-full h-full fill-current" strokeWidth={0} />
        </span>
      )}
      {onCommentLike && <CommentLikeButton label="Curtir esta resposta" onClick={() => onCommentLike(target)} />}
    </div>
  );
}

/**
 * Conteúdo do perfil como os outros veem: sobre, informações e respostas
 * intercaladas com as fotos. É a mesma peça no feed, na prévia do próprio
 * perfil e no perfil do match, para as três telas nunca divergirem.
 * Com `onCommentLike`, cada foto e resposta ganha o botão de curtir com comentário.
 * Com `onLikePrompt`, dois toques numa resposta curtem e abrem o comentário.
 */
export default function ProfileDetails({ profile, onCommentLike = null, onLikePrompt = null, showHero = true, afterHero = null, className = '' }) {
  const photos = profile.photos || [];
  const primary = primaryPhotoOf(profile);
  const extraPhotos = photos.filter((p) => p !== primary);
  const prompts = profile.prompts || [];
  const vitals = vitalsOf(profile);

  const items = [];
  const maxLen = Math.max(extraPhotos.length, prompts.length);
  for (let i = 0; i < maxLen; i++) {
    const prompt = prompts[i];
    const photo = extraPhotos[i];
    if (prompt) {
      items.push(
        <PromptCard key={`prompt-${prompt.id}`} prompt={prompt} onCommentLike={onCommentLike} onLikePrompt={onLikePrompt} />,
      );
    }
    if (photo) {
      items.push(
        <div key={`photo-${photo.id}`} className="theme-dark relative w-full aspect-[4/5] bg-surface-2 rounded-card overflow-hidden">
          <img src={photo.image} alt={`Foto de ${profile.display_name}`} className="w-full h-full object-cover" loading="lazy" />
          {photo.caption && (
            <div className={`absolute bottom-0 left-0 right-0 p-4 ${onCommentLike ? 'pr-16' : ''} bg-black/55`}>
              <p className="text-white text-sm font-medium">{photo.caption}</p>
            </div>
          )}
          {onCommentLike && (
            <CommentLikeButton label="Curtir esta foto" onClick={() => onCommentLike({ kind: 'photo', id: photo.id, image: photo.image })} />
          )}
        </div>,
      );
    }
  }

  return (
    <div className={className}>
      {showHero && <ProfileHero profile={profile} onCommentLike={onCommentLike} />}
      {afterHero}

      {(profile.bio || vitals.length > 0) && (
        <div className="px-5 sm:px-6 pt-6 space-y-5">
          {profile.bio && (
            <section>
              <h3 className="text-sm font-semibold text-gray-400 mb-1.5">Sobre</h3>
              <p className="text-gray-200 text-[15px] leading-relaxed whitespace-pre-wrap">{profile.bio}</p>
            </section>
          )}
          {vitals.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {vitals.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-1.5 px-3 py-1.5 bg-surface-2 rounded-full text-xs font-medium text-gray-300 border border-line/10">
                  <Icon className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {items.length > 0 && <div className="flex flex-col gap-5 px-5 sm:px-6 mt-6">{items}</div>}
    </div>
  );
}

export function CommentLikeButton({ onClick, label, top }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`absolute ${top ? 'top-6' : 'bottom-4'} right-4 w-11 h-11 rounded-full bg-white shadow-soft flex items-center justify-center text-act-500 hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/50`}
    >
      <Heart className="w-5 h-5" />
    </button>
  );
}
