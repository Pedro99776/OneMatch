import { describe, it, expect, vi, afterEach } from 'vitest';
import { DAILY_LIKES, likesUsedToday, setLikesUsedToday } from './dailyLikes';

afterEach(() => vi.useRealTimers());

describe('curtidas do dia', () => {
  it('começa em zero e guarda o que foi usado', () => {
    expect(likesUsedToday(7)).toBe(0);
    setLikesUsedToday(7, 3);
    expect(likesUsedToday(7)).toBe(3);
  });

  it('é separada por pessoa no mesmo aparelho', () => {
    setLikesUsedToday(7, 4);
    expect(likesUsedToday(8)).toBe(0);
  });

  it('nunca passa do limite nem fica negativa', () => {
    setLikesUsedToday(7, DAILY_LIKES + 5);
    expect(likesUsedToday(7)).toBe(DAILY_LIKES);
    setLikesUsedToday(7, -2);
    expect(likesUsedToday(7)).toBe(0);
  });

  it('zera à meia-noite de Brasília, não à meia-noite UTC', () => {
    vi.useFakeTimers();
    // 23:30 em Brasília = 02:30 UTC do dia seguinte: ainda é o mesmo dia para o app
    vi.setSystemTime(new Date('2026-03-10T02:30:00Z'));
    setLikesUsedToday(7, 5);
    vi.setSystemTime(new Date('2026-03-10T02:59:00Z'));
    expect(likesUsedToday(7)).toBe(5);
    // 00:05 em Brasília
    vi.setSystemTime(new Date('2026-03-10T03:05:00Z'));
    expect(likesUsedToday(7)).toBe(0);
  });

  it('ignora dado corrompido', () => {
    localStorage.setItem('onematch-likes-today', '{quebrado');
    expect(likesUsedToday(7)).toBe(0);
  });
});
