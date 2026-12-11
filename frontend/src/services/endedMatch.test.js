import { describe, it, expect, vi } from 'vitest';

// Resposta da API trocada por teste (função simples: o vi.fn repassa a rejeição ao Vitest)
let lastEnded = async () => ({ status: 204, data: null });
vi.mock('./api', () => ({ matchingAPI: { getLastEndedMatch: () => lastEnded() } }));
const { getUnseenEndedMatch, markEndedMatchSeen } = await import('./endedMatch');

const ended = (data) => { lastEnded = async () => ({ status: 200, data }); };

describe('aviso de match encerrado', () => {
  it('mostra o fim para quem foi pego de surpresa', async () => {
    ended({ id: 9, ended_by_me: false });
    expect(await getUnseenEndedMatch()).toMatchObject({ id: 9 });
  });

  it('não mostra de novo depois de visto', async () => {
    ended({ id: 9, ended_by_me: false });
    await markEndedMatchSeen(9);
    expect(await getUnseenEndedMatch()).toBeNull();
  });

  it('não mostra para quem encerrou', async () => {
    ended({ id: 10, ended_by_me: true });
    expect(await getUnseenEndedMatch()).toBeNull();
  });

  it('sem match encerrado: nada', async () => {
    lastEnded = async () => ({ status: 204, data: null });
    expect(await getUnseenEndedMatch()).toBeNull();
  });

  it('sem conexão: nada, sem quebrar a tela', async () => {
    lastEnded = async () => { throw new Error('offline'); };
    expect(await getUnseenEndedMatch()).toBeNull();
  });
});
