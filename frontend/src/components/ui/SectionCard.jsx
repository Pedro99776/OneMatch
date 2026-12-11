const TONES = {
  purple: 'bg-purple-500/10 text-purple-400',
  pink: 'bg-pink-500/10 text-pink-400',
  sky: 'bg-sky-500/10 text-sky-400',
  green: 'bg-green-500/10 text-green-400',
  gray: 'bg-fg/5 text-gray-400',
  red: 'bg-red-500/10 text-red-400',
};

/**
 * Cartão de seção com cabeçalho padrão (ícone, título, subtítulo e uma ação
 * opcional à direita). Usado em Meu perfil e em Configurações.
 */
export default function SectionCard({ icon: Icon, tone = 'purple', title, subtitle, action, children, id, className = '', bodyClassName = '' }) {
  return (
    <section id={id} className={`bg-surface border border-line/15 rounded-2xl overflow-hidden scroll-mt-4 ${className}`}>
      <header className="flex items-center gap-3 px-5 pt-5 pb-4">
        {Icon && (
          <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${TONES[tone] || TONES.purple}`}>
            <Icon className="w-5 h-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-base text-gray-100 leading-tight">{title}</h2>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </header>
      {children && <div className={`px-5 pb-5 ${bodyClassName}`}>{children}</div>}
    </section>
  );
}

/** Botão de ação discreto para o cabeçalho do cartão (ex.: Editar). */
export function SectionAction({ icon: Icon, children, ...props }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-medium border border-line/20 text-gray-300 hover:border-line/40 hover:bg-fg/5 transition-colors flex-shrink-0"
      {...props}
    >
      {Icon && <Icon className="w-4 h-4" />} {children}
    </button>
  );
}
