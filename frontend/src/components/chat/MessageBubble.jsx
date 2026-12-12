import { useRef, useState } from 'react';
import { AlertCircle, Clock, User } from 'lucide-react';
import '../../styles/chat.css';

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
 * - readBy: foto de quem leu, só na última mensagem minha que a pessoa leu.
 * - animate: mensagem que acabou de chegar entra subindo.
 */
export default function MessageBubble({
  msg, isMine, isFirstInGroup, isLastInGroup, myId, readBy = null, animate = false,
  onReact, onRetry, canReact, origin = null,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pressTimer = useRef(null);

  const reactions = msg.reactions || {};
  const myReaction = reactions[String(myId)] ?? reactions[myId] ?? null;
  const reactionList = Object.values(reactions).filter(Boolean);
  const isConfirmed = typeof msg.id === 'number';
  const enter = animate ? 'animate-msg-in' : '';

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
      <div className={`flex justify-center my-4 ${enter}`}>
        <div className="max-w-[85%] text-center px-5 py-4 rounded-2xl bg-surface-2">
          <p className="text-xs font-semibold text-gray-400 mb-1">
            {isMine ? 'Sua despedida' : 'Mensagem de despedida'}
          </p>
          <p className="font-heading text-base text-gray-100 whitespace-pre-wrap break-words">{msg.content}</p>
        </div>
      </div>
    );
  }

  const isLikeComment = msg.kind === 'like_comment';

  const shape = isMine
    ? `${isFirstInGroup ? 'rounded-t-3xl' : 'rounded-t-[4px]'} rounded-bl-3xl rounded-br-[4px]`
    : `${isFirstInGroup ? 'rounded-t-3xl' : 'rounded-t-[4px]'} rounded-br-3xl rounded-bl-[4px]`;

  const colors = isMine ? 'bg-act-500 text-white' : 'bg-surface-2 text-gray-100';
  // Comentário da curtida é a primeira fala da conversa: vai na fonte das coisas humanas
  const type = isLikeComment ? 'font-heading text-base leading-snug' : 'text-sm leading-relaxed';

  return (
    <div className={`flex ${isMine ? 'justify-end' : 'justify-start'} ${isLastInGroup || reactionList.length || readBy ? 'mb-3' : 'mb-0.5'} ${enter}`}>
      <div className={`relative ${isLikeComment ? 'max-w-[85%]' : 'max-w-[78%]'} flex flex-col ${isMine ? 'items-end' : 'items-start'} ${msg.status === 'pending' ? 'opacity-60' : ''}`}>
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
          className={`${isLikeComment ? 'px-4 pt-3 pb-3.5' : 'px-4 py-2.5'} select-text whitespace-pre-wrap break-words ${type} ${shape} ${colors} ${
            msg.status === 'failed' ? 'ring-2 ring-red-500/70 cursor-pointer' : ''
          }`}
        >
          {/* Comentário da curtida: o que foi curtido vem dentro do mesmo balão */}
          {isLikeComment && origin}
          {msg.content}
        </div>

        {reactionList.length > 0 && (
          <button
            type="button"
            onClick={openPicker}
            className={`-mt-2 ${isMine ? 'mr-2' : 'ml-2'} px-2 py-0.5 rounded-full text-xs bg-surface border border-line/15 z-[1]`}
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
            {msg.status === 'pending' && <Clock className="w-3 h-3 text-gray-500" aria-label="Enviando" />}
            <span className="text-[11px] text-gray-500 tabular-nums">{formatTime(msg.created_at)}</span>
          </div>
        )}

        {readBy && (
          <span className="mt-1 w-4 h-4 rounded-full overflow-hidden bg-surface-2 flex items-center justify-center" title="Lida">
            {readBy.photo ? (
              <img src={readBy.photo} alt={`Lida por ${readBy.name || 'seu match'}`} className="w-full h-full object-cover" />
            ) : (
              <User className="w-2.5 h-2.5 text-gray-400" aria-label={`Lida por ${readBy.name || 'seu match'}`} />
            )}
          </span>
        )}

        {pickerOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setPickerOpen(false)} />
            <div
              className={`chat-pop absolute bottom-full mb-2 ${isMine ? 'right-0' : 'left-0'} z-50 flex gap-1 px-2 py-1.5 rounded-full bg-surface border border-line/15 shadow-soft`}
              role="menu"
              aria-label="Escolher reação"
            >
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  role="menuitem"
                  onClick={() => choose(emoji)}
                  className={`w-9 h-9 text-xl rounded-full flex items-center justify-center transition-transform hover:scale-110 active:scale-95 motion-reduce:transition-none ${
                    myReaction === emoji ? 'bg-act-500/15' : ''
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
