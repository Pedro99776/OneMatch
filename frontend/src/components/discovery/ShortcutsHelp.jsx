import Sheet from '../ui/Sheet';

const SHORTCUTS = [
  { keys: ['←'], label: 'Passar' },
  { keys: ['→'], label: 'Curtir' },
  { keys: ['C'], label: 'Curtir com comentário' },
  { keys: ['Esc'], label: 'Fechar janela' },
  { keys: ['?'], label: 'Mostrar os atalhos' },
];

/** Atalhos de teclado do Explorar (computador). */
export default function ShortcutsHelp({ open, onClose }) {
  return (
    <Sheet open={open} onClose={onClose} title="Atalhos do teclado" maxWidth={400}>
      <ul className="divide-y divide-line/10 -mt-1">
        {SHORTCUTS.map(({ keys, label }) => (
          <li key={label} className="flex items-center justify-between gap-4 py-3">
            <span className="text-sm text-gray-200">{label}</span>
            <span className="flex gap-1">
              {keys.map((k) => (
                <kbd
                  key={k}
                  className="min-w-[32px] h-8 px-2 rounded-lg bg-surface-2 border border-line/15 text-sm font-semibold text-gray-100 flex items-center justify-center font-body"
                >
                  {k}
                </kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
