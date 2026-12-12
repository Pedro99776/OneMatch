import { useEffect, useReducer } from 'react';
import { Search, Heart, MessageCircle, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { chatCache, prefetchChat, useChatUnread } from '../../services/chatCache';

/**
 * Quanto do perfil está preenchido (0 a 100). Mesmos itens da lista
 * "próximos passos" de Meu perfil.
 */
export function profileCompletion(profile) {
  if (!profile) return null;
  const checks = [
    (profile.photos?.length || 0) >= 3,
    !!profile.bio,
    (profile.prompts?.length || 0) >= 3,
    !!profile.job_title,
    !!profile.height_cm,
    !!profile.education,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

/** Nome e foto principal da outra pessoa do match guardado no chatCache. */
function matchPartner(myId) {
  const match = chatCache.match;
  if (!match) return null;
  const other = match.user_1_id !== myId ? match.profile_user_1 : match.profile_user_2;
  if (!other) return null;
  const photos = other.photos || [];
  return {
    name: other.display_name || '',
    photo: photos.find((p) => p.is_primary)?.image || photos[0]?.image || null,
  };
}

// O Explorar destrava quando o match termina. As telas montam o layout de novo
// a cada rota (e o chat nem tem a barra), então a virada é guardada aqui fora:
// a barra que aparecer logo depois ainda mostra o cadeado abrindo.
let lastSeenHasMatch = null;
let unlockedAt = 0;

/** O match acabou numa tela sem a barra (o chat): a próxima barra mostra o cadeado abrindo. */
export function markExploreUnlocked() {
  unlockedAt = Date.now();
  lastSeenHasMatch = false;
}

function trackUnlock(hasMatch) {
  if (hasMatch === null) return;
  if (lastSeenHasMatch === true && !hasMatch) unlockedAt = Date.now();
  lastSeenHasMatch = hasMatch;
}

/**
 * Itens da navegação (barra inferior no celular e lateral no computador).
 *
 * Match Único: com match ativo, "Explorar" fica bloqueado; sem match, o "Chat".
 * O item bloqueado continua visível, com cadeado e o motivo em `lockedReason`.
 *
 * Campos extras de cada item:
 * - lockStyle: 'icon' (o cadeado toma o lugar do ícone) ou 'badge' (cadeado pequeno no canto)
 * - unlockedAt: momento em que o Explorar destravou (anima o cadeado abrindo)
 * - avatar: foto do match no lugar do ícone do Chat
 * - badge: mensagem nova
 * - progress: quanto do perfil está preenchido (0 a 100)
 */
export function useNavItems() {
  const { profile } = useAuth();
  const chatUnread = useChatUnread();
  const [, refresh] = useReducer((n) => n + 1, 0);
  const hasMatch = !!profile?.has_active_match;
  const myId = profile?.user_id;

  trackUnlock(profile ? hasMatch : null);

  // Com match ativo, deixa a conversa guardada: o chat abre na hora e a barra
  // já tem o nome e a foto (prefetchChat junta chamadas simultâneas)
  useEffect(() => {
    if (!hasMatch || chatCache.match) return undefined;
    let alive = true;
    prefetchChat().then(() => { if (alive) refresh(); });
    return () => { alive = false; };
  }, [hasMatch]);

  const partner = hasMatch ? matchPartner(myId) : null;

  return [
    {
      to: '/discover',
      icon: Search,
      label: 'Explorar',
      locked: hasMatch,
      lockStyle: 'icon',
      unlockedAt,
      lockedHint: partner?.name ? `Pausado: ${partner.name}` : 'Pausado no match',
      lockedReason: partner?.name
        ? `Explorar fica pausado enquanto você conversa com ${partner.name}. Ele volta quando o match terminar.`
        : 'Explorar fica pausado enquanto você tem um match ativo. Ele volta quando o match terminar.',
    },
    {
      to: '/likes',
      icon: Heart,
      label: 'Curtidas',
    },
    {
      to: '/chat',
      icon: MessageCircle,
      label: 'Chat',
      locked: !hasMatch,
      lockStyle: 'badge',
      lockedHint: 'Abre no match',
      lockedReason: 'O chat abre quando vocês derem match.',
      badge: hasMatch && chatUnread,
      avatar: partner?.photo || null,
      avatarName: partner?.name || '',
    },
    {
      to: '/profile',
      icon: User,
      label: 'Perfil',
      progress: profileCompletion(profile),
    },
  ];
}
