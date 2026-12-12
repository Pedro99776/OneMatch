import { useState } from 'react';
import { MessagesSquare, ChevronRight, X } from 'lucide-react';
import Sheet from '../ui/Sheet';

const ANSWER_MAX = 280;

function hoursLeft(deadline, now) {
  const ms = new Date(deadline).getTime() - now;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600000);
  return h >= 1 ? `${h}h` : `${Math.max(1, Math.floor(ms / 60000))} min`;
}

/**
 * Pergunta a dois: faixa fina abaixo do cabeçalho do chat, que abre uma janela.
 * As respostas só aparecem quando os dois responderam (o servidor só manda a
 * resposta da outra pessoa nessa hora).
 */
export default function PairQuestion({ state, partnerName, now, onAnswer, onDismiss }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!state) return null;

  const name = partnerName || 'Seu match';
  const left = hoursLeft(state.deadline, now);
  let line;
  if (state.revealed) line = 'As respostas chegaram. Toque para ver.';
  else if (state.my_answer) line = `Você respondeu. Falta ${name}.`;
  else if (state.they_answered) line = `${name} já respondeu. Responda para ver.`;
  else line = state.question;

  const send = async (e) => {
    e?.preventDefault();
    const answer = text.trim();
    if (!answer || busy) return;
    setBusy(true);
    setError('');
    try {
      await onAnswer(answer);
      setText('');
    } catch (err) {
      setError(err?.message || 'Não deu para enviar. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  const canAnswer = !state.my_answer;
  const footer = canAnswer ? (
    <button type="submit" form="pair-question" disabled={!text.trim() || busy} className="btn-primary w-full !py-3">
      <span>{busy ? 'Enviando…' : 'Responder'}</span>
    </button>
  ) : null;

  return (
    <>
      <div className="flex items-center gap-2 pl-4 pr-2 py-2 bg-surface-sunken border-b border-line/10 flex-shrink-0">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex-1 min-w-0 flex items-center gap-3 text-left"
          aria-label="Abrir pergunta a dois"
        >
          <span className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
            state.revealed || state.they_answered ? 'bg-act-500 text-white' : 'bg-act-500/15 text-act-400'
          }`}
          >
            <MessagesSquare className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-act-400">
              Pergunta a dois{!state.revealed && left ? ` · fecha em ${left}` : ''}
            </span>
            <span className="block text-[13px] text-gray-200 truncate">{line}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-gray-500 flex-shrink-0" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="p-2 rounded-full text-gray-500 hover:text-gray-200 hover:bg-fg/5 transition-colors"
          aria-label="Esconder pergunta a dois"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Pergunta a dois" maxWidth={480} footer={footer}>
        <p className="font-heading text-xl leading-snug text-gray-100 mb-2">{state.question}</p>
        <p className="text-sm text-gray-400 leading-relaxed mb-5">
          {state.revealed
            ? 'Vocês dois responderam. Bom assunto para continuar a conversa.'
            : `A resposta de ${name} só aparece quando vocês dois responderem.`}
        </p>

        {state.my_answer && (
          <div className="mb-3">
            <p className="text-xs font-semibold text-gray-400 mb-1.5">Sua resposta</p>
            <p className="px-4 py-3 rounded-2xl bg-act-500 text-white text-sm leading-relaxed whitespace-pre-wrap break-words">{state.my_answer}</p>
          </div>
        )}
        {state.revealed ? (
          <div>
            <p className="text-xs font-semibold text-gray-400 mb-1.5">Resposta de {name}</p>
            <p className="px-4 py-3 rounded-2xl bg-surface-2 text-gray-100 text-sm leading-relaxed whitespace-pre-wrap break-words">{state.their_answer}</p>
          </div>
        ) : state.my_answer ? (
          <p className="text-sm text-gray-400">
            {name} ainda não respondeu. Você recebe um aviso quando as respostas forem reveladas.
          </p>
        ) : (
          <form id="pair-question" onSubmit={send}>
            {state.they_answered && (
              <p className="text-xs font-semibold text-act-400 mb-2">{name} já respondeu.</p>
            )}
            <label htmlFor="pair-answer" className="sr-only">Sua resposta</label>
            <textarea
              id="pair-answer"
              value={text}
              onChange={(e) => { setText(e.target.value.slice(0, ANSWER_MAX)); setError(''); }}
              rows={3}
              placeholder="Sua resposta"
              className="input-field w-full resize-none"
            />
            <p className="text-[11px] text-gray-500 text-right mt-1 tabular-nums">{text.length}/{ANSWER_MAX}</p>
            {error && <p role="alert" className="text-sm text-red-400 mt-1">{error}</p>}
          </form>
        )}
      </Sheet>
    </>
  );
}
