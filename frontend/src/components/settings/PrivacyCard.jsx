import { useEffect, useState } from 'react';
import { Bell, EyeOff, Loader2, LogOut, Shield, User, UserX, X } from 'lucide-react';
import { authAPI, safetyAPI, apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import Portal from '../Portal';
import SectionCard from '../ui/SectionCard';

function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative w-12 h-7 rounded-full transition-colors flex-shrink-0 disabled:opacity-50 ${checked ? 'bg-purple-600' : 'bg-gray-600/60'}`}
    >
      <span className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  );
}

function Row({ icon: Icon, title, description, children }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-full bg-purple-500/10 flex items-center justify-center flex-shrink-0">
        <Icon className="w-5 h-5 text-purple-400" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-200">{title}</p>
        {description && <p className="text-xs text-gray-500">{description}</p>}
      </div>
      {children}
    </div>
  );
}

function BlockedUsersModal({ onClose }) {
  const toast = useToast();
  const [blocks, setBlocks] = useState(null);

  useEffect(() => {
    safetyAPI.listBlocks().then(({ data }) => setBlocks(data)).catch(() => setBlocks([]));
  }, []);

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
    <Portal><div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 animate-fade-in" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="glass-strong rounded-2xl p-6 max-w-sm w-full max-h-[80dvh] flex flex-col animate-fade-in-up">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">Perfis bloqueados</h3>
          <button onClick={onClose} className="back-button-intercept text-gray-500 hover:text-gray-100" aria-label="Fechar"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto -mx-2 px-2">
          {blocks === null && <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-purple-400" /></div>}
          {blocks?.length === 0 && <p className="text-sm text-gray-500 text-center py-8">Você não bloqueou ninguém.</p>}
          {blocks?.map((b) => (
            <div key={b.user_id} className="flex items-center gap-3 py-3 border-b border-[rgba(139,92,246,0.1)] last:border-0">
              <div className="w-10 h-10 rounded-full overflow-hidden bg-surface-2 flex items-center justify-center flex-shrink-0">
                {b.photo ? <img src={b.photo} alt="" className="w-full h-full object-cover" /> : <User className="w-5 h-5 text-gray-500" />}
              </div>
              <p className="flex-1 text-sm text-gray-200 truncate">{b.display_name}</p>
              <button onClick={() => unblock(b)} className="text-xs font-semibold text-purple-400 hover:text-purple-300 px-2 py-1">Desbloquear</button>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-gray-500 mt-3">Ao desbloquear, a pessoa pode voltar a aparecer no seu feed.</p>
      </div>
    </div></Portal>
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

  return (
    <SectionCard icon={Shield} title="Privacidade" subtitle="Visibilidade, notificações e bloqueios" bodyClassName="space-y-5">

      <Row
        icon={EyeOff}
        title="Pausar meu perfil"
        description={profile?.is_paused
          ? 'Você está invisível no feed. Seu match atual, se houver, continua.'
          : 'Some do feed sem apagar a conta.'}
      >
        <Toggle
          label="Pausar meu perfil"
          checked={!!profile?.is_paused}
          disabled={saving === 'is_paused'}
          onChange={(v) => setField('is_paused', v, v ? 'Perfil pausado. Ninguém novo vai te ver.' : 'Você voltou a aparecer no feed.')}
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

      <button onClick={() => setShowBlocks(true)} className="w-full text-left">
        <Row icon={UserX} title="Perfis bloqueados" description="Ver e desbloquear" />
      </button>

      <button onClick={() => setConfirmLogoutAll(true)} className="w-full text-left">
        <Row icon={LogOut} title="Sair de todos os aparelhos" description="Encerra a sessão em todos os celulares e navegadores." />
      </button>

      {showBlocks && <BlockedUsersModal onClose={() => setShowBlocks(false)} />}

      {confirmLogoutAll && (
        <Portal><div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-6 animate-fade-in">
          <div className="glass-strong rounded-2xl p-6 max-w-sm w-full animate-fade-in-up">
            <h3 className="text-lg font-bold mb-2">Sair de todos os aparelhos?</h3>
            <p className="text-sm text-gray-400 mb-6">Você vai precisar entrar de novo em todos eles, inclusive neste.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmLogoutAll(false)} className="back-button-intercept btn-secondary flex-1 !py-3"><span>Cancelar</span></button>
              <button onClick={logoutAll} className="flex-1 py-3 rounded-full bg-red-600 text-white font-semibold hover:bg-red-500">Sair de todos</button>
            </div>
          </div>
        </div></Portal>
      )}
    </SectionCard>
  );
}
