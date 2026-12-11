import { useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { safetyAPI, apiErrorMessage } from '../../services/api';
import Portal from '../Portal';

export const REPORT_REASONS = [
  { value: 'fake_profile', label: 'Perfil falso ou golpe' },
  { value: 'inappropriate_photos', label: 'Fotos inapropriadas' },
  { value: 'harassment', label: 'Assédio ou mensagens ofensivas' },
  { value: 'underage', label: 'Parece ser menor de idade' },
  { value: 'spam', label: 'Spam ou propaganda' },
  { value: 'offline_behavior', label: 'Comportamento ruim em um encontro' },
  { value: 'other', label: 'Outro motivo' },
];

/**
 * Denúncia de um perfil. Por padrão também bloqueia a pessoa (o servidor
 * encerra o match, se houver).
 */
export default function ReportModal({ userId, name, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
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

  return (
    <Portal><div className="fixed inset-0 z-[60] bg-black/70 flex items-end sm:items-center justify-center p-4 animate-fade-in">
      <form
        onSubmit={submit}
        className="glass-strong rounded-2xl p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto animate-fade-in-up"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Flag className="w-5 h-5 text-red-400" />
            <h3 className="text-lg font-bold">Denunciar {name || 'perfil'}</h3>
          </div>
          <button type="button" onClick={onClose} className="back-button-intercept text-gray-500 hover:text-gray-100" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-gray-400 mb-4">
          A denúncia é anônima: a pessoa não fica sabendo quem denunciou. Nossa equipe analisa cada caso.
        </p>

        <div className="space-y-2 mb-4" role="radiogroup" aria-label="Motivo">
          {REPORT_REASONS.map((r) => (
            <button
              type="button"
              key={r.value}
              role="radio"
              aria-checked={reason === r.value}
              onClick={() => setReason(r.value)}
              className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors ${
                reason === r.value
                  ? 'border-red-400 bg-red-500/10 text-gray-100'
                  : 'border-[rgba(139,92,246,0.2)] text-gray-300 hover:border-red-400/50'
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
          className="input-field w-full !rounded-xl mb-1 resize-none"
        />
        <p className="text-[11px] text-gray-500 text-right mb-3">{details.length}/1000</p>

        <label className="flex items-start gap-3 text-sm text-gray-300 mb-4 cursor-pointer">
          <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} className="mt-0.5 accent-purple-500" />
          <span>Bloquear também. Vocês deixam de se ver e o match atual, se houver, é encerrado.</span>
        </label>

        {error && <p className="text-sm text-red-400 mb-3">{error}</p>}

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-secondary flex-1 !py-3">
            <span>Cancelar</span>
          </button>
          <button
            type="submit"
            disabled={sending}
            className="flex-1 py-3 rounded-full bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors disabled:opacity-50 flex items-center justify-center"
          >
            {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Enviar denúncia'}
          </button>
        </div>
      </form>
    </div></Portal>
  );
}
