import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useToast } from '../contexts/ToastContext';
import { onNotification } from '../services/notifications';
import { haptic } from '../services/haptics';
import NavSidebar from './NavSidebar';
import BrandMark from './BrandMark';
import NavIcon from './nav/NavIcon';
import { useNavItems } from './nav/useNavItems';

const WIDTHS = {
  narrow: 'max-w-[600px]',
  wide: 'max-w-[1100px]',
};

// Cada tela monta o próprio layout: o traço da aba ativa lembra onde estava
// para deslizar da aba anterior até a nova.
let lastTabIndex = -1;

function useSlidingIndex(activeIndex) {
  const [shown, setShown] = useState(lastTabIndex >= 0 ? lastTabIndex : activeIndex);
  useEffect(() => {
    lastTabIndex = activeIndex;
    if (shown === activeIndex) return undefined;
    // Dois quadros: o traço aparece na posição antiga antes de deslizar
    let second;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setShown(activeIndex));
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);
  return shown;
}

/**
 * Estrutura das telas logadas.
 * - Celular: cabeçalho com a marca (e uma ação opcional à direita) e barra inferior.
 * - Computador/tablet: barra lateral; a ação do cabeçalho fica no topo à direita.
 */
export default function AppLayout({ children, disableScroll = false, headerAction = null, width = 'narrow' }) {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const navItems = useNavItems();
  const { pathname } = useLocation();
  const activeIndex = navItems.findIndex((item) => !item.locked && pathname.startsWith(item.to));
  const indicatorIndex = useSlidingIndex(activeIndex);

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
          className="md:hidden grid grid-cols-[48px_1fr_48px] items-center px-4 pb-3 border-b border-line/10 bg-canvas flex-shrink-0 z-10"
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
          className="md:hidden relative flex items-stretch justify-around px-2 pt-2 border-t border-line/10 bg-surface flex-shrink-0 z-10"
          style={{ paddingBottom: 'calc(var(--sab) + 8px)' }}
          aria-label="Navegação principal"
        >
          {/* Traço da aba ativa: desliza de uma aba para a outra */}
          <div className="absolute left-2 right-2 -top-px h-[3px] pointer-events-none" aria-hidden="true">
            <div
              className={`h-full flex justify-center transition-[transform,opacity] duration-[260ms] ${indicatorIndex < 0 ? 'opacity-0' : 'opacity-100'}`}
              style={{
                width: `${100 / navItems.length}%`,
                transform: `translateX(${Math.max(indicatorIndex, 0) * 100}%)`,
                transitionTimingFunction: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            >
              <span className="block h-full w-6 rounded-full bg-act-500" />
            </div>
          </div>

          {navItems.map((item) => (item.locked ? (
            <button
              key={item.to}
              type="button"
              onClick={() => toast.info(item.lockedReason, { id: `locked-${item.to}` })}
              aria-disabled="true"
              aria-label={`${item.label} (${item.lockedHint.toLowerCase()})`}
              className="flex-1 min-w-0 flex flex-col items-center gap-1 py-1.5 rounded-xl text-gray-500 active:bg-fg/5 transition-colors"
            >
              <NavIcon item={item} />
              <span className="text-[11px] font-medium leading-none">{item.label}</span>
              <span className="max-w-full px-1 truncate text-[10px] leading-none text-gray-500">{item.lockedHint}</span>
            </button>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => { if (!pathname.startsWith(item.to)) haptic.light(); }}
              className={({ isActive }) =>
                `flex-1 min-w-0 flex flex-col items-center gap-1 py-1.5 rounded-xl transition-colors ${
                  isActive ? 'text-act-400' : 'text-gray-500 active:bg-fg/5'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <NavIcon item={item} active={isActive} />
                  <span className="text-[11px] font-medium leading-none">{item.label}</span>
                </>
              )}
            </NavLink>
          )))}
        </nav>
      </div>
    </div>
  );
}
