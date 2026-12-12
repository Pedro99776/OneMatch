import { test, expect } from '@playwright/test';
import { resetBackend, signIn, openAs } from './helpers';

// Bia e Caio começam num match ativo (ver seed_e2e). Duas janelas, uma para cada.
test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ request }) => { await resetBackend(request); });
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const card = (page, place) => page.getByRole('article', { name: `Proposta de encontro: ${place}` });

test('propor encontro, topar e avisar alguém de confiança', async ({ page, browser }, testInfo) => {
  await signIn(page, 'bia');
  await page.goto('/chat');
  await expect(page.getByLabel('Mensagem', { exact: true })).toBeVisible();
  const caio = await openAs(browser, testInfo, 'caio', '/chat');
  try {
    await expect(caio.page.getByLabel('Mensagem', { exact: true })).toBeVisible();

    // Bia propõe pelo calendário do campo de mensagem (amanhã às 19h já vem preenchido)
    await page.getByRole('button', { name: 'Propor encontro' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Lugar').fill('Café no sebo do Borges');
    await sheet.getByLabel(/Endereço ou bairro/).fill('Pinheiros, São Paulo');
    await sheet.getByRole('button', { name: 'Enviar proposta' }).click();
    await expect(card(page, 'Café no sebo do Borges').getByText('Esperando Caio responder')).toBeVisible();

    // Caio recebe o card ao vivo e topa
    const theirCard = card(caio.page, 'Café no sebo do Borges');
    await expect(theirCard.getByText('Bia propôs um encontro')).toBeVisible();
    await expect(theirCard.getByText(/Amanhã, 19h$/)).toBeVisible();
    await theirCard.getByRole('button', { name: 'Topo' }).click();
    await expect(theirCard.getByText('Combinado', { exact: true })).toBeVisible();

    // Bia vê o combinado na hora, com o aviso para alguém de confiança
    await expect(card(page, 'Café no sebo do Borges').getByText('Combinado', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Avisar alguém de confiança/ }).click();
    await expect(page.getByText('Texto copiado. Cole na conversa com quem você confia.')).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('Vou encontrar Caio em Café no sebo do Borges (Pinheiros, São Paulo)');
  } finally {
    await caio.context.close();
  }
});

test('outro horário troca a proposta pendente', async ({ page, browser }, testInfo) => {
  await signIn(page, 'bia');
  await page.goto('/chat');
  await expect(page.getByLabel('Mensagem', { exact: true })).toBeVisible();
  const caio = await openAs(browser, testInfo, 'caio', '/chat');
  try {
    await expect(caio.page.getByLabel('Mensagem', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Propor encontro' }).click();
    await page.getByRole('dialog').getByLabel('Lugar').fill('Parque Ibirapuera');
    await page.getByRole('dialog').getByRole('button', { name: 'Enviar proposta' }).click();

    // Caio pede outro horário no mesmo lugar
    await card(caio.page, 'Parque Ibirapuera').getByRole('button', { name: 'Outro horário' }).click();
    const sheet = caio.page.getByRole('dialog');
    await expect(sheet.getByLabel('Lugar')).toHaveValue('Parque Ibirapuera');
    await sheet.getByLabel('Hora').fill('10:30');
    await sheet.getByRole('button', { name: 'Enviar proposta' }).click();

    // Para a Bia: a primeira fica trocada e a nova chega para ela responder
    await expect(page.getByText('Trocado por outro horário.')).toBeVisible();
    const newCard = page.getByRole('article', { name: 'Proposta de encontro: Parque Ibirapuera' }).last();
    await expect(newCard.getByText('Caio propôs um encontro')).toBeVisible();
    await expect(newCard.getByText(/10h30$/)).toBeVisible();
    await expect(newCard.getByRole('button', { name: 'Topo' })).toBeVisible();
  } finally {
    await caio.context.close();
  }
});

test('pergunta a dois: as respostas só aparecem quando os dois respondem', async ({ page, browser }, testInfo) => {
  await signIn(page, 'bia');
  await page.goto('/chat');
  const caio = await openAs(browser, testInfo, 'caio', '/chat');
  try {
    await expect(caio.page.getByLabel('Mensagem', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Abrir pergunta a dois' }).click();
    let sheet = page.getByRole('dialog');
    await expect(sheet.getByText('A resposta de Caio só aparece quando vocês dois responderem.')).toBeVisible();
    await sheet.getByLabel('Sua resposta').fill('Um pastel de feira.');
    await sheet.getByRole('button', { name: 'Responder' }).click();
    await expect(sheet.getByText('Caio ainda não respondeu.', { exact: false })).toBeVisible();
    await sheet.getByRole('button', { name: 'Fechar' }).click();

    // Caio fica sabendo que a Bia respondeu, mas não vê o quê
    await expect(caio.page.getByText('Bia já respondeu. Responda para ver.')).toBeVisible();
    await expect(caio.page.getByText('Um pastel de feira.')).toHaveCount(0);
    await caio.page.getByRole('button', { name: 'Abrir pergunta a dois' }).click();
    sheet = caio.page.getByRole('dialog');
    await sheet.getByLabel('Sua resposta').fill('Moqueca.');
    await sheet.getByRole('button', { name: 'Responder' }).click();
    await expect(sheet.getByText('Um pastel de feira.')).toBeVisible();

    // E a Bia vê as duas respostas
    await expect(page.getByText('As respostas chegaram. Toque para ver.')).toBeVisible();
    await page.getByRole('button', { name: 'Abrir pergunta a dois' }).click();
    await expect(page.getByRole('dialog').getByText('Moqueca.')).toBeVisible();
  } finally {
    await caio.context.close();
  }
});
