/**
 * Marca do OneMatch: o símbolo (coração-infinito) e, opcionalmente, o nome.
 * Um só logo em todo o app; o símbolo fica num quadrado escuro arredondado,
 * como ícone de app, e funciona nos dois temas.
 */
export default function BrandMark({ size = 32, showName = true, nameClassName = 'text-lg', className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <img
        src="/brand-icon.jpg"
        alt={showName ? '' : 'OneMatch'}
        width={size}
        height={size}
        className="rounded-[28%] flex-shrink-0 shadow-[0_2px_10px_rgba(139,92,246,0.25)]"
        style={{ width: size, height: size }}
      />
      {showName && <span className={`font-bold font-heading gradient-text ${nameClassName}`}>OneMatch</span>}
    </span>
  );
}
