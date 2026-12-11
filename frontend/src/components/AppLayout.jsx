import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { chatCache, prefetchChat } from '../services/chatCache';
import { onNotification } from '../services/notifications';
import NavSidebar from './NavSidebar';
import BrandMark from './BrandMark';
import NavIcon from './nav/NavIcon';
import { useNavItems } from './nav/useNavItems';

const WIDTHS = {
  narrow: 'max-w-[600px]',
  wide: 'max-w-[1100px]',
};

/**
 * Estrutura das telas logadas.
 * - Celular: cabeçalho com a marca (e uma ação opcional à direita) e barra inferior.
 * - Computador/tablet: barra lateral; a ação do cabeçalho fica no topo à direita.
 */
export default function AppLayout({ children, disableScroll = false, headerAction = null, width = 'narrow' }) {
  const { profile } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const navItems = useNavItems();
  const hasMatch = !!profile?.has_active_match;

  // Com match ativo, deixa a conversa guardada: o chat abre na hora
  useEffect(() => {
    if (hasMatch && !chatCache.match) prefetchChat();
  }, [hasMatch]);

  // Mensagem nova enquanto a pessoa está em outra tela
  useEffect(() => onNotification((data) => {
    if (data.type !== 'new_message' || !data.message) return;
    const name = data.message.sender_name || 'Seu match';
    toastRef.current.info(`Nova mensagem de ${name}`, { id: 'new-message' });
  }), []);

  return (
    <div className="fixed inset-0 bg-canvas flex overflow-hidden">
      <NavSidebar />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Cabeçalho (celular) */}
        <header
          className="md:hidden grid grid-cols-[48px_1fr_48px] items-center px-4 pb-3 border-b border-[rgba(139,92,246,0.15)] bg-canvas flex-shrink-0 z-10"
          style={{ paddingTop: 'calc(var(--sat) + 12px)' }}
        >
          <span />
          <BrandMark size={30} className="justify-self-center" />
          <span className="justify-self-end">{headerAction}</span>
        </header>

        {/* Ação do topo (computador) */}
        {headerAction && (
          <div className="hidden md:flex justify-end px-6 pt-5 flex-shrink-0">{headerAction}</div>
        )}

        <main className={`flex-1 ${disableScroll ? 'overflow-hidden' : 'overflow-y-auto'} flex flex-col items-center bg-canvas hide-scrollbar`}>
          <div className={`w-full ${WIDTHS[width] || WIDTHS.narrow} flex-1 flex flex-col relative ${disableScroll ? 'min-h-0' : ''}`}>
            {children}
          </div>
        </main>

        {/* Barra inferior (celular) */}
        <nav
          className="md:hidden flex items-stretch justify-around px-2 pt-2 border-t border-[rgba(139,92,246,0.15)] bg-surface flex-shrink-0 z-10"
          style={{ paddingBottom: 'calc(var(--sab) + 8px)' }}
          aria-label="Navegação principal"
        >
          {navItems.map((item) => (item.locked ? (
            <button
              key={item.to}
              type="button"
              onClick={() => toast.info(item.lockedReason, { id: `locked-${item.to}` })}
              aria-disabled="true"
              aria-label={`${item.label} (${item.lockedHint.toLowerCase()})`}
              className="flex-1 flex flex-col items-center gap-1 py-1.5 rounded-xl text-gray-500 active:bg-fg/5 transition-colors"
            >
              <NavIcon item={item} />
              <span className="text-[11px] font-medium leading-none">{item.label}</span>
              <span className="text-[9px] leading-none text-gray-500/80">{item.lockedHint}</span>
            </button>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex-1 flex flex-col items-center gap-1 py-1.5 rounded-xl transition-colors relative ${
                  isActive ? 'text-purple-400' : 'text-gray-500 active:bg-fg/5'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <NavIcon item={item} active={isActive} />
                  <span className="text-[11px] font-medium leading-none">{item.label}</span>
                  <span className={`h-1 w-6 rounded-full mt-0.5 ${isActive ? 'gradient-bg' : 'bg-transparent'}`} />
                </>
              )}
            </NavLink>
          )))}
        </nav>
      </div>
    </div>
  );
}
