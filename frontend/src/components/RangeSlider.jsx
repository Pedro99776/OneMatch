/** Controle deslizante com a trilha preenchida até o valor (estilo .custom-range). */
export default function RangeSlider({ value, min, max, onChange, name, className = '', style, ...props }) {
  const lo = Number(min) || 0;
  const hi = Number(max) || 100;
  const raw = hi > lo ? ((Number(value) - lo) / (hi - lo)) * 100 : 0;
  const fill = Number.isFinite(raw) ? raw : 0;
  return (
    <input
      type="range"
      name={name}
      min={min}
      max={max}
      value={value}
      onChange={onChange}
      className={`custom-range ${className}`}
      style={{ '--range-fill': `${Math.min(100, Math.max(0, fill))}%`, ...style }}
      {...props}
    />
  );
}
