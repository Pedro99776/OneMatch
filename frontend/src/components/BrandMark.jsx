/**
 * Marca do OneMatch: o coração de traço único e, opcionalmente, o nome.
 * Um só logo em todo o app. Sem `tile`, o traço vai direto sobre a página em
 * framboesa. Com `tile`, fica num quadrado vinho arredondado, como ícone de app.
 */
const HEART =
  'M57.5 91C55 89.3 52.5 87.6 50 86C22 66 8 50 10 33C12 18 26 10 38 12C46 13 50 20 50 27C50 20 54 13 62 12C74 10 88 18 90 33C92 50 78 66 50 86C47.5 87.6 45 89.3 42.5 91';

function Heart({ size, className = '' }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={HEART} />
    </svg>
  );
}

export default function BrandMark({
  size = 32,
  showName = true,
  nameClassName = 'text-lg',
  className = '',
  tile = false,
}) {
  const symbol = tile ? (
    <span
      className="inline-flex items-center justify-center flex-shrink-0 rounded-[28%] bg-moment"
      style={{ width: size, height: size }}
    >
      <Heart size={Math.round(size * 0.62)} className="text-[#f7c6cf]" />
    </span>
  ) : (
    <Heart size={size} className="flex-shrink-0 text-act-500" />
  );

  return (
    <span
      className={`inline-flex items-center gap-2 ${className}`}
      role={showName ? undefined : 'img'}
      aria-label={showName ? undefined : 'OneMatch'}
    >
      {symbol}
      {showName && (
        <span className={`font-heading font-semibold text-gray-100 ${nameClassName}`}>OneMatch</span>
      )}
    </span>
  );
}
