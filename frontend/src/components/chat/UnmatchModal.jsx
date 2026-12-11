import { useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import Portal from '../Portal';

const REASONS = [
  { value: 'no_chemistry', label: 'Não rolou química' },
  { value: 'no_reply', label: 'A conversa não andou' },
  { value: 'met_someone', label: 'Conheci alguém' },
  { value: 'uncomfortable', label: 'Me senti desconfortável' },
  { value: 'other', label: 'Outro motivo' },
];

const FAREWELL_MAX = 300;

/**
 * Encerrar o match com motivo (só para nós, opcional) e uma despedida
 * (opcional, a outra pessoa vê).
 */
export default function UnmatchModal({ partnerName, onCancel, onConfirm, busy }) {
  const [reason, setReason] = useState('');
  const [farewell, setFarewell] = useState('');

  return (
    <Portal><div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4 animate-fade-in">
      <div className="glass-strong rounded-2xl p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto animate-fade-in-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-6 h-6 text-red-400" />
            <h3 className="text-lg font-bold">Encerrar o match?</h3>
          </div>
          <button onClick={onCancel} className="back-button-intercept text-gray-500 hover:text-gray-100" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-gray-400 text-sm mb-5 leading-relaxed">
          Vocês dois ficam livres para conhecer outras pessoas e a conversa é encerrada.{' '}
          <strong className="text-gray-100">Não dá para desfazer.</strong>
        </p>

        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
          Por que você está saindo? <span className="normal-case font-normal">(opcional, só nós vemos)</span>
        </p>
        <div className="flex flex-wrap gap-2 mb-5">
          {REASONS.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setReason(reason === r.value ? '' : r.value)}
              className={`px-3 py-2 rounded-full text-sm border transition-colors ${
                reason === r.value
                  ? 'border-purple-400 bg-purple-500/15 text-gray-100'
                  : 'border-[rgba(139,92,246,0.2)] text-gray-400 hover:border-purple-400/50'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
          Despedida para {partnerName || 'seu match'} <span className="normal-case font-normal">(opcional)</span>
        </p>
        <textarea
          value={farewell}
          onChange={(e) => setFarewell(e.target.value.slice(0, FAREWELL_MAX))}
          placeholder="Ex.: Foi bom conversar com você. Boa sorte!"
          rows={3}
          className="input-field w-full !rounded-xl resize-none"
        />
        <p className="text-[11px] text-gray-500 text-right mt-1 mb-5">{farewell.length}/{FAREWELL_MAX}</p>

        <div className="flex gap-3">
          <button onClick={onCancel} className="btn-secondary flex-1 !py-3">
            <span>Continuar no match</span>
          </button>
          <button
            onClick={() => onConfirm({ reason, farewell: farewell.trim() })}
            disabled={busy}
            className="flex-1 py-3 rounded-full bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors disabled:opacity-50 flex items-center justify-center"
          >
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Encerrar'}
          </button>
        </div>
      </div>
    </div></Portal>
  );
}
