import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/**
 * Testes de fluxo e de tela.
 *
 * Sobe sozinho dois servidores locais e descartáveis (nunca o servidor real):
 * - backend Django com banco SQLite em .e2e/ e contas semeadas (seed_e2e), porta 8001;
 * - Vite com o proxy apontando para esse backend, porta 5199.
 * Cada arquivo de teste chama o reset antes de começar, então a ordem não importa.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const venvPython = process.platform === 'win32'
  ? path.join(root, 'venv', 'Scripts', 'python.exe')
  : path.join(root, 'venv', 'bin', 'python');
const python = process.env.E2E_PYTHON || (existsSync(venvPython) ? `"${venvPython}"` : 'python');

const API = 'http://127.0.0.1:8001';
const WEB = 'http://localhost:5199';

const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const desktop = { viewport: { width: 1280, height: 800 } };

export default defineConfig({
  testDir: './e2e',
  // Um worker: todos os testes dividem o mesmo backend e o reset é por arquivo
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
  },
  // Telas de referência separadas por sistema: a fonte renderiza diferente no Windows e no Linux
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{projectName}/{arg}{ext}',
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    colorScheme: 'dark',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'fluxos', testIgnore: /visual\//, use: mobile },
    { name: 'visual-celular', testMatch: /visual\//, use: mobile },
    { name: 'visual-desktop', testMatch: /visual\//, use: desktop },
  ],
  webServer: [
    {
      command: `${python} manage.py seed_e2e --reset && ${python} manage.py runserver 127.0.0.1:8001 --noreload`,
      cwd: root,
      url: `${API}/health/`,
      env: { DJANGO_SETTINGS_MODULE: 'onematch.settings_e2e', PYTHONUTF8: '1' },
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'npx vite --port 5199 --strictPort',
      url: WEB,
      env: { API_PROXY_TARGET: API, VITE_PORT: '5199' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});

export { API };
