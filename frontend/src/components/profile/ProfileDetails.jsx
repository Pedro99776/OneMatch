import { Baby, BadgeCheck, BookOpen, Briefcase, Church, GraduationCap, Heart, MapPin, Ruler, User, Vote } from 'lucide-react';
import { educationOptions, religionOptions, politicsOptions, childrenOptions } from '../../data/choices';

export function primaryPhotoOf(profile) {
  const photos = profile?.photos || [];
  return photos.find((p) => p.is_primary) || photos[0] || null;
}

export function primaryPhoto(profile) {
  return primaryPhotoOf(profile)?.image || null;
}

export function locationLabel(profile) {
  if (profile?.distance_km) return `a ${profile.distance_km} km`;
  return [profile?.city, profile?.state].filter(Boolean).join(', ');
}

const labelFrom = (options, value) => options?.find((o) => o.value === value)?.label;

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
    <div className={`theme-dark relative w-full aspect-[4/5] bg-surface-2 overflow-hidden ${rounded ? 'rounded-3xl' : ''}`}>
      {primary ? (
        <img src={primary.image} alt={profile.display_name} className="w-full h-full object-cover" />
      ) : (
        <User className="w-24 h-24 text-gray-600/30 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
      )}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black via-black/60 to-transparent flex flex-col justify-end p-6">
        {primary?.caption && (
          <p className="text-white/90 text-sm mb-3 font-medium bg-black/40 inline-block px-3 py-1.5 rounded-lg backdrop-blur-sm self-start">
            {primary.caption}
          </p>
        )}
        <h2 className="text-3xl font-bold font-heading text-white mb-1 flex items-center gap-2">
          <span className="truncate">{profile.display_name}{profile.age ? `, ${profile.age}` : ''}</span>
          {profile.is_verified && <BadgeCheck className="w-6 h-6 text-sky-400 flex-shrink-0" aria-label="Perfil verificado" />}
        </h2>
        {place && (
          <div className="flex items-center gap-1.5 text-purple-300 font-medium">
            <MapPin className="w-4 h-4" />
            <span>{place}</span>
          </div>
        )}
      </div>
      {primary && onCommentLike && (
        <CommentLikeButton label="Curtir esta foto" onClick={() => onCommentLike({ kind: 'photo', id: primary.id, image: primary.image })} top />
      )}
    </div>
  );
}

/**
 * Conteúdo do perfil como os outros veem: sobre, informações e respostas
 * intercaladas com as fotos. É a mesma peça no feed, na prévia do próprio
 * perfil e no perfil do match, para as três telas nunca divergirem.
 * Com `onCommentLike`, cada foto e resposta ganha o botão de curtir com comentário.
 */
export default function ProfileDetails({ profile, onCommentLike = null, showHero = true, className = '' }) {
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
        <div key={`prompt-${prompt.id}`} className={`bg-surface border border-line/15 rounded-2xl p-6 ${onCommentLike ? 'pr-16' : ''} shadow-soft relative overflow-hidden`}>
          <div className="absolute top-0 left-0 w-1.5 h-full gradient-bg" />
          <h3 className="text-sm font-semibold text-purple-400 mb-2">{prompt.question}</h3>
          <p className="text-xl text-gray-100 font-heading leading-snug">{prompt.answer}</p>
          {onCommentLike && (
            <CommentLikeButton
              label="Curtir esta resposta"
              onClick={() => onCommentLike({ kind: 'prompt', id: prompt.id, question: prompt.question, answer: prompt.answer })}
            />
          )}
        </div>,
      );
    }
    if (photo) {
      items.push(
        <div key={`photo-${photo.id}`} className="relative w-full aspect-[4/5] bg-surface-2 rounded-2xl overflow-hidden shadow-soft">
          <img src={photo.image} alt={`Foto de ${profile.display_name}`} className="w-full h-full object-cover" loading="lazy" />
          {photo.caption && (
            <div className={`absolute bottom-0 left-0 right-0 p-4 ${onCommentLike ? 'pr-16' : ''} bg-black/60 backdrop-blur-md`}>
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

      {(profile.bio || vitals.length > 0) && (
        <div className="px-5 sm:px-6 pt-6 space-y-5">
          {profile.bio && (
            <section>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Sobre</h3>
              <p className="text-gray-200 text-[15px] leading-relaxed whitespace-pre-wrap">{profile.bio}</p>
            </section>
          )}
          {vitals.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {vitals.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-1.5 px-3 py-1.5 bg-surface-2 rounded-full text-xs font-medium text-gray-300 border border-line/10">
                  <Icon className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {items.length > 0 && <div className="flex flex-col gap-6 px-5 sm:px-6 mt-6">{items}</div>}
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
      className={`absolute ${top ? 'top-4' : 'bottom-4'} right-4 w-11 h-11 rounded-full bg-white shadow-lg ring-1 ring-black/5 flex items-center justify-center text-pink-500 hover:scale-110 active:scale-95 transition-transform`}
    >
      <Heart className="w-5 h-5" />
    </button>
  );
}
