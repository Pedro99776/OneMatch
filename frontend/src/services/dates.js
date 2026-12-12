/**
 * Encontro marcado: datas no formato do card, limites da proposta e o texto
 * de "Avisar alguém de confiança".
 */
import { Capacitor } from '@capacitor/core';

// Iguais ao servidor (apps/chat/dates.py)
export const MIN_LEAD_MS = 30 * 60000;
export const MAX_AHEAD_MS = 60 * 24 * 3600000;
export const PLACE_MAX = 80;
export const AREA_MAX = 120;

const pad = (n) => String(n).padStart(2, '0');
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "16h" ou "16h30". */
export function formatHour(date) {
  const d = new Date(date);
  return `${d.getHours()}h${d.getMinutes() ? pad(d.getMinutes()) : ''}`;
}

/** Dia curto do card: "Hoje", "Amanhã" ou "Sáb, 19 dez". */
export function formatDay(date, now = new Date()) {
  const d = new Date(date);
  const diff = Math.round((startOfDay(d) - startOfDay(now)) / 86400000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  const weekday = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const month = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${d.getDate()} ${month}`;
}

/** "Sáb, 19 dez, 16h". */
export function formatWhen(date, now = new Date()) {
  return `${formatDay(date, now)}, ${formatHour(date)}`;
}

/** Valores iniciais do formulário: amanhã às 19h. */
export function defaultDateFields(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: '19:00' };
}

/** Campos do formulário (de um card) para propor outro horário no mesmo lugar. */
export function fieldsFromDate(date) {
  const d = new Date(date.starts_at);
  return {
    place: date.place || '',
    area: date.area || '',
    day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

/**
 * Confere o formulário. Retorna {error} ou {data} pronto para a API
 * (starts_at em ISO com o fuso do aparelho).
 */
export function validateDateFields({ place, area, day, time }, now = Date.now()) {
  const cleanPlace = (place || '').trim();
  if (cleanPlace.length < 2) return { error: 'Diga o lugar do encontro.' };
  if (cleanPlace.length > PLACE_MAX) return { error: `O lugar pode ter no máximo ${PLACE_MAX} caracteres.` };
  if (!day || !time) return { error: 'Escolha o dia e a hora.' };
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const when = new Date(y, m - 1, d, hh, mm);
  if (Number.isNaN(when.getTime())) return { error: 'Escolha o dia e a hora.' };
  if (when.getTime() < now + MIN_LEAD_MS) return { error: 'Escolha um horário daqui a pelo menos 30 minutos.' };
  if (when.getTime() > now + MAX_AHEAD_MS) return { error: 'Escolha uma data nos próximos dois meses.' };
  return {
    data: { place: cleanPlace, area: (area || '').trim().slice(0, AREA_MAX), starts_at: when.toISOString() },
  };
}

/** Texto para mandar a alguém de confiança. */
export function safetyText(date, partnerName) {
  const d = new Date(date.starts_at);
  const day = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const where = date.area ? `${date.place} (${date.area})` : date.place;
  return `Vou encontrar ${partnerName || 'uma pessoa que conheci no OneMatch'} em ${where}, ${day}, às ${formatHour(d)}. `
    + 'Conheci pelo OneMatch. Te aviso quando chegar em casa.';
}

/** No app: abre o compartilhar do Android. Na web: copia o texto. */
export async function shareSafetyText(text) {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Share } = await import('@capacitor/share');
      await Share.share({ text, dialogTitle: 'Avisar alguém de confiança' });
      return 'shared';
    } catch {
      return 'cancelled'; // fechou o compartilhar sem escolher
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

export const canShareNatively = () => Capacitor.isNativePlatform();
