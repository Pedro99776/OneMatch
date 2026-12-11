import { X } from 'lucide-react';
import Portal from '../Portal';
import ProfileDetails from './ProfileDetails';

/** Perfil em tela cheia, só leitura: prévia do próprio perfil e perfil do match. */
export default function ProfilePreviewModal({ profile, onClose, title = null }) {
  if (!profile) return null;

  return (
    <Portal><div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex justify-center overflow-y-auto hide-scrollbar animate-fade-in">
      <div className="w-full max-w-md relative bg-canvas min-h-dvh md:min-h-0 md:my-8 md:rounded-3xl md:overflow-hidden md:self-start" style={{ paddingBottom: 'calc(var(--sab) + 40px)' }}>
        <button
          onClick={onClose}
          className="back-button-intercept fixed md:absolute z-[110] w-11 h-11 rounded-full bg-black/60 flex items-center justify-center text-white hover:bg-black/80 transition-colors backdrop-blur-md border border-white/20"
          style={{ top: 'calc(var(--sat) + 12px)', left: '16px' }}
          aria-label="Fechar"
        >
          <X className="w-6 h-6" />
        </button>
        {title && (
          <div
            className="absolute z-[105] left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-semibold border border-white/20"
            style={{ top: 'calc(var(--sat) + 20px)' }}
          >
            {title}
          </div>
        )}

        <ProfileDetails profile={profile} />
      </div>
    </div></Portal>
  );
}
