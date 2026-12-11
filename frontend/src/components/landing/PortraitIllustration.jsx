/**
 * Retrato ilustrado em cores chapadas, no lugar de uma foto real de perfil.
 * Não muda com o tema: é uma "foto".
 */
export default function PortraitIllustration({ className = '' }) {
  return (
    <svg
      viewBox="0 0 400 500"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <rect width="400" height="500" fill="#d6b6a2" />
      <rect x="236" y="36" width="128" height="196" rx="6" fill="#e7cfbe" />
      <rect x="296" y="36" width="6" height="196" fill="#d6b6a2" />
      <path d="M40 330C40 300 70 286 92 300L92 500L40 500Z" fill="#7d8f6f" />
      <path d="M128 250C122 175 160 140 200 140C244 140 282 172 274 250C270 300 282 345 300 380L100 380C118 345 132 300 128 250Z" fill="#2e1f1a" />
      <path d="M56 500C66 404 128 362 200 362C272 362 334 404 344 500Z" fill="#43574a" />
      <rect x="178" y="296" width="44" height="78" rx="20" fill="#a8735a" />
      <ellipse cx="200" cy="248" rx="60" ry="72" fill="#bf8a6d" />
      <path d="M138 238C140 182 170 158 204 158C240 158 266 182 264 234C240 202 202 190 170 197C156 206 146 222 138 238Z" fill="#2e1f1a" />
    </svg>
  );
}
