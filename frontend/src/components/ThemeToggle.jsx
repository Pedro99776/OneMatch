import { Moon, Sun, SunMoon } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

const OPTIONS = [
  { mode: 'light', icon: Sun, label: 'Claro' },
  { mode: 'system', icon: SunMoon, label: 'Seguir o sistema' },
  { mode: 'dark', icon: Moon, label: 'Escuro' },
];

/** Escolha do tema em três opções: claro, seguir o sistema e escuro. */
export default function ThemeToggle({ className = '' }) {
  const { mode, setMode } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Tema"
      className={`inline-flex items-center gap-0.5 p-0.5 rounded-full bg-surface-sunken border border-line/10 flex-shrink-0 ${className}`}
    >
      {OPTIONS.map(({ mode: value, icon: Icon, label }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={(e) => setMode(value, e.clientX, e.clientY)}
            className={`w-9 h-8 rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40 ${
              active ? 'bg-surface text-act-400 shadow-sm' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Icon className="w-4 h-4" strokeWidth={2} />
          </button>
        );
      })}
    </div>
  );
}
