import PortraitIllustration from './PortraitIllustration';

/**
 * Tela de conversa de exemplo: o Explorar pausado e a conversa que começou
 * por uma resposta curtida.
 */
export default function ChatPreview({ className = '' }) {
  return (
    <div
      className={`rounded-card overflow-hidden bg-surface border border-line/10 shadow-soft ${className}`}
      aria-hidden="true"
    >
      <div className="flex items-center gap-3 px-4 py-3 border-b border-line/10">
        <span className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0">
          <PortraitIllustration className="w-full h-full" />
        </span>
        <div className="min-w-0">
          <p className="font-heading text-lg leading-tight text-gray-100">Marina</p>
          <p className="text-xs text-gray-400 tabular-nums">Online agora</p>
        </div>
      </div>

      <p className="px-4 py-2.5 bg-soft text-sm text-gray-200">
        Explorar pausado. Você está conversando com Marina.
      </p>

      <div className="p-4 space-y-2">
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl border border-line/10 bg-surface-2 px-3.5 py-2.5">
            <p className="text-xs font-semibold text-gray-400">Você curtiu a resposta</p>
            <p className="mt-0.5 font-heading italic text-sm text-gray-200">
              Feira cedo, almoço demorado e um filme que eu já vi três vezes.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <p className="max-w-[85%] rounded-3xl rounded-br-[4px] bg-act-500 text-white text-sm px-4 py-2.5">
            Qual é o filme que você já viu três vezes?
          </p>
        </div>
        <div className="flex justify-start">
          <p className="max-w-[85%] rounded-3xl rounded-bl-[4px] bg-surface-2 text-gray-100 text-sm px-4 py-2.5">
            Antes do Pôr do Sol. Toda vez eu acho que vai terminar diferente.
          </p>
        </div>
      </div>
    </div>
  );
}
