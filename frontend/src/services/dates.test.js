import { describe, expect, it } from 'vitest';
import { fieldsFromDate, formatDay, formatHour, formatWhen, safetyText, validateDateFields } from './dates';

const NOW = new Date(2026, 11, 16, 10, 0); // qua, 16 dez 2026, 10h

describe('formatação do card', () => {
  it('mostra hora cheia e quebrada', () => {
    expect(formatHour(new Date(2026, 11, 19, 16, 0))).toBe('16h');
    expect(formatHour(new Date(2026, 11, 19, 9, 5))).toBe('9h05');
  });

  it('usa Hoje e Amanhã, e o dia da semana depois disso', () => {
    expect(formatDay(new Date(2026, 11, 16, 20), NOW)).toBe('Hoje');
    expect(formatDay(new Date(2026, 11, 17, 8), NOW)).toBe('Amanhã');
    expect(formatWhen(new Date(2026, 11, 19, 16), NOW)).toBe('Sáb, 19 dez, 16h');
  });
});

describe('validação da proposta', () => {
  const base = { place: 'Café no sebo', area: ' Pinheiros ', day: '2026-12-19', time: '16:00' };

  it('aceita e devolve o horário em ISO', () => {
    const { data, error } = validateDateFields(base, NOW.getTime());
    expect(error).toBeUndefined();
    expect(data.place).toBe('Café no sebo');
    expect(data.area).toBe('Pinheiros');
    expect(new Date(data.starts_at).getTime()).toBe(new Date(2026, 11, 19, 16).getTime());
  });

  it('recusa lugar vazio, horário em cima da hora e data longe demais', () => {
    expect(validateDateFields({ ...base, place: ' ' }, NOW.getTime()).error).toMatch(/lugar/);
    expect(validateDateFields({ ...base, day: '2026-12-16', time: '10:10' }, NOW.getTime()).error).toMatch(/30 minutos/);
    expect(validateDateFields({ ...base, day: '2027-03-01' }, NOW.getTime()).error).toMatch(/dois meses/);
    expect(validateDateFields({ ...base, time: '' }, NOW.getTime()).error).toMatch(/dia e a hora/);
  });

  it('"Outro horário" reaproveita lugar e dia', () => {
    const fields = fieldsFromDate({ place: 'Parque', area: '', starts_at: new Date(2026, 11, 19, 16, 30).toISOString() });
    expect(fields).toEqual({ place: 'Parque', area: '', day: '2026-12-19', time: '16:30' });
  });
});

describe('avisar alguém de confiança', () => {
  it('monta o texto com nome, lugar e hora', () => {
    const text = safetyText({ place: 'Café no sebo', area: 'Pinheiros', starts_at: new Date(2026, 11, 19, 16).toISOString() }, 'Lucas');
    expect(text).toContain('Vou encontrar Lucas em Café no sebo (Pinheiros)');
    expect(text).toContain('19 de dezembro');
    expect(text).toContain('às 16h');
  });
});
