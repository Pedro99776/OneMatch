/**
 * Memória do chat fora da tela de conversa.
 *
 * - Guarda o match atual e as últimas mensagens: o chat abre na hora.
 * - Recebe mensagens que chegam pelo canal de avisos enquanto a pessoa está em
 *   outra tela (o servidor manda o texto junto), para já estarem lá ao abrir.
 * - Controla o sinal de "mensagem nova" no ícone do Chat.
 */
import { useSyncExternalStore } from 'react';
import { chatAPI } from './api';

export const chatCache = {
  match: null,
  messages: [],
  epoch: 0, // muda a cada logout: respostas antigas são descartadas
};

/** Junta mensagens confirmadas (por id) e mantém as pendentes no fim. */
export function mergeMessages(current, incoming) {
  const byId = new Map();
  current.filter((m) => typeof m.id === 'number').forEach((m) => byId.set(m.id, m));
  incoming.forEach((m) => byId.set(m.id, { ...byId.get(m.id), ...m, reactions: m.reactions || {} }));
  const confirmed = [...byId.values()].sort((a, b) => a.id - b.id);

  // Pendente que na verdade chegou ao servidor (a confirmação se perdeu na queda)
  const pending = current.filter((m) => typeof m.id !== 'number').filter((p) => !confirmed.some(
    (c) => c.sender_id === p.sender_id && c.content === p.content
      && Math.abs(new Date(c.created_at) - new Date(p.created_at)) < 120000,
  ));
  return [...confirmed, ...pending];
}

/** Esquece a conversa guardada (match encerrado). */
export function resetChatCache() {
  chatCache.match = null;
  chatCache.messages = [];
}

/** Logout: esquece tudo e invalida respostas que ainda estão a caminho. */
export function clearChatCache() {
  chatCache.epoch++;
  resetChatCache();
  setChatUnread(false);
}

/**
 * Mensagem nova recebida fora da tela do chat.
 * Retorna false quando a conversa ainda não está guardada.
 */
export function applyIncomingMessage(matchId, message) {
  if (!chatCache.match || chatCache.match.id !== matchId) return false;
  chatCache.messages = mergeMessages(chatCache.messages, [message]);
  return true;
}

/**
 * Card de encontro mudou (topado, recusado, trocado) fora da tela do chat.
 * patches: {messageId: {status, ...}}
 */
export function applyDatePatches(matchId, patches) {
  if (!chatCache.match || chatCache.match.id !== matchId) return false;
  chatCache.messages = chatCache.messages.map((m) => (
    patches[m.id] && m.date ? { ...m, date: { ...m.date, ...patches[m.id] } } : m
  ));
  return true;
}

let prefetching = null;

/** Busca o match atual e as últimas mensagens em segundo plano. */
export function prefetchChat() {
  if (prefetching) return prefetching;
  const epoch = chatCache.epoch;
  prefetching = (async () => {
    try {
      const resp = await chatAPI.getCurrent();
      const current = resp.status === 200 ? resp.data.match : null;
      if (epoch !== chatCache.epoch || !current?.id) return;
      const keep = chatCache.match?.id === current.id ? chatCache.messages : [];
      chatCache.match = current;
      chatCache.messages = mergeMessages(keep, resp.data.messages || []);
    } catch {
      // sem rede: o chat busca de novo ao abrir
    } finally {
      prefetching = null;
    }
  })();
  return prefetching;
}

// ---------------------------------------------------------------------------
// Sinal de mensagem nova no ícone do Chat
// ---------------------------------------------------------------------------

let unread = false;
const unreadListeners = new Set();

export function setChatUnread(value) {
  if (unread === value) return;
  unread = value;
  unreadListeners.forEach((fn) => fn());
}

function subscribeUnread(fn) {
  unreadListeners.add(fn);
  return () => unreadListeners.delete(fn);
}

export function useChatUnread() {
  return useSyncExternalStore(subscribeUnread, () => unread);
}
