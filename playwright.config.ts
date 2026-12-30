import { defineConfig } from '@playwright/test';
import { banco, LANES, PG, painel, porta } from './tests/e2e/apoio';

// Cada faixa tem servidor e banco próprios, então os arquivos correm em paralelo sem dividir a agenda.
// Usa a versão de produção: rode "npm run build" antes.
export default defineConfig({
  testDir: 'tests/e2e', globalSetup: './tests/e2e/aquecer.ts', testMatch: '**/*.spec.ts', workers: LANES, fullyParallel: true, retries: 0, timeout: 60_000, expect: { timeout: 10_000 },
  reporter: [['list'], ['./tests/e2e/relatorio.ts']], outputDir: '.dados/e2e',
  use: { channel: 'chrome', trace: process.env.RASTRO ? 'retain-on-failure' : 'off', screenshot: 'only-on-failure' },
  webServer: Array.from({ length: LANES }, (_, i) => ({
    command: `node node_modules/next/dist/bin/next start -H localhost -p ${porta(i)}`, url: `http://localhost:${porta(i)}/api/health`, timeout: 60_000, reuseExistingServer: false,
    env: { DATABASE_URL: PG + banco(i), APP_URL: `http://localhost:${porta(i)}`, PAINEL_URL: painel(i), AUTH_SECRET: `segredo-so-de-teste-local-faixa-${i}-0123456789`, STORAGE_DIR: `.dados/e2e-imagens-${i}`, ALLOW_LOCAL_TRANSPORT: 'true', MAIL_TRANSPORT: 'local', WHATSAPP_TRANSPORT: 'local', WHATSAPP_APP_SECRET: 'segredo-webhook-de-teste', WHATSAPP_VERIFY_TOKEN: 'verificacao-de-teste', TRUST_PROXY: 'false' },
  })),
});