import { CalendarDays, Check, Clock, MapPin, ShieldCheck, Copy } from 'lucide-react';
import { canShareNatively, formatWhen } from '../../services/dates';

/**
 * Card do encontro proposto na conversa.
 *
 * - Para quem recebe: "Topo" e "Outro horário".
 * - Para quem propôs: aguardando resposta, com "Cancelar proposta".
 * - Combinado: selo verde e, logo abaixo, "Avisar alguém de confiança".
 */
export default function DateCard({
  msg, isMine, otherName, now = Date.now(), busy = false,
  onAccept, onOtherTime, onCancel, onWarn, animate = false,
}) {
  const date = msg.date;
  if (!date) return null;
  const pending = msg.status === 'pending' || typeof msg.id !== 'number';
  const passed = new Date(date.starts_at).getTime() <= now;
  const status = date.status === 'pending' && passed ? 'passed' : date.status;
  const faded = ['replaced', 'cancelled', 'declined', 'passed'].includes(status);

  let header = isMine ? 'Você propôs um encontro' : `${otherName} propôs um encontro`;
  if (status === 'accepted') header = 'Encontro combinado';

  return (
    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-2 mb-3 ${animate ? 'animate-msg-in' : ''}`}>
      <article
        className={`w-[86%] max-w-[360px] rounded-[20px] border border-line/15 bg-canvas shadow-soft overflow-hidden transition-opacity ${
          faded || pending ? 'opacity-60' : ''
        }`}
        aria-label={`Proposta de encontro: ${date.place}`}
      >
        <p className="flex items-center gap-1.5 px-4 pt-3 pb-1 text-xs text-gray-400">
          <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" /> {header}
        </p>
        <h3 className={`font-heading text-[19px] font-semibold leading-tight px-4 pb-1.5 text-gray-100 ${
          status === 'replaced' || status === 'cancelled' ? 'line-through decoration-gray-500' : ''
        }`}
        >
          {date.place}
        </h3>
        <p className="flex items-center gap-2 px-4 py-0.5 text-[13px] text-gray-200">
          <Clock className="w-[15px] h-[15px] text-gray-400 flex-shrink-0" aria-hidden="true" /> {formatWhen(date.starts_at)}
        </p>
        {date.area && (
          <p className="flex items-center gap-2 px-4 py-0.5 text-[13px] text-gray-200">
            <MapPin className="w-[15px] h-[15px] text-gray-400 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{date.area}</span>
          </p>
        )}

        <div className="px-4 pt-2.5 pb-3.5">
          {status === 'pending' && !isMine && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onAccept}
                disabled={busy || pending}
                className="flex-1 h-10 rounded-full bg-act-500 hover:bg-act-600 text-white text-sm font-semibold disabled:opacity-50 transition-colors"
              >
                Topo
              </button>
              <button
                type="button"
                onClick={onOtherTime}
                disabled={busy || pending}
                className="flex-1 h-10 rounded-full border border-line/20 text-gray-100 text-sm font-semibold hover:bg-fg/5 disabled:opacity-50 transition-colors"
              >
                Outro horário
              </button>
            </div>
          )}
          {status === 'pending' && isMine && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-gray-400">{pending ? 'Enviando…' : `Esperando ${otherName} responder`}</span>
              {!pending && (
                <button type="button" onClick={onCancel} disabled={busy} className="text-xs font-semibold text-gray-300 hover:text-gray-100 underline-offset-2 hover:underline">
                  Cancelar proposta
                </button>
              )}
            </div>
          )}
          {status === 'accepted' && (
            <div className="flex items-center gap-2">
              <span className="flex-1 h-9 rounded-full bg-green-500/15 text-green-400 flex items-center justify-center gap-1.5 text-[13.5px] font-bold">
                <Check className="w-4 h-4" aria-hidden="true" /> Combinado
              </span>
              <button type="button" onClick={onCancel} disabled={busy} className="px-2 text-xs font-semibold text-gray-400 hover:text-gray-100 hover:underline underline-offset-2">
                Desmarcar
              </button>
            </div>
          )}
          {status === 'declined' && (
            <p className="text-xs text-gray-400">{isMine ? `${otherName} não pode nesse horário.` : 'Você não pode nesse horário.'}</p>
          )}
          {status === 'replaced' && <p className="text-xs text-gray-400">Trocado por outro horário.</p>}
          {status === 'cancelled' && <p className="text-xs text-gray-400">Encontro cancelado.</p>}
          {status === 'passed' && <p className="text-xs text-gray-400">Esse horário já passou.</p>}
        </div>
      </article>

      {status === 'accepted' && (
        <button
          type="button"
          onClick={onWarn}
          className="w-[86%] max-w-[360px] flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-soft text-left hover:brightness-110 transition"
        >
          <ShieldCheck className="w-[22px] h-[22px] text-act-400 flex-shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0 text-[12.5px] leading-snug text-gray-300">
            <b className="block text-[13.5px] text-gray-100">Avisar alguém de confiança</b>
            Manda nome, lugar e hora para quem você escolher.
          </span>
          {!canShareNatively() && (
            <span className="flex items-center gap-1 text-xs font-semibold text-gray-200 flex-shrink-0">
              <Copy className="w-3.5 h-3.5" aria-hidden="true" /> Copiar texto
            </span>
          )}
        </button>
      )}
    </div>
  );
}

/** Versão compacta para o perfil ao lado da conversa (computador). */
export function UpcomingDate({ date }) {
  if (!date) return null;
  return (
    <div className="rounded-[20px] border border-line/15 bg-canvas overflow-hidden">
      <p className="flex items-center gap-1.5 px-4 pt-3 pb-1 text-xs text-gray-400">
        <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" /> Encontro combinado
      </p>
      <p className="font-heading text-[19px] font-semibold leading-tight px-4 pb-1.5 text-gray-100">{date.place}</p>
      <p className="flex items-center gap-2 px-4 py-0.5 text-[13px] text-gray-200">
        <Clock className="w-[15px] h-[15px] text-gray-400" aria-hidden="true" /> {formatWhen(date.starts_at)}
      </p>
      {date.area && (
        <p className="flex items-center gap-2 px-4 py-0.5 text-[13px] text-gray-200">
          <MapPin className="w-[15px] h-[15px] text-gray-400" aria-hidden="true" /> {date.area}
        </p>
      )}
      <p className="mx-4 mt-2.5 mb-3.5 h-9 rounded-full bg-green-500/15 text-green-400 flex items-center justify-center gap-1.5 text-[13.5px] font-bold">
        <Check className="w-4 h-4" aria-hidden="true" /> Os dois confirmaram
      </p>
    </div>
  );
}
