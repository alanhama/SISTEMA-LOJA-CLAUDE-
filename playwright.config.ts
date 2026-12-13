import { defineConfig, devices } from '@playwright/test';

/**
 * Testes ponta a ponta da interface (modo web) e do aplicativo desktop (Electron).
 * O servidor de IA simulado (tests/mock/ia-server.mjs) responde nos protocolos
 * Anthropic e OpenAI para testar o assistente sem gastar créditos.
 */
export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'test-results/relatorio' }]],
  outputDir: 'test-results/artefatos',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 900 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'web',
      testDir: './tests/e2e',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        // microfone simulado (gera um tom) para testar as mensagens de voz
        permissions: ['microphone'],
        launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
      },
    },
    { name: 'desktop', testDir: './tests/electron', workers: 1 },
  ],
  webServer: [
    { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 60_000 },
    { command: 'node tests/mock/ia-server.mjs', url: 'http://localhost:4599/health', reuseExistingServer: true, timeout: 20_000 },
  ],
});
