import '../../styles/chat.css';

const URGENT_MS = 12 * 3600000;

/**
 * Anel fino em volta da foto do match: quanto falta do prazo da primeira
 * mensagem. Vira framboesa nas últimas 12 horas.
 * `size` é o lado do anel em px; a foto fica dentro dele.
 */
export default function DeadlineRing({ remainingMs, totalMs, size = 48, children }) {
  const stroke = 2;
  const r = (size - stroke) / 2;
  const fraction = Math.min(1, Math.max(0, totalMs > 0 ? remainingMs / totalMs : 0));
  const urgent = remainingMs < URGENT_MS;

  return (
    <div className="relative flex-shrink-0 flex items-center justify-center" style={{ width: size, height: size }}>
      <svg
        className="absolute inset-0 -rotate-90"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
      >
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-line/15" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray={`${fraction} 1`}
          className={`chat-ring-progress ${urgent ? 'stroke-act-500' : 'stroke-fg'}`}
        />
      </svg>
      {children}
    </div>
  );
}
