/**
 * Likes do dia em bolinhas: cheias = os que ainda restam.
 */
export default function LikeDots({ remaining, total = 10, className = '' }) {
  const left = Math.max(0, Math.min(total, remaining));
  const label = left === 1 ? '1 like restante hoje' : `${left} likes restantes hoje`;
  return (
    <div className={`flex items-center justify-center gap-1.5 ${className}`} role="img" aria-label={label} title={label}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${i < left ? 'bg-act-500' : 'bg-fg/15'}`}
        />
      ))}
    </div>
  );
}
