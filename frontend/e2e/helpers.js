import { expect } from '@playwright/test';

/** Backend local de testes (ver playwright.config.js e apps/accounts/management/commands/seed_e2e.py). */
export const API = 'http://127.0.0.1:8001';
export const PASSWORD = 'e2e-senha';
export const email = (who) => `${who}@e2e.local`;

/** Recria o banco de testes no estado inicial. Chamar no beforeAll de cada arquivo. */
export async function resetBackend(request) {
  const res = await request.post(`${API}/api/__e2e__/reset/`);
  expect(res.ok(), `reset do backend de testes falhou: ${res.status()}`).toBeTruthy();
  return (await res.json()).users;
}

/** Faz login pela API (mais rápido que pela tela) e deixa a sessão salva como o app salva. */
export async function signIn(page, who, { theme = 'dark' } = {}) {
  const res = await page.request.post(`${API}/api/auth/login/`, { data: { email: email(who), password: PASSWORD } });
  expect(res.ok(), `login de ${who} falhou: ${res.status()}`).toBeTruthy();
  const { access, refresh } = await res.json();
  await page.addInitScript(({ access, refresh, theme }) => {
    // Só na primeira carga: depois o app cuida da sessão sozinho (renovar, sair)
    if (sessionStorage.getItem('e2e-signed')) return;
    sessionStorage.setItem('e2e-signed', '1');
    localStorage.setItem('CapacitorStorage.access_token', access);
    localStorage.setItem('CapacitorStorage.refresh_token', refresh);
    localStorage.setItem('onematch-theme-v2', theme);
    sessionStorage.setItem('onematch-boot', '1'); // pula a abertura animada
  }, { access, refresh, theme });
}

/** Abre uma segunda pessoa numa janela separada, com as mesmas opções do projeto. */
export async function openAs(browser, testInfo, who, url) {
  const { viewport, isMobile, hasTouch, deviceScaleFactor, locale, timezoneId, colorScheme, baseURL } = testInfo.project.use;
  const context = await browser.newContext({ viewport, isMobile, hasTouch, deviceScaleFactor, locale, timezoneId, colorScheme, baseURL });
  const page = await context.newPage();
  await signIn(page, who);
  if (url) await page.goto(url);
  return { context, page };
}

/** O card de perfil do topo do Explorar. */
export const topCard = (page) => page.locator('[aria-label^="Ver perfil completo de"]').first();

export async function expectTopCardOf(page, name) {
  await expect(topCard(page)).toHaveAttribute('aria-label', new RegExp(`^Ver perfil completo de ${name}`), { timeout: 15_000 });
}
