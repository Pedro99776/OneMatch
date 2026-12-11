import { test, expect } from '@playwright/test';
import { resetBackend, signIn, email, PASSWORD } from './helpers';

test.beforeAll(async ({ request }) => { await resetBackend(request); });

test('a página inicial leva ao cadastro e ao login', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: /criar conta|começar|cadastr/i }).first()).toBeVisible();
  await page.getByRole('link', { name: /^entrar$/i }).first().click();
  await expect(page).toHaveURL(/\/login$/);
});

test('senha errada mostra erro e não entra', async ({ page }) => {
  await page.goto('/login');
  await page.locator('input[type=email]').fill(email('ana'));
  await page.locator('input[type=password]').fill('senha-errada');
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('alert').or(page.getByText(/incorret|inválid|errad/i)).first()).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('login pela tela leva ao Explorar', async ({ page }) => {
  await page.goto('/login');
  await page.locator('input[type=email]').fill(email('ana'));
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/discover$/);
});

test('com sessão salva, a tela aparece rápido', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/discover');
  await expect(page.locator('[aria-label^="Ver perfil completo de"]').first()).toBeVisible();
  // Segunda abertura: conta e perfil já estão salvos no aparelho
  const t0 = Date.now();
  await page.reload();
  await expect(page.getByRole('navigation').first()).toBeVisible();
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'tempo até a tela (ms)', description: String(ms) });
  expect(ms, 'abrir com sessão salva deve levar menos de 2 s no servidor local').toBeLessThan(2000);
});

test('sessão inválida volta para o login', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('CapacitorStorage.access_token', 'invalido');
    localStorage.setItem('CapacitorStorage.refresh_token', 'invalido');
    sessionStorage.setItem('onematch-boot', '1');
  });
  await page.goto('/discover');
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
});

test('cadastro abre o passo a passo do perfil', async ({ page }) => {
  await page.goto('/register');
  const novo = `novo-${Date.now()}@e2e.local`;
  await page.locator('input[type=email]').fill(novo);
  for (const input of await page.locator('input[type=password]').all()) await input.fill(PASSWORD);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/profile\/setup$/);
  await expect(page.getByText('Como você quer ser chamado(a)?')).toBeVisible();

  await page.getByRole('textbox').first().fill('Nova');
  await page.getByRole('button', { name: /^Continuar/ }).click();
  await expect(page.getByText('Quando você nasceu?')).toBeVisible();
});
