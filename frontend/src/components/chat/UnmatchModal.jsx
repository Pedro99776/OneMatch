import { useState } from 'react';
import Sheet from '../ui/Sheet';
import { haptic } from '../../services/haptics';

const REASONS = [
  { value: 'no_chemistry', label: 'Não rolou química' },
  { value: 'no_reply', label: 'A conversa não andou' },
  { value: 'met_someone', label: 'Conheci alguém' },
  { value: 'uncomfortable', label: 'Me senti desconfortável' },
  { value: 'other', label: 'Outro motivo' },
];

const FAREWELL_MAX = 300;

/**
 * Encerrar o match com calma: um resumo do que vocês viveram, motivo
 * (opcional, só nós vemos) e uma despedida (opcional, a outra pessoa vê).
 * Duas saídas: só encerrar, ou encerrar e pausar o próprio perfil.
 * `busy`: null, 'end' ou 'pause' (qual botão está esperando).
 */
export default function UnmatchModal({ open, partnerName, summary, onCancel, onConfirm, busy }) {
  const [reason, setReason] = useState('');
  const [farewell, setFarewell] = useState('');

  const confirm = (pause) => {
    if (busy) return;
    haptic.warning();
    onConfirm({ reason, farewell: farewell.trim(), pause });
  };

  const footer = (
    <div className="space-y-2">
      <div className="flex gap-3">
        <button type="button" onClick={onCancel} className="btn-secondary flex-1 !py-3">
          <span>Continuar</span>
        </button>
        <button
          type="button"
          onClick={() => confirm(false)}
          disabled={!!busy}
          className="flex-1 min-h-[48px] py-3 rounded-full bg-gray-100 text-canvas font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center"
        >
          {busy === 'end' ? 'Encerrando…' : 'Encerrar'}
        </button>
      </div>
      <button
        type="button"
        onClick={() => confirm(true)}
        disabled={!!busy}
        className="w-full py-2.5 text-sm font-semibold text-gray-400 hover:text-gray-100 transition-colors disabled:opacity-50 flex items-center justify-center"
      >
        {busy === 'pause' ? 'Encerrando e pausando…' : 'Encerrar e pausar meu perfil por uns dias'}
      </button>
    </div>
  );

  return (
    <Sheet open={open} onClose={onCancel} title="Encerrar o match?" maxWidth={520} footer={footer}>
      {summary && (
        <p className="font-heading text-lg leading-snug text-gray-100 mb-2">{summary}</p>
      )}
      <p className="text-sm text-gray-400 leading-relaxed mb-6">
        Vocês voltam ao Explorar e não se veem lá por 90 dias.
      </p>

      <p className="text-sm font-semibold text-gray-400 mb-2">
        Por que você está saindo? <span className="font-normal text-gray-500">Opcional, só nós vemos.</span>
      </p>
      <div className="flex flex-wrap gap-2 mb-6">
        {REASONS.map((r) => (
          <button
            key={r.value}
            type="button"
            onClick={() => setReason(reason === r.value ? '' : r.value)}
            aria-pressed={reason === r.value}
            className={`px-3.5 py-2 rounded-full text-sm border transition-colors ${
              reason === r.value
                ? 'border-gray-100 bg-gray-100 text-canvas'
                : 'border-line/15 text-gray-300 hover:bg-fg/5'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <label htmlFor="unmatch-farewell" className="block text-sm font-semibold text-gray-400 mb-2">
        Despedida para {partnerName || 'seu match'} <span className="font-normal text-gray-500">Opcional.</span>
      </label>
      <textarea
        id="unmatch-farewell"
        value={farewell}
        onChange={(e) => setFarewell(e.target.value.slice(0, FAREWELL_MAX))}
        placeholder="Ex.: Foi bom conversar com você. Boa sorte!"
        rows={3}
        className="input-field w-full resize-none"
      />
      <p className="text-[11px] text-gray-500 text-right mt-1 tabular-nums">{farewell.length}/{FAREWELL_MAX}</p>
    </Sheet>
  );
}
