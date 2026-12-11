import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resetBackend, PASSWORD } from './helpers';

const PHOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'foto.jpg');

// GPS do navegador em São Paulo
test.use({ geolocation: { latitude: -23.55, longitude: -46.63 }, permissions: ['geolocation'] });
test.beforeAll(async ({ request }) => { await resetBackend(request); });

/** Serviços de fora (mapa e IBGE) respondem sempre igual: o teste não depende da internet. */
async function fakeExternalServices(page, { nominatimAddress }) {
  await page.route('https://nominatim.openstreetmap.org/reverse**', (route) => route.fulfill({
    json: { address: nominatimAddress },
  }));
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => route.fulfill({
    json: [{ lat: '-23.55', lon: '-46.63' }],
  }));
  await page.route('https://servicodados.ibge.gov.br/api/v1/localidades/estados?**', (route) => route.fulfill({
    json: [{ id: 33, sigla: 'RJ', nome: 'Rio de Janeiro' }, { id: 35, sigla: 'SP', nome: 'São Paulo' }],
  }));
  await page.route('https://servicodados.ibge.gov.br/api/v1/localidades/estados/*/municipios**', (route) => {
    const uf = route.request().url().split('/estados/')[1].split('/')[0];
    // O IBGE de verdade responde um erro (não uma lista) quando recebe o nome do estado
    if (uf !== 'SP' && uf !== 'RJ') return route.fulfill({ status: 500, json: { statusCode: 500, message: 'Internal server error' } });
    return route.fulfill({ json: uf === 'SP' ? [{ id: 1, nome: 'Campinas' }, { id: 2, nome: 'São Paulo' }] : [{ id: 3, nome: 'Niterói' }] });
  });
}

async function registerAndReachFilters(page) {
  await page.goto('/register');
  await page.locator('input[type=email]').fill(`novo-${Date.now()}@e2e.local`);
  for (const input of await page.locator('input[type=password]').all()) await input.fill(PASSWORD);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/profile\/setup$/);

  const next = () => page.getByRole('button', { name: /^Continuar/ }).click();
  await page.getByRole('textbox').first().fill('Nova');
  await next();
  await page.locator('#ob-day').selectOption('15');
  await page.locator('#ob-month').selectOption('3');
  await page.locator('#ob-year').selectOption({ index: 8 });
  await next();
  await page.getByRole('group', { name: 'Eu sou' }).getByRole('button').first().click();
  await page.getByRole('group', { name: 'Quero conhecer' }).getByRole('button').first().click();
  await next();
  await expect(page.getByText('Um pouco sobre você')).toBeVisible();
  await next();
  await expect(page.getByText('Trabalho e estudo')).toBeVisible();
  await next();
  await expect(page.getByText('Suas fotos')).toBeVisible();
  await page.locator('input[type=file]').first().setInputFiles(PHOTO);
  await expect(page.getByRole('button', { name: 'Remover foto' }).first()).toBeVisible();
  await next();
  await expect(page.getByText('Suas respostas')).toBeVisible();
  await next();
  await expect(page.getByText('Quem você quer ver')).toBeVisible();
}

test('localização automática preenche estado e cidade sem quebrar a tela', async ({ page }) => {
  await fakeExternalServices(page, {
    nominatimAddress: { city: 'São Paulo', state: 'São Paulo', 'ISO3166-2-lvl4': 'BR-SP', country_code: 'br' },
  });
  await registerAndReachFilters(page);

  await page.getByRole('button', { name: 'Usar minha localização' }).click();
  await expect(page.locator('#ob-state')).toHaveValue('SP');
  await expect(page.locator('#ob-city')).toHaveValue('São Paulo');
  await expect(page.getByText('Algo deu errado')).toHaveCount(0);

  // Termina o cadastro: a foto do passo a passo aparece no perfil sem precisar subir outra
  await page.getByRole('button', { name: /Começar a explorar/ }).click();
  await expect(page).toHaveURL(/\/discover$/);
  await page.goto('/profile');
  await expect(page.getByRole('button', { name: 'Opções da foto' }).first()).toBeVisible();
});

test('sem a sigla no endereço, usa o nome do estado', async ({ page }) => {
  await fakeExternalServices(page, { nominatimAddress: { town: 'Niterói', state: 'Rio de Janeiro', country_code: 'br' } });
  await registerAndReachFilters(page);
  await page.getByRole('button', { name: 'Usar minha localização' }).click();
  await expect(page.locator('#ob-state')).toHaveValue('RJ');
  await expect(page.locator('#ob-city')).toHaveValue('Niterói');
});

test('o rascunho sobrevive a recarregar a página', async ({ page }) => {
  await fakeExternalServices(page, { nominatimAddress: {} });
  await registerAndReachFilters(page);
  await page.reload();
  // Volta no mesmo passo, com o que já foi preenchido
  await expect(page.getByText('Quem você quer ver')).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await expect(page.getByRole('textbox').first()).toHaveValue('Nova');
});
