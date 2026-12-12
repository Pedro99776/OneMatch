import { test, expect } from '@playwright/test';
import { resetBackend, signIn, topCard, expectTopCardOf } from './helpers';

test.beforeAll(async ({ request }) => { await resetBackend(request); });

test('destaque: a bolinha apaga no toque e o card sobe', async ({ page }) => {
  await signIn(page, 'lucas');
  // A resposta do servidor demora: o que muda na tela não pode esperar por ela
  await page.route('**/api/matching/like/', async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.continue();
  });
  await page.goto('/discover');
  await expect(topCard(page)).toBeVisible();
  // A Marina já curtiu o Lucas (curtir ela dá match): este teste usa a Ana
  for (let i = 0; i < 3 && !/de Ana/.test(await topCard(page).getAttribute('aria-label')); i += 1) {
    const label = await topCard(page).getAttribute('aria-label');
    await page.getByRole('button', { name: 'Passar', exact: true }).click();
    await expect(topCard(page)).not.toHaveAttribute('aria-label', label);
  }
  await expectTopCardOf(page, 'Ana');
  await expect(page.getByRole('img', { name: '10 likes restantes hoje' })).toBeVisible();

  // Guarda a posição final do card na saída (ele some logo depois)
  await page.evaluate(() => {
    const el = document.querySelector('[aria-label^="Ver perfil completo de Ana"]');
    window.__exit = '';
    new MutationObserver(() => { if (el.style.transform) window.__exit = el.style.transform; })
      .observe(el, { attributes: true, attributeFilter: ['style'] });
  });

  const t0 = Date.now();
  await page.getByRole('button', { name: 'Destaque', exact: true }).click();
  await expect(page.getByRole('img', { name: '9 likes restantes hoje' })).toBeVisible({ timeout: 1000 });
  expect(Date.now() - t0, 'a bolinha apagou antes de o servidor responder').toBeLessThan(2500);

  // Sobe reto: x parado, y negativo, sem girar
  await expect.poll(() => page.evaluate(() => window.__exit)).toMatch(/translate3d\(0px, -\d+(\.\d+)?px, 0px\) rotate\(0deg\)/);
});

test('se o servidor recusar a curtida, a bolinha volta', async ({ page }) => {
  await signIn(page, 'lucas');
  await page.route('**/api/matching/like/', (route) => route.fulfill({
    status: 400, json: { code: 'target_unavailable', message: 'Perfil indisponível.' },
  }));
  await page.goto('/discover');
  await expect(topCard(page)).toBeVisible();
  const before = await page.getByRole('img', { name: /likes restantes hoje/ }).getAttribute('aria-label');
  await page.getByRole('button', { name: 'Curtir', exact: true }).click();
  await expect(page.getByRole('img', { name: /likes restantes hoje/ })).toHaveAttribute('aria-label', before);
});

test('depois de um match, curtidas dadas enquanto ele chegava não são enviadas', async ({ page, request }) => {
  const users = await resetBackend(request);
  await signIn(page, 'lucas');
  const sent = [];
  await page.route('**/api/matching/like/', async (route) => {
    sent.push(route.request().postDataJSON().to_user_id);
    await new Promise((r) => setTimeout(r, 1500)); // servidor lento
    await route.continue();
  });
  // Marina (que já curtiu o Lucas) primeiro, com mais gente depois dela
  await page.route('**/api/discover/feed/**', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const list = body.results || body;
    list.sort((x, y) => (x.user_id === users.marina ? -1 : y.user_id === users.marina ? 1 : 0));
    await route.fulfill({ response, json: body });
  });
  await page.goto('/discover');
  await expectTopCardOf(page, 'Marina');
  await page.getByRole('button', { name: 'Curtir', exact: true }).click();
  // Antes de o match chegar, a pessoa ainda tenta curtir o próximo card
  await expect(topCard(page)).not.toHaveAttribute('aria-label', /Marina/);
  await page.getByRole('button', { name: 'Curtir', exact: true }).click();

  await expect(page.getByText(/Deu match/)).toBeVisible();
  await page.waitForTimeout(2000); // tempo de sobra para uma curtida atrasada sair
  expect(sent).toEqual([users.marina]);
});
