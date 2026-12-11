import { test, expect } from '@playwright/test';
import { resetBackend, signIn, topCard, expectTopCardOf } from './helpers';

// Os testes deste arquivo seguem uma história: rodam em ordem, no mesmo estado
test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ request }) => { await resetBackend(request); });

test('o feed mostra perfis compatíveis e esconde quem está em match ou pausado', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/discover');
  // Para a Ana (mulher, busca homens): só o Lucas. O Caio está em match.
  await expectTopCardOf(page, 'Lucas');
  await expect(page.locator('[aria-label^="Ver perfil completo de Caio"]')).toHaveCount(0);
});

test('tocar na lateral da foto troca a foto', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/discover');
  const card = topCard(page);
  await expect(card).toBeVisible();
  // Todas as fotos ficam no card; a visível é a que tem o nome no alt
  const img = card.locator('img[alt="Lucas"]');
  const before = await img.getAttribute('src');
  const box = await card.boundingBox();
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.3);
  await expect.poll(() => img.getAttribute('src')).not.toBe(before);
});

test('o perfil completo mostra as respostas', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/discover');
  await expectTopCardOf(page, 'Lucas');
  await page.getByRole('button', { name: 'Ver perfil completo', exact: true }).click();
  await expect(page.getByText('Bicicleta. Vou para o trabalho pedalando.')).toBeVisible();
});

// Antes do match: depois dele o Lucas sai do feed de todo mundo
test('quem passou não volta no feed', async ({ page }) => {
  await signIn(page, 'ana');
  await page.goto('/discover');
  await expectTopCardOf(page, 'Lucas');
  await page.getByRole('button', { name: 'Passar', exact: true }).click();
  await expect(page.locator('[aria-label^="Ver perfil completo de Lucas"]')).toHaveCount(0);
});

test('curtir quem já curtiu você abre a cena do match e leva ao chat', async ({ page }) => {
  await signIn(page, 'lucas');
  await page.goto('/discover');
  await expect(topCard(page)).toBeVisible();
  // Passa por quem não é a Marina (a ordem do feed pode variar)
  for (let i = 0; i < 3; i += 1) {
    const label = await topCard(page).getAttribute('aria-label');
    if (/Marina/.test(label)) break;
    await page.getByRole('button', { name: 'Passar', exact: true }).click();
    await expect(topCard(page)).not.toHaveAttribute('aria-label', label);
  }
  await expectTopCardOf(page, 'Marina');
  await page.getByRole('button', { name: 'Curtir', exact: true }).click();
  await expect(page.getByText(/Deu match/)).toBeVisible();
  await page.getByRole('button', { name: /^Escrever para/ }).click();
  await expect(page).toHaveURL(/\/chat$/);
  // O comentário que a Marina mandou com a curtida abre a conversa
  await expect(page.getByText('Também vou de bike! Qual sua rota?')).toBeVisible();
});

test('em match, o Explorar fica pausado', async ({ page }) => {
  await signIn(page, 'lucas');
  await page.goto('/discover');
  await expect(page.getByText('Explorar pausado.')).toBeVisible();
});
