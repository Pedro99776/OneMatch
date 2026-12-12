import { test, expect } from '@playwright/test';
import { API, PASSWORD, email, resetBackend, signIn } from '../helpers';

/**
 * Regressão visual: compara cada tela com a referência salva em
 * e2e/__screenshots__/<sistema>/<projeto>/. Roda no celular e no computador.
 *
 * Mudou o visual de propósito? Gere as referências de novo:
 *   npm run test:visual:update
 * e confira as imagens novas antes do commit.
 */
test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ request }) => { await resetBackend(request); });

/** Espera fontes e imagens: sem isso a foto ou a fonte entram pela metade. */
async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Imagens com carregamento preguiçoso fora da tela nunca terminam: espera no máximo 3 s
    const loaded = Promise.all([...document.images].map((img) => (img.complete ? null : img.decode().catch(() => null))));
    await Promise.race([loaded, new Promise((r) => setTimeout(r, 3000))]);
  });
}

/** Card do topo, no celular e no computador (o título "Nome, idade" existe nos dois). */
const cardOf = (page, name) => expect(page.getByRole('heading', { name: new RegExp(`^${name}, \\d+`) }).first()).toBeVisible({ timeout: 15_000 });

const screens = [
  { name: 'inicio', url: '/' },
  { name: 'login', url: '/login' },
  { name: 'cadastro', url: '/register' },
];

for (const { name, url } of screens) {
  test(`tela: ${name}`, async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('onematch-boot', '1'));
    await page.goto(url);
    await settle(page);
    await expect(page).toHaveScreenshot(`${name}.png`);
  });
}

test('tela: explorar', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/discover');
  await cardOf(page, 'Lucas');
  await settle(page);
  await expect(page).toHaveScreenshot('explorar.png');
});

test('tela: explorar no tema claro', async ({ page }) => {
  await signIn(page, 'ana', { theme: 'light' });
  await page.goto('/discover');
  await cardOf(page, 'Lucas');
  await settle(page);
  await expect(page).toHaveScreenshot('explorar-claro.png');
});

test('tela: perfil completo', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'visual-desktop', 'no computador o perfil completo já fica ao lado do card');
  await signIn(page, 'ana');
  await page.goto('/discover');
  await cardOf(page, 'Lucas');
  await page.getByRole('button', { name: 'Ver perfil completo', exact: true }).click();
  await expect(page.getByText('Bicicleta. Vou para o trabalho pedalando.')).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot('perfil-completo.png');
});

test('tela: chat', async ({ page }) => {
  await signIn(page, 'bia');
  await page.goto('/chat');
  await expect(page.getByText('Curiosidade é tudo!')).toBeVisible();
  await settle(page);
  // Horários e prazo mudam a cada rodada
  await expect(page).toHaveScreenshot('chat.png', {
    mask: [page.getByText(/^\d{1,2}:\d{2}$/), page.getByText(/para a primeira mensagem/), page.getByText(/^Pergunta a dois · fecha em/)],
  });
});

test('tela: chat com encontro combinado', async ({ page }) => {
  // Bia propõe amanhã às 19h (no fuso do navegador) e o Caio topa, pela API
  const token = async (who) => {
    const res = await page.request.post(`${API}/api/auth/login/`, { data: { email: email(who), password: PASSWORD } });
    return { Authorization: `Bearer ${(await res.json()).access}` };
  };
  await signIn(page, 'bia');
  await page.goto('/chat');
  await expect(page.getByText('Curiosidade é tudo!')).toBeVisible();
  const startsAt = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(19, 0, 0, 0);
    return d.toISOString();
  });
  const matchId = await page.evaluate(async () => (await (await fetch('/api/chat/current/', {
    headers: { Authorization: `Bearer ${localStorage.getItem('CapacitorStorage.access_token')}` },
  })).json()).match.id);
  const proposal = await page.request.post(`${API}/api/chat/${matchId}/dates/`, {
    headers: await token('bia'),
    data: { place: 'Café no sebo do Borges', area: 'Pinheiros, São Paulo', starts_at: startsAt },
  });
  const { message } = await proposal.json();
  await page.request.post(`${API}/api/chat/${matchId}/dates/${message.id}/`, { headers: await token('caio'), data: { action: 'accept' } });

  await expect(page.getByText('Combinado', { exact: true })).toBeVisible();
  if ((page.viewportSize()?.width || 0) >= 1024) {
    await page.getByRole('heading', { name: 'Caio', level: 2 }).click();
    await expect(page.getByText('Os dois confirmaram')).toBeVisible();
  }
  await settle(page);
  await expect(page).toHaveScreenshot('chat-encontro.png', {
    mask: [page.getByText(/^\d{1,2}:\d{2}$/), page.getByText(/para a primeira mensagem/), page.getByText(/^Pergunta a dois · fecha em/)],
  });
});

test('tela: meu perfil', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ana');
  await settle(page);
  await expect(page).toHaveScreenshot('meu-perfil.png');
});
