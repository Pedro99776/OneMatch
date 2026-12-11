import { describe, it, expect, vi } from 'vitest';

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({}) }));
const { profileCompletion } = await import('./useNavItems');

describe('profileCompletion', () => {
  it('sem perfil não mostra número', () => {
    expect(profileCompletion(null)).toBeNull();
  });

  it('perfil vazio é 0 e completo é 100', () => {
    expect(profileCompletion({})).toBe(0);
    expect(profileCompletion({
      photos: [1, 2, 3], bio: 'x', prompts: [1, 2, 3], job_title: 'x', height_cm: 170, education: 'x',
    })).toBe(100);
  });

  it('cada item vale um sexto', () => {
    expect(profileCompletion({ bio: 'x' })).toBe(17);
    expect(profileCompletion({ photos: [1, 2], bio: 'x', job_title: 'x' })).toBe(33);
  });
});
