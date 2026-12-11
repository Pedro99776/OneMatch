import { NavLink } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useNavItems } from './nav/useNavItems';
import NavIcon from './nav/NavIcon';
import BrandMark from './BrandMark';

/** Navegação lateral (computador e tablet). */
export default function NavSidebar() {
  const { logout } = useAuth();
  const toast = useToast();
  const navItems = useNavItems();

  return (
    <aside className="hidden md:flex flex-col w-20 lg:w-64 border-r border-[rgba(139,92,246,0.15)] bg-canvas h-full flex-shrink-0 z-20">
      <div className="flex items-center justify-center lg:justify-start p-6 h-[72px]">
        <BrandMark size={32} nameClassName="text-2xl hidden lg:inline" />
      </div>

      <nav className="flex-1 px-3 py-6 space-y-2" aria-label="Navegação principal">
        {navItems.map((item) => (item.locked ? (
          <button
            key={item.to}
            type="button"
            onClick={() => toast.info(item.lockedReason, { id: `locked-${item.to}` })}
            title={item.lockedReason}
            aria-disabled="true"
            className="w-full flex items-center justify-center lg:justify-start gap-4 px-4 py-3 rounded-2xl text-gray-500 hover:bg-fg/5 transition-colors text-left"
          >
            <NavIcon item={item} />
            <span className="hidden lg:flex flex-col leading-tight">
              <span className="font-medium">{item.label}</span>
              <span className="text-[11px] text-gray-500">{item.lockedHint}</span>
            </span>
          </button>
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-4 px-4 py-3 rounded-2xl transition-all relative ${
                isActive ? 'bg-purple-500/10 text-purple-400' : 'text-gray-400 hover:text-gray-200 hover:bg-fg/5'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <NavIcon item={item} active={isActive} />
                <span className={`font-medium hidden lg:block ${isActive ? 'text-purple-400' : ''}`}>{item.label}</span>
                {isActive && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 rounded-r-full bg-purple-500 shadow-[0_0_10px_rgba(139,92,246,0.5)]" />
                )}
              </>
            )}
          </NavLink>
        )))}
      </nav>

      <div className="p-4 border-t border-[rgba(139,92,246,0.15)]">
        <button
          onClick={logout}
          className="flex items-center justify-center lg:justify-start gap-4 px-4 py-3 w-full rounded-2xl text-gray-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
        >
          <LogOut className="w-6 h-6 flex-shrink-0" />
          <span className="font-medium hidden lg:block">Sair</span>
        </button>
      </div>
    </aside>
  );
}
