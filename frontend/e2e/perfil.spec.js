import { test, expect } from '@playwright/test';
import { resetBackend, signIn } from './helpers';

test.beforeAll(async ({ request }) => { await resetBackend(request); });

test('o perfil mostra nome, fotos e respostas', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ana');
  await expect(page.getByText('Feira cedo, café coado e um filme antigo à tarde.').first()).toBeVisible();
});

test('editar a bio salva no servidor', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/profile');
  await page.getByRole('button', { name: /^Editar/ }).first().click();
  const bio = page.getByLabel('Bio', { exact: true });
  await bio.fill('Bio nova escrita pelo teste.');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByLabel('Bio', { exact: true })).toBeHidden();
  await expect(page.getByText('Bio nova escrita pelo teste.').first()).toBeVisible();
  // Recarrega: o texto veio do servidor, não só da tela
  await page.reload();
  await expect(page.getByText('Bio nova escrita pelo teste.').first()).toBeVisible();
});

test('a prévia mostra o perfil como os outros veem', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Ver como os outros te veem' }).last().click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('o tema claro fica salvo', async ({ page }) => {
  await signIn(page, 'ana', { theme: 'light' });
  await page.goto('/profile');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('excluir foto pede confirmação no app e avisa quando termina', async ({ page }) => {
  page.on('dialog', (d) => { throw new Error(`janela nativa do navegador apareceu: "${d.message()}"`); });
  await signIn(page, 'ana');
  await page.goto('/profile');
  const options = page.getByRole('button', { name: 'Opções da foto' });
  await expect(options).toHaveCount(2);
  await options.last().click();
  await page.getByRole('button', { name: 'Excluir foto' }).click();
  const dialog = page.getByRole('dialog', { name: 'Excluir esta foto?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(page.getByText('A foto foi excluída.')).toBeVisible();
  await expect(options).toHaveCount(1);
});
