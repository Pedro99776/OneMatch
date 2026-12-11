/**
 * Espaço reservado com brilho passando (classe .skeleton do index.css).
 * Use no formato do que vai chegar, no lugar de "Carregando...".
 */
export function Skeleton({ className = '', style }) {
  return <div className={`skeleton rounded-field ${className}`} style={style} aria-hidden="true" />;
}

/** Formato do cartão de perfil do Explorar: foto grande e duas linhas embaixo. */
export function CardSkeleton({ className = '' }) {
  return (
    <div
      className={`relative w-full h-full min-h-[420px] rounded-card overflow-hidden bg-surface border border-line/10 ${className}`}
      role="status"
      aria-label="Carregando"
    >
      <div className="skeleton absolute inset-0" />
      <div className="absolute left-5 right-5 bottom-6 space-y-3">
        <div className="h-7 w-1/2 rounded-full bg-fg/10" />
        <div className="h-4 w-1/3 rounded-full bg-fg/10" />
      </div>
    </div>
  );
}

export default Skeleton;
