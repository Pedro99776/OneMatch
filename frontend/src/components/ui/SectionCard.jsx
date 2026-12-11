/**
 * Cartão de seção com cabeçalho simples: título, subtítulo e uma ação
 * opcional à direita. Usado em Meu perfil e em Configurações.
 *
 * `icon` e `tone` são aceitos por compatibilidade e ignorados: o cabeçalho
 * não tem mais o quadradinho colorido com ícone.
 */
export default function SectionCard({ title, subtitle, action, children, id, className = '', bodyClassName = '' }) {
  return (
    <section id={id} className={`bg-surface border border-line/10 rounded-sheet overflow-hidden scroll-mt-4 ${className}`}>
      <header className="flex items-center gap-3 px-5 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-base text-gray-100 leading-tight">{title}</h2>
          {subtitle && <p className="text-sm text-gray-400 mt-1">{subtitle}</p>}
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
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-medium border border-line/20 text-gray-300 hover:border-line/40 hover:bg-fg/5 transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40"
      {...props}
    >
      {Icon && <Icon className="w-4 h-4" />} {children}
    </button>
  );
}
