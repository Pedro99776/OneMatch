import { useState } from 'react';
import { Heart, X } from 'lucide-react';
import Portal from '../Portal';

const MAX = 300;

/**
 * Curtir uma foto ou resposta específica com um comentário. Se virar match,
 * o comentário abre a conversa.
 * target: { kind: 'prompt'|'photo', id, question?, answer?, image? }
 */
export default function LikeCommentSheet({ target, name, onCancel, onSend }) {
  const [text, setText] = useState('');

  return (
    <Portal><div
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex flex-col justify-end animate-fade-in"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="bg-canvas rounded-t-3xl w-full max-w-[600px] mx-auto border-t border-[rgba(139,92,246,0.2)] p-6" style={{ paddingBottom: 'calc(var(--sab) + 20px)' }}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold font-heading">Curtir e comentar</h3>
          <button onClick={onCancel} className="back-button-intercept text-gray-500 hover:text-gray-100" aria-label="Fechar">
            <X className="w-6 h-6" />
          </button>
        </div>

        {target.kind === 'prompt' ? (
          <div className="bg-surface-2 rounded-2xl p-4 mb-4 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1.5 h-full bg-purple-500" />
            <p className="text-xs font-semibold text-purple-400 mb-1">{target.question}</p>
            <p className="text-base text-gray-100 font-heading leading-snug line-clamp-3">{target.answer}</p>
          </div>
        ) : (
          <div className="flex items-center gap-3 mb-4">
            <img src={target.image} alt="" className="w-16 h-20 rounded-xl object-cover" />
            <p className="text-sm text-gray-400">Você está curtindo esta foto de {name}.</p>
          </div>
        )}

        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX))}
          rows={3}
          placeholder={target.kind === 'prompt' ? 'Comente a resposta (opcional)...' : 'Diga algo sobre a foto (opcional)...'}
          className="input-field w-full !rounded-xl resize-none"
        />
        <div className="flex items-center justify-between mt-1 mb-4">
          <p className="text-[11px] text-gray-500">Se vocês derem match, o comentário abre a conversa.</p>
          <p className="text-[11px] text-gray-500">{text.length}/{MAX}</p>
        </div>

        <button
          onClick={() => onSend({ text: text.trim(), target: `${target.kind}:${target.id}` })}
          className="w-full btn-primary !py-3.5"
        >
          <span className="flex items-center justify-center gap-2">
            <Heart className="w-5 h-5 fill-white" /> {text.trim() ? 'Enviar like com comentário' : 'Enviar like'}
          </span>
        </button>
      </div>
    </div></Portal>
  );
}
