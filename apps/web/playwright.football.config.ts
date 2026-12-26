import { defineConfig } from '@playwright/test';
import main, { env, STRIPE } from './playwright.config';
// Real local storage and checkout routes with the project's scanner and payment test doubles.
const WEB_ORIGIN = 'http://localhost:3178',
  API_INTERNAL_URL = 'http://localhost:4178';
const sandbox = {
  ...env,
  WEB_ORIGIN,
  API_INTERNAL_URL,
  STRIPE_API_URL: STRIPE,
  OPENAI_BASE_URL: 'http://127.0.0.1:4279/v1',
  DISCORD_URL: 'http://127.0.0.1:4280',
};
export default defineConfig({
  ...main,
  testMatch: 'football.spec.ts',
  workers: 1,
  outputDir: 'test-results/football',
  use: { ...main.use, baseURL: WEB_ORIGIN },
  webServer: [
    { command: 'node e2e/fake-scanners.mjs', wait: { stdout: /Prüfdienste laufen/ }, env: sandbox },
    {
      command: 'node e2e/fake-stripe.mjs',
      url: STRIPE + '/health',
      env: { ...sandbox, PORT: new URL(STRIPE).port },
    },
    {
      command: 'node dist/setup-bucket.js && node dist/server.js',
      cwd: '../api',
      url: API_INTERNAL_URL + '/health',
      env: { ...sandbox, PORT: '4178' },
    },
    { command: 'node dist/index.js', cwd: '../worker', wait: { stdout: /Worker läuft/ }, env: sandbox },
    { command: 'pnpm exec next start -p 3178', url: WEB_ORIGIN + '/anmelden', env: sandbox },
  ],
});
