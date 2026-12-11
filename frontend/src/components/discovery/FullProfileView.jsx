import { ArrowLeft, BadgeCheck, Flag, Heart, MapPin, Sparkles, User, UserX, X } from 'lucide-react';
import { educationOptions, religionOptions, politicsOptions, childrenOptions } from '../../data/choices';
import Portal from '../Portal';

export function primaryPhoto(profile) {
  return profile?.photos?.find((p) => p.is_primary)?.image || profile?.photos?.[0]?.image || null;
}

export function locationLabel(profile) {
  if (profile?.distance_km) return `a ${profile.distance_km} km`;
  return [profile?.city, profile?.state].filter(Boolean).join(', ');
}

const labelFrom = (options, value) => options?.find((o) => o.value === value)?.label;

/**
 * Perfil completo de alguém do feed: fotos e respostas intercaladas, cada uma
 * com o botão de curtir com comentário. No fim, bloquear e denunciar.
 */
export default function FullProfileView({ profile, onClose, onPass, onLike, onCommentLike, onBlock, onReport, likesDisabled }) {
  const photos = profile.photos || [];
  const primary = photos.find((p) => p.is_primary) || photos[0];
  const extraPhotos = photos.filter((p) => p !== primary);
  const prompts = profile.prompts || [];

  const vitals = [
    profile.height_cm && `📏 ${profile.height_cm} cm`,
    profile.job_title && `💼 ${profile.job_title}${profile.company ? ` · ${profile.company}` : ''}`,
    profile.university && `🎓 ${profile.university}`,
    labelFrom(educationOptions, profile.education) && `📚 ${labelFrom(educationOptions, profile.education)}`,
    labelFrom(religionOptions, profile.religion) && `🙏 ${labelFrom(religionOptions, profile.religion)}`,
    labelFrom(politicsOptions, profile.politics) && `🗳️ ${labelFrom(politicsOptions, profile.politics)}`,
    labelFrom(childrenOptions, profile.children) && `👶 ${labelFrom(childrenOptions, profile.children)}`,
  ].filter(Boolean);

  const items = [];
  const maxLen = Math.max(extraPhotos.length, prompts.length);
  for (let i = 0; i < maxLen; i++) {
    const prompt = prompts[i];
    const photo = extraPhotos[i];
    if (prompt) {
      items.push(
        <div key={`prompt-${prompt.id}`} className="bg-white rounded-2xl p-6 pr-16 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-2 h-full bg-purple-500" />
          <h3 className="text-sm font-bold text-gray-800 mb-2">{prompt.question}</h3>
          <p className="text-xl text-gray-900 font-heading leading-tight">{prompt.answer}</p>
          {!likesDisabled && (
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
        <div key={`photo-${photo.id}`} className="relative w-full aspect-[4/5] bg-[#1a1a2e] rounded-2xl overflow-hidden shadow-lg border border-[rgba(139,92,246,0.15)]">
          <img src={photo.image} alt={`Foto de ${profile.display_name}`} className="w-full h-full object-cover" loading="lazy" />
          {photo.caption && (
            <div className="absolute bottom-0 left-0 right-0 p-4 pr-16 bg-black/60 backdrop-blur-md">
              <p className="text-white text-sm font-medium">{photo.caption}</p>
            </div>
          )}
          {!likesDisabled && (
            <CommentLikeButton label="Curtir esta foto" onClick={() => onCommentLike({ kind: 'photo', id: photo.id, image: photo.image })} />
          )}
        </div>,
      );
    }
  }

  return (
    <Portal><div className="fixed inset-0 z-[90] bg-[#0a0a0f] overflow-y-auto hide-scrollbar animate-fade-in">
      <div className="w-full max-w-md mx-auto relative pb-40">
        <button
          onClick={onClose}
          className="back-button-intercept fixed z-[110] w-11 h-11 rounded-full bg-black/60 flex items-center justify-center text-white hover:bg-black/80 transition-colors backdrop-blur-md border border-white/20"
          style={{ top: 'calc(var(--sat) + 12px)', left: '16px' }}
          aria-label="Voltar"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>

        {/* Foto principal com nome */}
        <div className="force-dark relative w-full aspect-[4/5] bg-[#1a1a2e]">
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
            <h2 className="text-3xl font-bold text-white mb-1 flex items-center gap-2">
              {profile.display_name}{profile.age ? `, ${profile.age}` : ''}
              {profile.is_verified && <BadgeCheck className="w-6 h-6 text-sky-400" aria-label="Perfil verificado" />}
            </h2>
            <div className="flex items-center gap-1.5 text-purple-300 font-medium">
              <MapPin className="w-4 h-4" />
              <span>{[profile.city, profile.distance_km ? `a ${profile.distance_km} km` : null].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
          {primary && !likesDisabled && (
            <CommentLikeButton label="Curtir esta foto" onClick={() => onCommentLike({ kind: 'photo', id: primary.id, image: primary.image })} top />
          )}
        </div>

        <div className="px-6 pt-6 space-y-6">
          {profile.bio && (
            <div>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Sobre</h3>
              <p className="text-gray-200 text-sm leading-relaxed bg-[#1a1a2e] p-5 rounded-2xl border border-[rgba(139,92,246,0.1)] whitespace-pre-wrap">
                {profile.bio}
              </p>
            </div>
          )}
          {vitals.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {vitals.map((v) => (
                <span key={v} className="px-3 py-1.5 bg-[#1a1a2e] rounded-full text-xs font-medium text-gray-300 border border-[rgba(139,92,246,0.1)]">{v}</span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-8 px-6 mt-8">{items}</div>

        {/* Segurança */}
        <div className="px-6 mt-10 grid grid-cols-2 gap-3">
          <button onClick={onBlock} className="flex items-center justify-center gap-2 py-3 rounded-xl border border-[rgba(139,92,246,0.2)] text-sm text-gray-400 hover:text-red-400 hover:border-red-400/50 transition-colors">
            <UserX className="w-4 h-4" /> Bloquear
          </button>
          <button onClick={onReport} className="flex items-center justify-center gap-2 py-3 rounded-xl border border-[rgba(139,92,246,0.2)] text-sm text-gray-400 hover:text-red-400 hover:border-red-400/50 transition-colors">
            <Flag className="w-4 h-4" /> Denunciar
          </button>
        </div>
      </div>

      {/* Ações */}
      <div
        className="fixed bottom-0 inset-x-0 px-4 pt-10 bg-gradient-to-t from-[#0a0a0f] via-[#0a0a0f]/90 to-transparent flex items-center justify-center gap-6 pointer-events-none z-[100]"
        style={{ paddingBottom: 'calc(var(--sab) + 20px)' }}
      >
        <button onClick={onPass} aria-label="Passar"
          className="pointer-events-auto w-14 h-14 rounded-full border-2 border-red-500/40 flex items-center justify-center text-red-400 hover:bg-red-500/20 hover:border-red-500 transition-all hover:scale-110 active:scale-95 bg-[#0a0a0f] shadow-lg shadow-red-500/20">
          <X className="w-6 h-6" />
        </button>
        <button onClick={() => onLike(true)} disabled={likesDisabled} aria-label="Super like"
          className="pointer-events-auto w-12 h-12 rounded-full border-2 border-purple-500/40 flex items-center justify-center text-purple-400 hover:bg-purple-500/20 hover:border-purple-500 transition-all hover:scale-110 active:scale-95 bg-[#0a0a0f] shadow-lg shadow-purple-500/20 disabled:opacity-40">
          <Sparkles className="w-5 h-5" />
        </button>
        <button onClick={() => onLike(false)} disabled={likesDisabled} aria-label="Curtir"
          className="pointer-events-auto w-14 h-14 rounded-full gradient-bg flex items-center justify-center text-white hover:scale-110 active:scale-95 transition-all glow-purple disabled:opacity-40">
          <Heart className="w-6 h-6 fill-white" />
        </button>
      </div>
    </div></Portal>
  );
}

function CommentLikeButton({ onClick, label, top }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`absolute ${top ? 'top-4' : 'bottom-4'} right-4 w-11 h-11 rounded-full bg-white shadow-lg flex items-center justify-center text-pink-500 hover:scale-110 active:scale-95 transition-transform`}
    >
      <Heart className="w-5 h-5" />
    </button>
  );
}
