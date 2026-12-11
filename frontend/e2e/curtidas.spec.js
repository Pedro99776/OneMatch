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
  if (/Marina/.test(await topCard(page).getAttribute('aria-label'))) {
    await page.getByRole('button', { name: 'Passar', exact: true }).click();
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
