import { useRef, useState } from 'react';
import { safetyAPI, apiErrorMessage } from '../../services/api';
import Sheet from '../ui/Sheet';

export const REPORT_REASONS = [
  { value: 'fake_profile', label: 'Perfil falso ou golpe' },
  { value: 'inappropriate_photos', label: 'Fotos inapropriadas' },
  { value: 'harassment', label: 'Assédio ou mensagens ofensivas' },
  { value: 'underage', label: 'Parece ser menor de idade' },
  { value: 'spam', label: 'Spam ou propaganda' },
  { value: 'offline_behavior', label: 'Comportamento ruim em um encontro' },
  { value: 'other', label: 'Outro motivo' },
];

// Tempo da saída da janela antes de avisar quem abriu
const CLOSE_MS = 200;

/**
 * Denúncia de um perfil. Por padrão também bloqueia a pessoa (o servidor
 * encerra o match, se houver).
 */
export default function ReportModal({ userId, name, onClose, onDone }) {
  const [open, setOpen] = useState(true);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const closeTimer = useRef(null);

  const close = () => {
    if (!open) return;
    setOpen(false);
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => onClose?.(), CLOSE_MS);
  };

  const submit = async (e) => {
    e?.preventDefault();
    if (!reason) {
      setError('Escolha um motivo.');
      return;
    }
    setSending(true);
    setError('');
    try {
      await safetyAPI.report({ user_id: userId, reason, details: details.trim(), block });
      onDone?.({ blocked: block });
    } catch (err) {
      setError(apiErrorMessage(err));
      setSending(false);
    }
  };

  const footer = (
    <div className="flex gap-3">
      <button type="button" onClick={close} className="btn-secondary flex-1 !py-3">
        <span>Cancelar</span>
      </button>
      <button
        type="submit"
        form="report-form"
        disabled={sending}
        className="flex-1 min-h-[48px] py-3 rounded-full bg-gray-100 text-canvas font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center"
      >
        {sending ? 'Enviando…' : 'Enviar denúncia'}
      </button>
    </div>
  );

  return (
    <Sheet open={open} onClose={close} title={`Denunciar ${name || 'perfil'}`} maxWidth={520} footer={footer}>
      <form id="report-form" onSubmit={submit}>
        <p className="text-sm text-gray-400 leading-relaxed mb-4">
          A denúncia é anônima: a pessoa não fica sabendo quem denunciou. Nossa equipe analisa cada caso.
        </p>

        <div className="space-y-2 mb-4" role="radiogroup" aria-label="Motivo">
          {REPORT_REASONS.map((r) => (
            <button
              type="button"
              key={r.value}
              role="radio"
              aria-checked={reason === r.value}
              onClick={() => { setReason(r.value); setError(''); }}
              className={`w-full text-left px-4 py-3 rounded-field border text-sm transition-colors ${
                reason === r.value
                  ? 'border-gray-100 bg-fg/5 text-gray-100 font-semibold'
                  : 'border-line/15 text-gray-300 hover:bg-fg/5'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value.slice(0, 1000))}
          placeholder="Conte o que aconteceu (opcional)"
          rows={3}
          className="input-field w-full mb-1 resize-none"
          aria-label="Detalhes"
        />
        <p className="text-[11px] text-gray-500 text-right mb-3 tabular-nums">{details.length}/1000</p>

        <label className="flex items-start gap-3 text-sm text-gray-300 mb-2 cursor-pointer">
          <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} className="mt-0.5 accent-act-500" />
          <span>Bloquear também. Vocês deixam de se ver e o match atual, se houver, é encerrado.</span>
        </label>

        {error && <p className="text-sm text-red-400 mt-3" role="alert">{error}</p>}
      </form>
    </Sheet>
  );
}
