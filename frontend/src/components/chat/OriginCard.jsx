/**
 * De onde a conversa começou: a resposta (ou foto) que foi curtida. Aparece
 * dentro do balão do comentário de quem curtiu, como uma citação. O `context`
 * da mensagem diz o alvo ("prompt:<id>" ou "photo:<id>"), e o alvo é sempre
 * de quem recebeu a curtida.
 */
export function resolveOrigin(msg, { myId, me, other }) {
  const [type, rawId] = (msg?.context || '').split(':');
  const id = Number(rawId);
  const mine = msg?.sender_id === myId;
  const owner = mine ? other : me;
  if (type === 'prompt') {
    const prompt = owner?.prompts?.find((p) => p.id === id);
    return { type, mine, owner, prompt: prompt || null };
  }
  if (type === 'photo') {
    const photo = owner?.photos?.find((p) => p.id === id);
    return { type, mine, owner, photo: photo || null };
  }
  return { type: null, mine, owner };
}

// Resposta ou foto apagada depois da curtida: fica só a frase
function headline({ mine, owner, prompt, photo }, otherName) {
  const ownerName = owner?.display_name || 'seu match';
  if (prompt) return mine ? `Você curtiu a resposta de ${ownerName}` : `${otherName} curtiu sua resposta`;
  if (photo) return mine ? `Você curtiu a foto de ${ownerName}` : `${otherName} curtiu sua foto`;
  return mine ? 'Você comentou ao curtir' : `${otherName} comentou ao curtir`;
}

/** Cabeçalho e citação, para ir dentro do balão do comentário. */
export default function OriginQuote({ msg, myId, me, other }) {
  const origin = resolveOrigin(msg, { myId, me, other });
  const label = headline(origin, other?.display_name || 'Seu match');
  // No balão framboesa (meu) a citação clareia; no balão neutro, escurece
  const tone = origin.mine
    ? { label: 'text-white/75', quote: 'bg-black/15', question: 'text-white/70', answer: 'text-white' }
    : { label: 'text-gray-400', quote: 'bg-canvas/50', question: 'text-gray-400', answer: 'text-gray-100' };

  return (
    <figure className="mb-2.5 font-body whitespace-normal">
      <figcaption className={`text-xs font-semibold mb-2 ${tone.label}`}>{label}</figcaption>

      {origin.prompt && (
        <blockquote className={`rounded-2xl px-3.5 py-2.5 ${tone.quote}`}>
          <p className={`text-[11px] font-semibold mb-0.5 ${tone.question}`}>{origin.prompt.question}</p>
          <p className={`text-sm leading-snug whitespace-pre-wrap break-words ${tone.answer}`}>{origin.prompt.answer}</p>
        </blockquote>
      )}

      {origin.photo && (
        <div className="w-28 aspect-[4/5] rounded-xl overflow-hidden bg-surface-2">
          <img
            src={origin.photo.image}
            alt={origin.mine ? `Foto de ${origin.owner?.display_name || 'seu match'}` : 'Sua foto'}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        </div>
      )}
    </figure>
  );
}
