import { useEffect, useRef, useState } from 'react';
import Sheet from '../ui/Sheet';
import ProfileDetails from './ProfileDetails';

const CLOSE_MS = 200;

/**
 * Perfil só leitura numa janela: prévia do próprio perfil e perfil do match.
 * Quem abre desmonta ao fechar; a janela anima a saída antes de avisar.
 */
export default function ProfilePreviewModal({ profile, onClose, title = null }) {
  const [open, setOpen] = useState(true);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!profile) return null;

  const close = () => {
    if (!open) return;
    setOpen(false);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    timer.current = setTimeout(() => onClose?.(), reduced ? 0 : CLOSE_MS);
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={title || profile.display_name}
      maxWidth={448}
      bodyClassName="!px-0"
    >
      <ProfileDetails profile={profile} className="pb-6" />
    </Sheet>
  );
}
