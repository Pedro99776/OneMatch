import { useRef, useState } from 'react';
import { Check, CheckCheck, Loader2, AlertCircle, Heart } from 'lucide-react';

export const REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
const LONG_PRESS_MS = 450;

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d)) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Uma mensagem do chat.
 * - Segurar (celular) ou clicar com o botão direito/duplo clique (computador)
 *   abre as reações. Tocar na mesma reação de novo remove.
 * - status: 'pending' (enviando), 'failed' (toque para reenviar) ou undefined.
 */
export default function MessageBubble({
  msg, isMine, isFirstInGroup, isLastInGroup, wasRead, myId,
  contextLabel, onReact, onRetry, canReact,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pressTimer = useRef(null);

  const reactions = msg.reactions || {};
  const myReaction = reactions[String(myId)] ?? reactions[myId] ?? null;
  const reactionList = Object.values(reactions).filter(Boolean);
  const isConfirmed = typeof msg.id === 'number';

  const openPicker = () => {
    if (canReact && isConfirmed) setPickerOpen(true);
  };
  const startPress = () => {
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(openPicker, LONG_PRESS_MS);
  };
  const cancelPress = () => clearTimeout(pressTimer.current);

  const choose = (emoji) => {
    setPickerOpen(false);
    onReact?.(msg.id, myReaction === emoji ? null : emoji);
  };

  // Despedida: aparece como um aviso no centro da conversa
  if (msg.kind === 'farewell') {
    return (
      <div className="flex justify-center my-4 animate-fade-in">
        <div className="max-w-[85%] text-center px-5 py-4 rounded-2xl border border-[rgba(139,92,246,0.2)] bg-white/5">
          <p className="text-[11px] uppercase tracking-wide text-gray-500 mb-1">
            {isMine ? 'Sua despedida' : 'Mensagem de despedida'}
          </p>
          <p className="text-sm text-gray-200 whitespace-pre-wrap break-words">{msg.content}</p>
        </div>
      </div>
    );
  }

  const shape = isMine
    ? `${isFirstInGroup ? 'rounded-t-3xl' : 'rounded-t-[4px]'} rounded-bl-3xl rounded-br-[4px]`
    : `${isFirstInGroup ? 'rounded-t-3xl' : 'rounded-t-[4px]'} rounded-br-3xl rounded-bl-[4px]`;

  const colors = isMine
    ? 'bg-gradient-to-br from-purple-600 to-pink-600 text-white shadow-[0_4px_16px_rgba(168,85,247,0.3)]'
    : 'bg-white/5 backdrop-blur-md border border-white/5 text-gray-100 shadow-[0_4px_16px_rgba(0,0,0,0.2)]';

  return (
    <div className={`flex ${isMine ? 'justify-end' : 'justify-start'} ${isLastInGroup || reactionList.length ? 'mb-3' : 'mb-0.5'} animate-fade-in`}>
      <div className={`relative max-w-[78%] flex flex-col ${isMine ? 'items-end' : 'items-start'} ${msg.status === 'pending' ? 'opacity-60' : ''}`}>
        {msg.kind === 'like_comment' && (
          <span className="flex items-center gap-1 text-[11px] text-pink-400 mb-1 px-1">
            <Heart className="w-3 h-3 fill-current" />
            {contextLabel || 'Comentário no like'}
          </span>
        )}

        <div
          role="button"
          tabIndex={0}
          aria-label="Mensagem. Segure para reagir."
          onTouchStart={startPress}
          onTouchEnd={cancelPress}
          onTouchMove={cancelPress}
          onContextMenu={(e) => { e.preventDefault(); openPicker(); }}
          onDoubleClick={openPicker}
          onClick={() => msg.status === 'failed' && onRetry?.(msg)}
          className={`px-5 py-3 text-sm leading-relaxed select-text whitespace-pre-wrap break-words ${shape} ${colors} ${
            msg.status === 'failed' ? 'ring-2 ring-red-500/70 cursor-pointer' : ''
          }`}
        >
          {msg.content}
        </div>

        {reactionList.length > 0 && (
          <button
            type="button"
            onClick={openPicker}
            className={`-mt-2 ${isMine ? 'mr-2' : 'ml-2'} px-2 py-0.5 rounded-full text-xs bg-[#1a1a2e] border border-[rgba(139,92,246,0.2)] shadow z-[1]`}
            aria-label="Reações"
          >
            {reactionList.join(' ')}
          </button>
        )}

        {msg.status === 'failed' && (
          <span className="flex items-center gap-1 text-[11px] text-red-400 mt-1">
            <AlertCircle className="w-3 h-3" /> Não enviada. Toque para tentar de novo.
          </span>
        )}

        {isLastInGroup && msg.status !== 'failed' && (
          <div className={`flex items-center gap-1.5 mt-1 ${isMine ? 'flex-row-reverse' : ''}`}>
            {msg.status === 'pending' && <Loader2 className="w-3 h-3 animate-spin text-purple-400" />}
            <span className="text-[11px] text-gray-500">{formatTime(msg.created_at)}</span>
            {isMine && !msg.status && (
              wasRead
                ? <CheckCheck className="w-3.5 h-3.5 text-purple-400" aria-label="Lida" />
                : <Check className="w-3.5 h-3.5 text-gray-500" aria-label="Enviada" />
            )}
          </div>
        )}

        {pickerOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setPickerOpen(false)} />
            <div
              className={`absolute bottom-full mb-2 ${isMine ? 'right-0' : 'left-0'} z-50 flex gap-1 px-2 py-1.5 rounded-full glass-strong shadow-xl animate-fade-in`}
              role="menu"
              aria-label="Escolher reação"
            >
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  role="menuitem"
                  onClick={() => choose(emoji)}
                  className={`w-9 h-9 text-xl rounded-full flex items-center justify-center transition-transform hover:scale-125 ${
                    myReaction === emoji ? 'bg-purple-500/30' : ''
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
