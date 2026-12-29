import { generateKeyPairSync } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Prüft die gebauten Dienste zusammen: Web, API, Worker, Postgres, Redis und Bucket. Vorher «pnpm build» ausführen.
const WEB = 3100;
const API = 4100;
/** Nachbildung von Stripe, siehe e2e/fake-stripe.mjs. */
export const STRIPE = 'http://localhost:4200';
export const MAIL_DIR = join(tmpdir(), 'aera-e2e-mail');
export const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://aera:aera@localhost:5432/aera';
/** Diese Datei schreibt sonst der Server, siehe deploy/vps. */
export const REPORT_FILE = join(tmpdir(), 'aera-e2e-server.json');
export const env = {
  NODE_ENV: 'production',
  CREATOR_PILOT_MODE: 'practice',
  DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  WEB_ORIGIN: `http://localhost:${WEB}`,
  API_INTERNAL_URL: `http://localhost:${API}`,
  APP_SECRET: Buffer.alloc(32, 9).toString('base64'),
  MAIL_FROM: 'Ovateo <no-reply@localhost>',
  MAIL_DIR,
  BUCKET_ENDPOINT: process.env.BUCKET_ENDPOINT ?? 'http://localhost:7070',
  BUCKET_NAME: 'aera-e2e',
  BUCKET_REGION: 'us-east-1',
  BUCKET_ACCESS_KEY_ID: 'aera',
  BUCKET_SECRET_ACCESS_KEY: 'aera-lokal',
  BUCKET_URL_STYLE: 'path',
  STRIPE_SECRET_KEY: 'sk_test_e2e',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_e2e',
  STRIPE_WEBHOOK_SECRET: 'whsec_e2e',
  STRIPE_ACCOUNT_WEBHOOK_SECRET: 'whsec_e2e_konten',
  CLAMAV_HOST: 'localhost',
  CLAMAV_PORT: '4310',
  SHIELD_URL: 'http://localhost:4311/',
  SHIELD_USERNAME: 'aera',
  SHIELD_PASSWORD: 'geheim',
  VAPID_PRIVATE_KEY: Buffer.alloc(32, 9).toString('base64url'),
  SERVER_REPORT_FILE: REPORT_FILE,
  STRIPE_API_URL: STRIPE,
  LEGAL_NAME: 'Ovateo',
  // Zeigt die Schaltflächen von Apple und Google. Deren Seiten bilden die Tests nach.
  GOOGLE_CLIENT_ID: 'aera-e2e',
  GOOGLE_CLIENT_SECRET: 'geheim',
  APPLE_CLIENT_ID: 'aera.e2e',
  APPLE_TEAM_ID: 'TEAM',
  APPLE_KEY_ID: 'KEY',
  APPLE_PRIVATE_KEY: generateKeyPairSync('ec', { namedCurve: 'P-256' })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString(),
  // Zeigt die Schaltflächen zum Verknüpfen. Die Seiten der Plattformen fängt der Test ab.
  TWITCH_CLIENT_ID: 'aera-e2e',
  TWITCH_CLIENT_SECRET: 'geheim',
  YOUTUBE_CLIENT_ID: 'aera-e2e',
  YOUTUBE_CLIENT_SECRET: 'geheim',
  KICK_CLIENT_ID: 'aera-e2e',
  KICK_CLIENT_SECRET: 'geheim',
  DISCORD_CLIENT_ID: 'aera-e2e',
  DISCORD_CLIENT_SECRET: 'geheim',
  DISCORD_BOT_TOKEN: 'geheim',
  DISCORD_URL: 'http://localhost:4201',
  // Highlights: Spracherkennung und OpenAI sind Nachbildungen, der Ordner muss nur gesetzt sein.
  SPEECH_MODEL_DIR: tmpdir(),
  SPEECH_PROGRAM: join(import.meta.dirname, 'e2e/fake-speech.mjs'),
  CREATOR_AI_MODEL: 'creator-draft-e2e',
  OPENAI_API_KEY: 'geheim',
  OPENAI_BASE_URL: 'http://localhost:4202/v1',
  LINK_ORIGIN: `http://kurz.test:${WEB}`,
};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: env.WEB_ORIGIN,
    locale: 'de-CH',
    // Ihre Anfragen gingen sonst an der eigenen IP-Adresse je Test vorbei (helpers.ts). web-app.spec.ts lässt sie zu.
    serviceWorkers: 'block',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    // Unter .test liegen im Browser die eigenen Domains der Creator und die kurze Domain der Link-Seiten.
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--host-resolver-rules=MAP *.test 127.0.0.1'],
    },
  },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'handy', use: devices['Pixel 7'] },
  ],
  webServer: [
    { command: 'node e2e/fake-scanners.mjs', wait: { stdout: /Prüfdienste laufen/ }, env },
    { command: 'node e2e/fake-discord.mjs', url: `${env.DISCORD_URL}/health`, env },
    { command: 'node e2e/fake-openai.mjs', url: env.OPENAI_BASE_URL, env },
    { command: 'node e2e/fake-stripe.mjs', url: `${STRIPE}/health`, env: { ...env, PORT: '4200' } },
    {
      command: 'node dist/setup-bucket.js && node dist/server.js',
      cwd: '../api',
      url: `http://localhost:${API}/health`,
      env: { ...env, PORT: String(API) },
    },
    { command: 'node dist/index.js', cwd: '../worker', wait: { stdout: /Worker läuft/ }, env },
    {
      command: `pnpm exec next start -p ${WEB}`,
      url: `http://localhost:${WEB}/anmelden`,
      env: process.env.STUDIO_BENCHMARK ? { ...env, NODE_OPTIONS: '--import=./e2e/count-studio.mjs' } : env,
    },
  ],
});
