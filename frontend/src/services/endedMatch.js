import { Preferences } from '@capacitor/preferences';
import { matchingAPI } from './api';

const SEEN_KEY = 'seen_ended_match_id';

/** Marca um match encerrado como já visto (não mostra a tela de novo). */
export async function markEndedMatchSeen(matchId) {
  if (matchId) await Preferences.set({ key: SEEN_KEY, value: String(matchId) });
}

/**
 * O último match encerrado (7 dias) que a pessoa ainda não viu e que ela
 * mesma não encerrou. Usado para explicar "o que aconteceu" a quem foi
 * pego de surpresa. Devolve null se não houver.
 */
export async function getUnseenEndedMatch() {
  try {
    const resp = await matchingAPI.getLastEndedMatch();
    if (resp.status !== 200 || !resp.data?.id) return null;
    const { value: seen } = await Preferences.get({ key: SEEN_KEY });
    if (seen === String(resp.data.id)) return null;
    if (resp.data.ended_by_me) {
      await markEndedMatchSeen(resp.data.id);
      return null;
    }
    return resp.data;
  } catch {
    return null;
  }
}
