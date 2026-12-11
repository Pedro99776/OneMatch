import { describe, it, expect } from 'vitest';
import { apiErrorMessage } from './api';

const fail = (data) => ({ response: { data } });

describe('apiErrorMessage', () => {
  it('sem resposta é falta de conexão', () => {
    expect(apiErrorMessage(new Error('Network Error'))).toMatch(/Sem conexão/);
  });

  it('usa error, message e detail, nessa ordem', () => {
    expect(apiErrorMessage(fail({ error: 'E', message: 'M' }))).toBe('E');
    expect(apiErrorMessage(fail({ message: 'M', detail: 'D' }))).toBe('M');
    expect(apiErrorMessage(fail({ detail: 'D' }))).toBe('D');
  });

  it('pega o primeiro erro de campo do Django', () => {
    expect(apiErrorMessage(fail({ email: ['Este e-mail já está em uso.'] }))).toBe('Este e-mail já está em uso.');
  });

  it('resposta em HTML (erro do servidor) vira a mensagem padrão', () => {
    expect(apiErrorMessage(fail('<html>500</html>'), 'Padrão')).toBe('Padrão');
  });
});
