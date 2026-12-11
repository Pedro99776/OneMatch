import { useEffect, useState } from 'react';
import { Bell, ChevronRight, EyeOff, LogOut, User, UserX } from 'lucide-react';
import { authAPI, safetyAPI, apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import SectionCard from '../ui/SectionCard';
import Sheet from '../ui/Sheet';
import { Skeleton } from '../ui/Skeleton';

function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative w-12 h-7 rounded-full transition-colors flex-shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40 ${checked ? 'bg-act-500' : 'bg-fg/20'}`}
    >
      <span className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  );
}

function Row({ icon: Icon, title, description, children }) {
  return (
    <span className="flex items-center gap-3">
      <Icon className="w-5 h-5 text-gray-400 flex-shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-gray-100">{title}</span>
        {description && <span className="block text-sm text-gray-400">{description}</span>}
      </span>
      {children}
    </span>
  );
}

function BlockedUsersSheet({ open, onClose }) {
  const toast = useToast();
  const [blocks, setBlocks] = useState(null);

  useEffect(() => {
    if (!open) return;
    setBlocks(null);
    safetyAPI.listBlocks().then(({ data }) => setBlocks(data)).catch(() => setBlocks([]));
  }, [open]);

  const unblock = async (b) => {
    try {
      await safetyAPI.unblock(b.user_id);
      setBlocks((list) => list.filter((x) => x.user_id !== b.user_id));
      toast.success(`${b.display_name} foi desbloqueado(a).`);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Perfis bloqueados" maxWidth={440}>
      {blocks === null && (
        <div className="space-y-1" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 py-3">
              <Skeleton className="w-10 h-10 !rounded-full" />
              <Skeleton className="h-4 flex-1 max-w-[160px]" />
            </div>
          ))}
        </div>
      )}
      {blocks?.length === 0 && <p className="text-sm text-gray-400 text-center py-8">Você não bloqueou ninguém.</p>}
      {blocks?.map((b) => (
        <div key={b.user_id} className="flex items-center gap-3 py-3 border-b border-line/10 last:border-0">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-surface-2 flex items-center justify-center flex-shrink-0">
            {b.photo ? <img src={b.photo} alt="" className="w-full h-full object-cover" /> : <User className="w-5 h-5 text-gray-500" />}
          </div>
          <p className="flex-1 font-heading text-base text-gray-100 truncate">{b.display_name}</p>
          <button type="button" onClick={() => unblock(b)} className="text-sm font-semibold text-act-400 hover:text-act-300 px-2 py-1">Desbloquear</button>
        </div>
      ))}
      <p className="text-xs text-gray-400 mt-3 pb-2">Ao desbloquear, a pessoa pode voltar a aparecer no seu feed.</p>
    </Sheet>
  );
}

/**
 * Privacidade: pausa, prévia nas notificações, bloqueados e sair de todos os aparelhos.
 */
export default function PrivacyCard() {
  const { profile, updateProfile, logout } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(null);
  const [showBlocks, setShowBlocks] = useState(false);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  const setField = async (field, value, successMsg) => {
    setSaving(field);
    const result = await updateProfile({ [field]: value });
    setSaving(null);
    if (result.success) toast.success(successMsg);
    else toast.error('Não foi possível salvar. Tente de novo.');
  };

  const logoutAll = async () => {
    try {
      await authAPI.logoutAllDevices();
    } catch {
      // mesmo sem rede, sai deste aparelho
    }
    await logout();
    window.location.href = '/login';
  };

  const linkRow = 'w-full flex items-center gap-3 -mx-2 px-2 py-2 rounded-field text-left hover:bg-fg/5 transition-colors';

  return (
    <SectionCard title="Privacidade" subtitle="Visibilidade, notificações e bloqueios" bodyClassName="space-y-5">

      <Row
        icon={EyeOff}
        title="Pausar meu perfil"
        description={profile?.is_paused
          ? 'Você está fora do Explorar. Seu match atual, se houver, continua.'
          : 'Some do Explorar sem apagar a conta.'}
      >
        <Toggle
          label="Pausar meu perfil"
          checked={!!profile?.is_paused}
          disabled={saving === 'is_paused'}
          onChange={(v) => setField('is_paused', v, v ? 'Perfil pausado. Ninguém novo vai te ver.' : 'Você voltou a aparecer no Explorar.')}
        />
      </Row>

      <Row icon={Bell} title="Prévia nas notificações" description="Mostrar o texto da mensagem na tela bloqueada.">
        <Toggle
          label="Prévia nas notificações"
          checked={profile?.push_show_preview !== false}
          disabled={saving === 'push_show_preview'}
          onChange={(v) => setField('push_show_preview', v, v ? 'As notificações vão mostrar a mensagem.' : 'As notificações não vão mostrar o texto.')}
        />
      </Row>

      <div className="space-y-1">
        <button type="button" onClick={() => setShowBlocks(true)} className={linkRow}>
          <span className="flex-1 min-w-0"><Row icon={UserX} title="Perfis bloqueados" description="Ver e desbloquear" /></span>
          <ChevronRight className="w-4 h-4 text-gray-500 flex-shrink-0" />
        </button>

        <button type="button" onClick={() => setConfirmLogoutAll(true)} className={linkRow}>
          <span className="flex-1 min-w-0"><Row icon={LogOut} title="Sair de todos os aparelhos" description="Encerra a sessão em todos os celulares e navegadores." /></span>
          <ChevronRight className="w-4 h-4 text-gray-500 flex-shrink-0" />
        </button>
      </div>

      <BlockedUsersSheet open={showBlocks} onClose={() => setShowBlocks(false)} />

      <Sheet
        open={confirmLogoutAll}
        onClose={() => setConfirmLogoutAll(false)}
        title="Sair de todos os aparelhos?"
        maxWidth={420}
        footer={(
          <div className="flex gap-3">
            <button type="button" onClick={() => setConfirmLogoutAll(false)} className="btn-secondary flex-1"><span>Cancelar</span></button>
            <button type="button" onClick={logoutAll} className="flex-1 min-h-[48px] rounded-full bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors">Sair de todos</button>
          </div>
        )}
      >
        <p className="text-sm text-gray-400 pb-2">Você vai precisar entrar de novo em todos eles, inclusive neste.</p>
      </Sheet>
    </SectionCard>
  );
}
