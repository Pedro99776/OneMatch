import { describe, it, expect, beforeEach } from 'vitest';
import { mergeMessages, applyIncomingMessage, chatCache, resetChatCache } from './chatCache';

const msg = (id, content, extra = {}) => ({ id, content, sender_id: 1, created_at: '2026-03-10T12:00:00Z', ...extra });

describe('mergeMessages', () => {
  it('ordena por id e não duplica', () => {
    const out = mergeMessages([msg(2, 'b'), msg(1, 'a')], [msg(2, 'b'), msg(3, 'c')]);
    expect(out.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('atualiza a mensagem que mudou (ex.: lida, reação)', () => {
    const out = mergeMessages([msg(1, 'a', { is_read: false })], [msg(1, 'a', { is_read: true, reactions: { '🔥': [2] } })]);
    expect(out[0].is_read).toBe(true);
    expect(out[0].reactions).toEqual({ '🔥': [2] });
  });

  it('mantém as pendentes no fim', () => {
    const out = mergeMessages([msg(1, 'a'), msg('tmp-1', 'enviando')], [msg(2, 'b', { sender_id: 2 })]);
    expect(out.map((m) => m.id)).toEqual([1, 2, 'tmp-1']);
  });

  it('descarta a pendente que já chegou ao servidor (confirmação perdida na queda)', () => {
    const pending = msg('tmp-1', 'oi', { created_at: '2026-03-10T12:00:00Z' });
    const confirmed = msg(5, 'oi', { created_at: '2026-03-10T12:00:30Z' });
    const out = mergeMessages([pending], [confirmed]);
    expect(out.map((m) => m.id)).toEqual([5]);
  });

  it('não confunde com mensagem igual enviada muito depois', () => {
    const pending = msg('tmp-1', 'oi', { created_at: '2026-03-10T12:10:00Z' });
    const old = msg(5, 'oi', { created_at: '2026-03-10T12:00:00Z' });
    expect(mergeMessages([pending], [old]).map((m) => m.id)).toEqual([5, 'tmp-1']);
  });
});

describe('applyIncomingMessage', () => {
  beforeEach(() => resetChatCache());

  it('só guarda mensagens do match que está em cache', () => {
    expect(applyIncomingMessage(1, msg(1, 'a'))).toBe(false);
    chatCache.match = { id: 1 };
    expect(applyIncomingMessage(2, msg(1, 'a'))).toBe(false);
    expect(applyIncomingMessage(1, msg(1, 'a'))).toBe(true);
    expect(chatCache.messages).toHaveLength(1);
  });
});
