import ProfileDetails from '../profile/ProfileDetails';

/**
 * Prévia do perfil como os outros veem, atualizada enquanto a pessoa preenche.
 * Usada no criar perfil e na edição de Meu perfil.
 */
export default function LivePreview({ profile, label = 'Assim seu perfil aparece', note = null, frameClassName = 'max-h-[calc(100dvh-8rem)]', className = '' }) {
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <p className="text-sm font-semibold text-gray-400">{label}</p>
        {note && <p className="text-xs text-gray-500">{note}</p>}
      </div>
      <div className={`rounded-card overflow-hidden border border-line/10 bg-canvas overflow-y-auto overscroll-contain hide-scrollbar ${frameClassName}`}>
        <ProfileDetails profile={profile} className="pb-6" />
      </div>
    </div>
  );
}

/** Idade a partir de "AAAA-MM-DD" (null se a data estiver incompleta). */
export function ageFrom(dob) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '')) return null;
  const d = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
  return age;
}
