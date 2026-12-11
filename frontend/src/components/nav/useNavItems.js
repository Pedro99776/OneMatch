import { Search, MessageCircle, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useChatUnread } from '../../services/chatCache';

/**
 * Itens da navegação (barra inferior no celular e lateral no computador).
 *
 * Match Único: com match ativo, "Explorar" fica bloqueado; sem match, o "Chat".
 * O item bloqueado continua visível, com cadeado e o motivo em `lockedReason`.
 */
export function useNavItems() {
  const { profile } = useAuth();
  const chatUnread = useChatUnread();
  const hasMatch = !!profile?.has_active_match;

  return [
    {
      to: '/discover',
      icon: Search,
      label: 'Explorar',
      locked: hasMatch,
      lockedHint: 'Pausado no match',
      lockedReason: 'Explorar fica pausado enquanto você tem um match ativo. Ele volta quando o match terminar.',
    },
    {
      to: '/chat',
      icon: MessageCircle,
      label: 'Chat',
      locked: !hasMatch,
      lockedHint: 'Abre no match',
      lockedReason: 'O chat abre quando vocês derem match.',
      badge: hasMatch && chatUnread,
    },
    {
      to: '/profile',
      icon: User,
      label: 'Perfil',
    },
  ];
}
