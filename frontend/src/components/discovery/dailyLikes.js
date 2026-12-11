/**
 * Likes usados hoje, contados neste aparelho.
 *
 * O servidor não informa quantos likes restam; ele só recusa com
 * `daily_limit` quando o limite acaba. Então o app conta os likes aceitos
 * no dia (meia-noite de Brasília, como no servidor) e zera ao receber
 * `daily_limit`. Likes dados em outro aparelho não entram na conta.
 */
export const DAILY_LIKES = 10;

const KEY = 'onematch-likes-today';

function today() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null') || {};
  } catch {
    return {};
  }
}

/** Quantos likes este usuário já usou hoje. */
export function likesUsedToday(userId) {
  const saved = read();
  if (!userId || saved.user !== userId || saved.day !== today()) return 0;
  return Math.max(0, Math.min(DAILY_LIKES, Number(saved.used) || 0));
}

export function setLikesUsedToday(userId, used) {
  if (!userId) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ user: userId, day: today(), used: Math.max(0, Math.min(DAILY_LIKES, used)) }));
  } catch {
    // sem localStorage: as bolinhas só não persistem
  }
}
