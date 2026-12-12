import { useEffect, useState } from 'react';
import Sheet from '../ui/Sheet';
import { AREA_MAX, PLACE_MAX, defaultDateFields, validateDateFields } from '../../services/dates';

/**
 * "Propor encontro": lugar, dia e hora.
 * - initial: campos já preenchidos (vindo de "Outro horário" ou de um envio que falhou).
 * - onDecline: só quando abre por "Outro horário": recusar sem propor outro.
 */
export default function DateComposer({ open, onClose, onSubmit, initial = null, partnerName, onDecline = null }) {
  const [fields, setFields] = useState(() => ({ place: '', area: '', ...defaultDateFields() }));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setFields({ place: '', area: '', ...defaultDateFields(), ...(initial || {}) });
    setError('');
  }, [open, initial]);

  const set = (key) => (e) => {
    setFields((f) => ({ ...f, [key]: e.target.value }));
    setError('');
  };

  const submit = (e) => {
    e?.preventDefault();
    const result = validateDateFields(fields);
    if (result.error) {
      setError(result.error);
      return;
    }
    onSubmit(result.data, fields);
  };

  const footer = (
    <div className="space-y-2">
      <button type="submit" form="date-composer" className="btn-primary w-full !py-3">
        <span>Enviar proposta</span>
      </button>
      {onDecline && (
        <button
          type="button"
          onClick={onDecline}
          className="w-full py-2.5 text-sm font-semibold text-gray-400 hover:text-gray-100 transition-colors"
        >
          Só recusar, sem propor outro
        </button>
      )}
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title={onDecline ? 'Propor outro horário' : 'Propor encontro'} maxWidth={480} footer={footer}>
      <form id="date-composer" onSubmit={submit} noValidate>
        <p className="text-sm text-gray-400 leading-relaxed mb-5">
          {partnerName || 'Seu match'} recebe um card na conversa e responde com um toque.
        </p>

        <label htmlFor="date-place" className="block text-sm font-semibold text-gray-400 mb-2">Lugar</label>
        <input
          id="date-place"
          value={fields.place}
          onChange={set('place')}
          maxLength={PLACE_MAX}
          placeholder="Ex.: Café no sebo do Borges"
          className="input-field w-full mb-4"
          autoComplete="off"
        />

        <label htmlFor="date-area" className="block text-sm font-semibold text-gray-400 mb-2">
          Endereço ou bairro <span className="font-normal text-gray-500">Opcional.</span>
        </label>
        <input
          id="date-area"
          value={fields.area}
          onChange={set('area')}
          maxLength={AREA_MAX}
          placeholder="Ex.: Pinheiros, São Paulo"
          className="input-field w-full mb-4"
          autoComplete="off"
        />

        <div className="flex gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="date-day" className="block text-sm font-semibold text-gray-400 mb-2">Dia</label>
            <input id="date-day" type="date" value={fields.day} onChange={set('day')} className="input-field w-full" />
          </div>
          <div className="w-[38%]">
            <label htmlFor="date-time" className="block text-sm font-semibold text-gray-400 mb-2">Hora</label>
            <input id="date-time" type="time" value={fields.time} onChange={set('time')} className="input-field w-full" />
          </div>
        </div>

        {error && <p role="alert" className="text-sm text-red-400 mt-3">{error}</p>}
        <p className="text-xs text-gray-500 leading-relaxed mt-4">
          Prefira um lugar público no primeiro encontro. Depois de combinado, dá para avisar alguém de confiança.
        </p>
      </form>
    </Sheet>
  );
}
