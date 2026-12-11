import { NavLink, useLocation } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { haptic } from '../services/haptics';
import { useNavItems } from './nav/useNavItems';
import NavIcon from './nav/NavIcon';
import BrandMark from './BrandMark';

/** Navegação lateral (computador e tablet). */
export default function NavSidebar() {
  const { logout } = useAuth();
  const toast = useToast();
  const navItems = useNavItems();
  const { pathname } = useLocation();

  return (
    <aside className="hidden md:flex flex-col w-20 lg:w-[210px] border-r border-line/10 bg-canvas h-full flex-shrink-0 z-20">
      <div className="flex items-center justify-center lg:justify-start px-5 h-[72px]">
        <BrandMark size={30} nameClassName="text-xl hidden lg:inline" />
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Navegação principal">
        {navItems.map((item) => (item.locked ? (
          <button
            key={item.to}
            type="button"
            onClick={() => toast.info(item.lockedReason, { id: `locked-${item.to}` })}
            title={item.lockedReason}
            aria-disabled="true"
            className="w-full flex items-center justify-center lg:justify-start gap-3 px-3 py-2.5 rounded-full text-gray-500 hover:bg-fg/5 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40"
          >
            <NavIcon item={item} ring="canvas" />
            <span className="hidden lg:flex flex-col min-w-0 leading-tight">
              <span className="font-medium">{item.label}</span>
              <span className="text-xs text-gray-500 truncate">{item.lockedHint}</span>
            </span>
          </button>
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => { if (!pathname.startsWith(item.to)) haptic.light(); }}
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-3 px-3 py-2.5 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40 ${
                isActive ? 'bg-act-500/10 text-act-400' : 'text-gray-400 hover:text-gray-200 hover:bg-fg/5'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <NavIcon item={item} active={isActive} ring="canvas" />
                <span className={`hidden lg:block ${isActive ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
              </>
            )}
          </NavLink>
        )))}
      </nav>

      <div className="p-3 border-t border-line/10">
        <button
          onClick={logout}
          className="flex items-center justify-center lg:justify-start gap-3 px-3 py-2.5 w-full rounded-full text-gray-400 hover:text-red-400 hover:bg-red-500/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40"
        >
          <LogOut className="w-6 h-6 flex-shrink-0" />
          <span className="font-medium hidden lg:block">Sair</span>
        </button>
      </div>
    </aside>
  );
}
