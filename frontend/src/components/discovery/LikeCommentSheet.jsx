import { useEffect, useRef, useState } from 'react';
import { Check, Heart } from 'lucide-react';
import Sheet from '../ui/Sheet';
import { haptic } from '../../services/haptics';

const MAX = 300;
// Tempo para o check aparecer antes de a janela fechar
const SENT_MS = 320;

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Curtir uma foto ou resposta específica com um comentário. Se virar match,
 * o comentário abre a conversa.
 * target: { kind: 'prompt'|'photo', id, question?, answer?, image? }
 * `open` controla a janela (a saída anima antes de desmontar).
 */
export default function LikeCommentSheet({ open = true, target, name, onCancel, onSend }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const textareaRef = useRef(null);
  const timer = useRef(null);
  // Enquanto fecha, continua mostrando o que estava aberto
  const last = useRef({ target, name });
  if (target) last.current = { target, name };
  const shown = last.current.target;
  const shownName = last.current.name;

  useEffect(() => {
    if (!open) return undefined;
    setText('');
    setSent(false);
    // Foco no campo depois que a janela termina de subir
    const t = setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), prefersReducedMotion() ? 0 : 280);
    return () => clearTimeout(t);
  }, [open, target?.kind, target?.id]);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!shown) return null;

  const send = () => {
    if (sent) return;
    setSent(true);
    haptic.medium();
    const comment = {
      text: text.trim(),
      target: `${shown.kind}:${shown.id}`,
      // Só para a tela do match mostrar o que foi curtido (não vai para a API)
      answer: shown.kind === 'prompt' ? shown.answer : undefined,
      image: shown.kind === 'photo' ? shown.image : undefined,
    };
    timer.current = setTimeout(() => onSend(comment), prefersReducedMotion() ? 0 : SENT_MS);
  };

  const footer = (
    <button
      type="button"
      onClick={send}
      disabled={sent}
      className="w-full btn-primary !py-3.5 disabled:!opacity-100"
      aria-live="polite"
    >
      <span className="flex items-center justify-center gap-2">
        {sent ? (
          <><Check className="w-5 h-5 animate-fade-swap" strokeWidth={2.75} /> Enviado</>
        ) : (
          <><Heart className="w-5 h-5 fill-white" strokeWidth={0} /> {text.trim() ? 'Enviar like com comentário' : 'Enviar like'}</>
        )}
      </span>
    </button>
  );

  return (
    <Sheet open={open} onClose={() => { if (!sent) onCancel(); }} title="Curtir e comentar" footer={footer}>
      {shown.kind === 'prompt' ? (
        <figure className="rounded-2xl bg-soft px-4 py-3.5 mb-4">
          <figcaption className="text-xs font-semibold text-gray-400 mb-1">{shown.question}</figcaption>
          <blockquote className="font-heading italic text-lg text-gray-100 leading-snug line-clamp-4">{shown.answer}</blockquote>
        </figure>
      ) : (
        <div className="flex items-center gap-3 mb-4">
          <img src={shown.image} alt="" className="w-16 h-20 rounded-field object-cover flex-shrink-0" />
          <p className="text-sm text-gray-400">Você está curtindo esta foto de {shownName}.</p>
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX))}
        rows={3}
        disabled={sent}
        aria-label="Comentário"
        placeholder={shown.kind === 'prompt' ? 'Comente a resposta (opcional)' : 'Diga algo sobre a foto (opcional)'}
        className="input-field w-full resize-none"
      />
      <div className="flex items-start justify-between gap-3 mt-1.5 mb-1">
        <p className="text-xs text-gray-500">Se der match, seu comentário abre a conversa.</p>
        <p className="text-xs text-gray-500 tabular-nums">{text.length}/{MAX}</p>
      </div>
    </Sheet>
  );
}
