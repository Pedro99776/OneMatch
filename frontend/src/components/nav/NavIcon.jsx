import { Lock } from 'lucide-react';

/** Ícone do item de navegação, com sinal de mensagem nova ou cadeado. */
export default function NavIcon({ item, active }) {
  const Icon = item.icon;
  return (
    <span className="relative inline-flex flex-shrink-0">
      <Icon className={`w-6 h-6 ${active ? 'drop-shadow-[0_0_10px_rgba(139,92,246,0.5)]' : ''}`} />
      {item.locked && (
        <span className="absolute -bottom-1 -right-1.5 w-4 h-4 rounded-full bg-surface-2 border border-[rgba(139,92,246,0.3)] flex items-center justify-center">
          <Lock className="w-2.5 h-2.5 text-gray-400" strokeWidth={2.5} />
        </span>
      )}
      {!item.locked && item.badge && (
        <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-500 border-2 border-surface" aria-label="Mensagem nova" />
      )}
    </span>
  );
}
