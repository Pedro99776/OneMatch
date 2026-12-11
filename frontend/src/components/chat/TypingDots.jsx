/** "Digitando…": três pontos em onda. A única animação que não para. */
export default function TypingDots() {
  return (
    <div className="flex justify-start mb-3 animate-msg-in" aria-live="polite" aria-label="Digitando">
      <div className="bg-surface-2 px-4 py-3.5 rounded-3xl rounded-bl-[4px] flex items-center gap-1.5">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-typing"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </div>
  );
}
