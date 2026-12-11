/**
 * De onde a conversa começou: a resposta (ou foto) que foi curtida, logo
 * acima do comentário de quem curtiu. O `context` da mensagem diz o alvo
 * ("prompt:<id>" ou "photo:<id>") e o alvo é sempre de quem recebeu a curtida.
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
  if (prompt) return mine ? `Você curtiu esta resposta de ${ownerName}` : `${otherName} curtiu sua resposta`;
  if (photo) return mine ? `Você curtiu esta foto de ${ownerName}` : `${otherName} curtiu sua foto`;
  return mine ? 'Você comentou ao curtir' : `${otherName} comentou ao curtir`;
}

export default function OriginCard({ msg, myId, me, other }) {
  const origin = resolveOrigin(msg, { myId, me, other });
  const otherName = other?.display_name || 'Seu match';
  const label = headline(origin, otherName);

  return (
    <figure className="mx-auto mt-2 mb-3 w-full max-w-[85%] animate-msg-in">
      <figcaption className="text-xs font-semibold text-gray-400 text-center mb-2">{label}</figcaption>

      {origin.prompt && (
        <div className="bg-soft rounded-2xl px-5 py-4">
          <p className="text-xs font-semibold text-gray-400 mb-1.5">{origin.prompt.question}</p>
          <p className="font-heading text-lg leading-snug text-gray-100 whitespace-pre-wrap break-words">
            {origin.prompt.answer}
          </p>
        </div>
      )}

      {origin.photo && (
        <div className="mx-auto w-40 aspect-[4/5] rounded-2xl overflow-hidden bg-surface-2">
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
