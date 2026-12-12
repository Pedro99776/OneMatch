/**
 * Canal de avisos em tempo real (/ws/notifications/), um só para o app todo.
 *
 * Fica aberto enquanto a pessoa está logada, em qualquer tela. Recebe:
 * - new_message: mensagem do match quando a pessoa não está no chat
 * - date_status: card de encontro respondido; pair_question: pergunta a dois respondida
 * - match_created / match_ended
 *
 * As telas se inscrevem com onNotification(); a memória do chat é atualizada
 * aqui mesmo, para a conversa já abrir com a mensagem nova.
 */
import { createReconnectingSocket } from './realtime';
import { applyDatePatches, applyIncomingMessage, chatCache, prefetchChat, setChatUnread } from './chatCache';

let socket = null;
const handlers = new Set();

function isOnChatScreen() {
  return window.location.pathname.startsWith('/chat');
}

function handleCore(data) {
  if (data?.type === 'new_message' && data.message) {
    if (!applyIncomingMessage(data.match_id, data.message)) prefetchChat();
    if (data.replaced?.length) {
      applyDatePatches(data.match_id, Object.fromEntries(data.replaced.map((id) => [id, { status: 'replaced' }])));
    }
    if (!isOnChatScreen() || document.visibilityState === 'hidden') setChatUnread(true);
  } else if (data?.type === 'date_status') {
    if (!applyDatePatches(data.match_id, { [data.message_id]: data.date })) prefetchChat();
    if (!isOnChatScreen() || document.visibilityState === 'hidden') setChatUnread(true);
  } else if (data?.type === 'pair_question') {
    // A conversa guardada recebe a visão nova da pergunta (com ou sem as respostas)
    if (!isOnChatScreen()) prefetchChat();
    if (!isOnChatScreen() || document.visibilityState === 'hidden') setChatUnread(true);
  }
}

export function startNotifications() {
  if (socket) return;
  socket = createReconnectingSocket('/ws/notifications/', {
    onOpen: (_ws, isReconnect) => {
      // Mensagens que chegaram com o canal fora do ar: atualiza a conversa guardada
      if (isReconnect && chatCache.match) prefetchChat();
    },
    onMessage: (data) => {
      handleCore(data);
      handlers.forEach((fn) => {
        try {
          fn(data);
        } catch {
          // um ouvinte com erro não pode derrubar os outros
        }
      });
    },
  });
}

export function stopNotifications() {
  socket?.close();
  socket = null;
}

/** Inscreve um ouvinte. Retorna a função que cancela a inscrição. */
export function onNotification(fn) {
  handlers.add(fn);
  return () => handlers.delete(fn);
}
