import { test, expect } from '@playwright/test';
import { API, PASSWORD, email, resetBackend, signIn } from './helpers';

// Lucas recebe: Marina (com mensagem, do estado inicial), Júlia e depois Ana (normais).
// A mais antiga das normais (Júlia) sai grátis hoje; a Ana fica escondida.
test.describe.configure({ mode: 'serial' });
let users;

async function likeAs(request, who, toUserId) {
  const login = await request.post(`${API}/api/auth/login/`, { data: { email: email(who), password: PASSWORD } });
  const { access } = await login.json();
  const res = await request.post(`${API}/api/matching/like/`, {
    data: { to_user_id: toUserId }, headers: { Authorization: `Bearer ${access}` },
  });
  expect(res.ok()).toBeTruthy();
}

test.beforeAll(async ({ request }) => {
  users = await resetBackend(request);
  await likeAs(request, 'julia', users.lucas);
  await likeAs(request, 'ana', users.lucas);
});

test('recebidas: com mensagem e a grátis do dia aparecem; as outras ficam escondidas', async ({ page }) => {
  await signIn(page, 'lucas');
  const response = page.waitForResponse('**/api/matching/likes/received/');
  await page.goto('/likes');
  const data = await (await response).json();

  await expect(page.getByRole('button', { name: 'Ver perfil de Marina' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver perfil de Júlia' })).toBeVisible();
  await expect(page.getByText('Liberada hoje')).toBeVisible();
  await expect(page.getByLabel('Curtida escondida')).toHaveCount(1);
  await expect(page.getByText('Ana', { exact: false })).toHaveCount(0);

  // A curtida escondida não traz nada de quem curtiu
  const locked = data.results.filter((i) => !i.visible);
  expect(locked).toHaveLength(1);
  expect(Object.keys(locked[0]).sort()).toEqual(['created_at', 'id', 'visible']);
});

test('curtir de volta abre a cena do match na hora', async ({ page }) => {
  await signIn(page, 'lucas');
  await page.route('**/api/matching/like/', async (route) => {
    await new Promise((r) => setTimeout(r, 2000)); // servidor lento: a cena não espera
    await route.continue();
  });
  await page.goto('/likes');
  await page.getByRole('button', { name: 'Ver perfil de Marina' }).click();
  const sheet = page.getByRole('dialog', { name: /Marina/ });
  await expect(sheet.getByText('“Também vou de bike! Qual sua rota?”')).toBeVisible();
  await sheet.getByRole('button', { name: 'Curtir de volta' }).click();
  await expect(page.getByText(/Deu match/)).toBeVisible({ timeout: 1000 });
  await page.getByRole('button', { name: /^Escrever para/ }).click();
  await expect(page).toHaveURL(/\/chat$/);
});

test('enviadas: mostra quem eu curti e ainda não respondeu', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/likes?aba=enviadas');
  await expect(page.getByRole('tab', { name: /Enviadas/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/^Lucas, \d+/)).toBeVisible();
  // O Lucas entrou em match com a Marina no teste anterior
  await expect(page.getByText(/indisponível agora/)).toBeVisible();
});
