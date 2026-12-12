import { test, expect } from '@playwright/test';
import { resetBackend, signIn, openAs } from './helpers';

// Bia e Caio começam num match ativo (ver seed_e2e). Duas janelas, uma para cada.
test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ request }) => { await resetBackend(request); });

test('a conversa começa pelo comentário da curtida', async ({ page }) => {
  await signIn(page, 'bia');
  await page.goto('/chat');
  await expect(page.getByText('Curiosidade é tudo!')).toBeVisible();
  await expect(page.getByText('Curiosidade e bom humor.')).toBeVisible();
});

test('mensagem, digitando e presença chegam ao vivo', async ({ page, browser }, testInfo) => {
  await signIn(page, 'bia');
  await page.goto('/chat');
  const input = page.getByLabel('Mensagem', { exact: true });
  await expect(input).toBeVisible();

  const caio = await openAs(browser, testInfo, 'caio', '/chat');
  try {
    // Digitando (antes da primeira mensagem o cabeçalho mostra o prazo, não a presença)
    await caio.page.getByLabel('Mensagem', { exact: true }).pressSequentially('Oi Bia', { delay: 40 });
    await expect(page.getByText(/digitando/i)).toBeVisible();
    await caio.page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(page.getByText('Oi Bia', { exact: true })).toBeVisible();
    // Presença: com a conversa começada, a Bia vê que o Caio está ali
    await expect(page.getByText('Online agora')).toBeVisible();

    // Resposta no sentido contrário
    await input.fill('Oi Caio! Tudo bem?');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(caio.page.getByText('Oi Caio! Tudo bem?', { exact: true })).toBeVisible();
  } finally {
    await caio.context.close();
  }
  // Presença: quando o Caio sai, a Bia vê em poucos segundos
  await expect(page.getByText('Online há 1 minuto')).toBeVisible({ timeout: 8_000 });
});

test.describe('no computador', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('o perfil fica escondido e abre ao clicar no nome', async ({ page }) => {
    await signIn(page, 'bia');
    await page.goto('/chat');
    await expect(page.getByText('Curiosidade é tudo!')).toBeVisible();
    const panel = page.getByRole('complementary', { name: 'Perfil de Caio' });
    await expect(panel).toHaveCount(0);
    await page.getByRole('heading', { name: 'Caio', level: 2 }).click();
    await expect(panel).toBeVisible();
    await page.getByRole('button', { name: 'Esconder perfil' }).click();
    await expect(panel).toHaveCount(0);
  });
});

test('encerrar o match devolve o Explorar para os dois', async ({ page, browser }, testInfo) => {
  await signIn(page, 'bia');
  await page.goto('/chat');
  await expect(page.getByLabel('Mensagem', { exact: true })).toBeVisible();
  const caio = await openAs(browser, testInfo, 'caio', '/chat');
  try {
    await expect(caio.page.getByLabel('Mensagem', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Mais opções' }).click();
    await page.getByRole('menuitem', { name: 'Encerrar match' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText(/^Não rolou química/).click();
    await dialog.getByRole('button', { name: 'Encerrar', exact: true }).click();

    // Quem encerrou volta ao Explorar com o aviso
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByText(/Explorar voltou/)).toBeVisible();

    // A outra pessoa vê a tela de fim e também volta
    await expect(caio.page.getByRole('button', { name: /^Voltar a explorar/ })).toBeVisible();
    await caio.page.getByRole('button', { name: /^Voltar a explorar/ }).click();
    await expect(caio.page).toHaveURL(/\/discover$/);
  } finally {
    await caio.context.close();
  }
});
