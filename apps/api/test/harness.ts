import { readFileSync } from 'node:fs';
import type { PushJob, ReplyEmailJob, SignInEmailJob } from '@aera/core/queues';
import { PROOF_HEADER, solveProof } from '@aera/core/proof';
import { createMemoryStorage } from '@aera/core/testing';
import { createToken, hashToken } from '@aera/core/tokens';
import { createDb } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { Ajv2020 } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import type { LightMyRequestResponse } from 'fastify';
import { Redis } from 'ioredis';
import { TOTP } from 'otpauth';
import { expect } from 'vitest';
import { parse } from 'yaml';
import { buildApp } from '../src/app';
import type { Context } from '../src/context';
import { SavedMethodFailed, type Billing, type CheckoutRequest } from '../src/lib/billing';
import { readEnv } from '../src/env';

/** Hier löst jeder Browser zuerst eine kleine Rechenaufgabe. */
const PROOF_PATHS = /^\/v1\/(auth\/email-link|checkout|creators\/[^/]+\/campaigns\/[^/]+\/waitlist)$/;
export const ORIGIN = 'https://aera.example';
export const WEBHOOK_SECRET = 'whsec_beispiel';
export const DOMAINS_TOKEN = 'a'.repeat(32);
export const spec = parse(readFileSync(new URL('../../../docs/spec/openapi.yaml', import.meta.url), 'utf8'));

const ajv = new Ajv2020({ strict: false });
(addFormats as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema(spec, 'spec');

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Jede Antwort muss zu docs/spec/openapi.yaml passen. */
function checkContract(method: string, url: string, response: LightMyRequestResponse) {
  const path = url.split('?')[0]!;
  const template = Object.keys(spec.paths).find(
    (p) => p === path || new RegExp(`^${p.replace(/\{\w+\}/g, '[^/]+')}$`).test(path),
  );
  const pointer = (s: string) =>
    s.replaceAll('~', '~0').replaceAll('/', '~1').replaceAll('{', '%7B').replaceAll('}', '%7D');
  const operation = template && spec.paths[template][method.toLowerCase()];
  expect(operation, `${method} ${path} fehlt in openapi.yaml`).toBeTruthy();
  const described = operation.responses[response.statusCode];
  expect(described, `${method} ${path} beschreibt keinen Status ${response.statusCode}`).toBeTruthy();
  const type = String(response.headers['content-type'] ?? '').split(';')[0]!;
  if (!response.body) return;
  if (!type.endsWith('json')) {
    expect(described.content, `${method} ${path} beschreibt ${type} nicht`).toHaveProperty([type]);
    return;
  }
  const base =
    described.$ref ??
    `#/paths/${pointer(template!)}/${method.toLowerCase()}/responses/${response.statusCode}`;
  const validate = ajv.compile({ $ref: `spec${base}/content/${pointer(type)}/schema` });
  expect(validate(response.json()), JSON.stringify(validate.errors)).toBe(true);
}

/** Nachbildung der Zahlungen bei Stripe. */
export function createFakeBilling() {
  const checkouts = new Map<string, CheckoutRequest & { status: 'open' | 'complete' | 'expired' }>();
  const subscriptions: Parameters<Billing['subscribe']>[0][] = [];
  const state = {
    checkouts,
    subscriptions,
    prices: 0,
    coupons: [] as object[],
    customers: 0,
    customerLocales: new Map<string, string>(),
    wallets: [] as string[],
    /** Änderungen an Mitgliedschaften, in der Reihenfolge der Aufrufe. */
    changes: [] as unknown[][],
    deferred: false,
    decline: false,
  };
  const billing: Billing = {
    async createCustomer({ locale }) {
      const id = `cus_${++state.customers}`;
      state.customerLocales.set(id, locale);
      return id;
    },
    async setCustomerLocale(id, locale) {
      state.customerLocales.set(id, locale);
    },
    createPrice: async ({ priceId }) => `price_${priceId}_${++state.prices}`,
    createCoupon: async (input) => `coupon_${state.coupons.push(input)}`,
    async startCheckout(input) {
      const id = `cs_${checkouts.size + 1}`;
      checkouts.set(id, { ...input, status: 'open' });
      if (input.hosted) return { id, clientSecret: null, url: `https://checkout.stripe.com/c/pay/${id}` };
      return { id, clientSecret: `${id}_secret` };
    },
    hostedURL: async (id, client = true) =>
      checkouts.get(id)?.hosted === client && checkouts.get(id)?.status === 'open'
        ? `https://checkout.stripe.com/c/pay/${id}`
        : null,
    hostedSetup: async ({ type }) => `https://checkout.stripe.com/c/pay/cs_test_${type}`,
    clientSecret: async (id) =>
      !checkouts.get(id)?.hosted && checkouts.get(id)?.status === 'open' ? `${id}_secret` : null,
    async closeCheckout(id) {
      const session = checkouts.get(id)!;
      if (session.status === 'open') session.status = 'expired';
      return session.status === 'expired';
    },
    async subscribe(input) {
      if (state.decline) throw new SavedMethodFailed('card_declined');
      subscriptions.push(input);
      return `sub_${subscriptions.length}`;
    },
    moveRenewal: async (...change) => void state.changes.push(['move', ...change]),
    applyCoupon: async (...change) => void state.changes.push(['coupon', ...change]),
    setCancel: async (...change) => void state.changes.push(['cancel', ...change]),
    end: async (id) => void state.changes.push(['end', id]),
    previewSwitch: async () => 350,
    async switchNow(...change) {
      if (state.decline) throw new SavedMethodFailed('card_declined');
      state.changes.push(['now', ...change]);
    },
    switchLater: async (...change) => void state.changes.push(['later', ...change]),
    isDeferred: async () => state.deferred,
    async retryInvoice(id) {
      if (state.decline) throw new SavedMethodFailed('card_declined');
      state.changes.push(['retry', id]);
    },
    async startSetup({ customer, type }) {
      state.changes.push(['setup', customer, type]);
      return `seti_${state.changes.length}_secret`;
    },
    useMethod: async (...change) => void state.changes.push(['method', ...change]),
    removeMethod: async (id) => void state.changes.push(['remove', id]),
    invoices: async (id) => [
      {
        id: `in_${id}`,
        paidAt: new Date(),
        amount: 3900,
        currency: 'CHF',
        url: `https://stripe.example/${id}.pdf`,
      },
    ],
    registerWallets: async (host) => void state.wallets.push(host),
  };
  return { state, billing };
}

export async function createHarness(
  options: {
    oauth?: (env: Context['env']) => Context['oauth'];
    identity?: Context['identity'];
    domains?: Context['domains'];
    /** Nachbildung von Twitch, YouTube und Kick. */
    channels?: Context['channels'];
    discord?: Context['discord'];
    queues?: Context['queues'];
    reportFile?: string;
    draftAI?: boolean;
    billing?: Context['billing'];
    payouts?: (env: Context['env']) => Context['payouts'];
  } = {},
) {
  const database = await createTestDatabase();
  // Testdateien laufen gleichzeitig, darum hat jeder Prozess seine eigene Redis-Datenbank (0 bleibt der Entwicklung).
  const redisUrl = `${process.env.TEST_REDIS_URL ?? 'redis://localhost:6379'}/${1 + (Number(process.env.VITEST_POOL_ID ?? 0) % 15)}`;
  const env = readEnv({
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    REDIS_URL: redisUrl,
    WEB_ORIGIN: ORIGIN,
    LINK_ORIGIN: 'https://kurz.example',
    DOMAINS_TOKEN,
    SERVER_REPORT_FILE: options.reportFile,
    ...(options.draftAI && {
      OPENAI_API_KEY: 'dummy',
      OPENAI_BASE_URL: 'http://127.0.0.1:1/v1',
      CREATOR_AI_MODEL: 'test',
    }),
    APP_SECRET: Buffer.alloc(32, 7).toString('base64'),
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    BUCKET_ENDPOINT: 'https://bucket.example',
    BUCKET_NAME: 'aera',
    BUCKET_ACCESS_KEY_ID: 'zugang',
    BUCKET_SECRET_ACCESS_KEY: 'geheim',
    STRIPE_SECRET_KEY: 'sk_test_beispiel',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_ACCOUNT_WEBHOOK_SECRET: WEBHOOK_SECRET,
    RESEND_WEBHOOK_SECRET: WEBHOOK_SECRET,
    APNS_ENABLED: '1',
    VAPID_PRIVATE_KEY: Buffer.alloc(32, 7).toString('base64url'),
  });
  const db = createDb(database.url);
  const redis = new Redis(redisUrl);
  await redis.flushdb();
  const emails: SignInEmailJob[] = [];
  const { files, storage } = createMemoryStorage();
  /** Aufträge an den Worker in der Reihenfolge ihrer Entstehung. */
  const replies: ReplyEmailJob[] = [];
  const pushes: PushJob[] = [];
  const jobs: [name: string, id: string][] = [];
  const collect = (name: string) => async (job: { id: string }) => jobs.push([name, job.id]);
  const app = await buildApp({
    env,
    db,
    redis,
    oauth: options.oauth?.(env) ?? {},
    storage,
    identity: options.identity ?? null,
    billing: options.billing ?? null,
    payouts: options.payouts?.(env) ?? null,
    domains: options.domains ?? {
      addresses: async () => ['203.0.113.7'],
      dns: async () => 'no_record',
      certificate: async () => false,
    },
    channels: options.channels ?? {},
    discord: options.discord ?? null,
    queues: options.queues ?? {
      read: async () => ({ workers: 1, queues: [], failed: [] }),
      close: async () => {},
    },
    sendSignInEmail: async (job) => emails.push(job),
    sendGuardianEmail: collect('guardian'),
    sendModerationEmail: collect('moderation'),
    sendReviewEmail: collect('review'),
    sendGuardianPayoutEmail: collect('guardian_payout'),
    processMedia: collect('media'),
    processFile: collect('file'),
    markDownload: collect('mark'),
    sendImportInvites: async (ids) => ids.forEach((id) => jobs.push(['invite', id])),
    processVideo: collect('video'),
    makeVideoClip: collect('clip'),
    findHighlights: collect('highlights'),
    cutClip: async ({ id }, revision) => jobs.push([`cut_${revision}`, id]),
    sendVideoLimitEmail: async ({ id, percent }) => jobs.push([`limit_${percent}`, id]),
    sendMessageEmail: collect('message'),
    sendCommunityEmail: collect('community'),
    fetchLinkPreview: collect('link_preview'),
    sendReplyEmail: async (job) => {
      replies.push(job);
      return jobs.push(['reply', job.id]);
    },
    sendPush: async (job) => pushes.push(job),
    sendLinkRequestEmail: collect('link_request'),
    sendRequestEmail: async ({ id, event }) => jobs.push([`request_${event}`, id]),
    sendSessionEmail: async ({ id, seat_id, to, event }) =>
      jobs.push([`session_${event}_${to}`, seat_id ?? id]),
    sendCallEmail: async ({ id, to, event }) => jobs.push([`call_${event}_${to}`, id]),
    sendLinkBookingEmail: async ({ id, to, event }) => jobs.push([`${event}_${to}`, id]),
    sendTeamInviteEmail: collect('team_invite'),
    sendBundleEmail: async ({ id, event }) => jobs.push([`bundle_${event}`, id]),
    sendGuestPostEmail: async ({ id, event }) => jobs.push([`guest_post_${event}`, id]),
    sendSplitEmail: async ({ id, event }) => jobs.push([`split_${event}`, id]),
    sendRecommendationEmail: collect('recommendation'),
    sendWaitlistEmail: collect('waitlist'),
    sendDeletionEmail: collect('deletion'),
    sendAccountEmail: async ({ id, change }) => jobs.push([`account_${change}`, id]),
    runExport: async (_name, job) => jobs.push(['export', job.id]),
    speak: async (text, locale) => Buffer.from(`WAV ${locale} ${text}`),
    syncChannel: collect('channel_sync'),
    processNotice: collect('channel_notice'),
    processEvent: collect('event'),
  });
  await app.ready();

  let clients = 0;
  /** Ein Browser mit eigenen Cookies und eigener IP-Adresse. */
  function browser() {
    const cookies: Record<string, string> = {};
    const ip = `10.0.${Math.floor(clients / 250)}.${(clients++ % 250) + 1}`;
    async function request(
      method: Method,
      url: string,
      payload?: object | string,
      headers: Record<string, string | undefined> = {},
    ) {
      const response = await app.inject({
        method,
        url,
        cookies,
        payload,
        headers: Object.fromEntries(
          Object.entries({
            'x-forwarded-for': ip,
            origin: method === 'GET' ? undefined : ORIGIN,
            'x-csrf-token': cookies.csrf,
            ...(method === 'POST' &&
              !(PROOF_HEADER in headers) &&
              PROOF_PATHS.test(url) && { [PROOF_HEADER]: await solveProof(url.replace('/v1', '')) }),
            ...headers,
          }).filter(([, value]) => value !== undefined),
        ),
      });
      for (const c of response.cookies) {
        if (c.value === '') delete cookies[c.name];
        else cookies[c.name] = c.value;
      }
      checkContract(method, url, response);
      return response;
    }
    return { cookies, request };
  }

  async function createLink(
    email: string,
    data: {
      purpose?: string;
      expires_at?: Date;
      guardian_consent_id?: string;
      follow_creator_id?: string;
      follow_email_opt_in?: boolean;
    } = {},
  ) {
    const token = createToken();
    await db.login_tokens.create({
      data: {
        email,
        token_hash: hashToken(token),
        purpose: 'sign_in',
        expires_at: new Date(Date.now() + 60_000),
        ...data,
      },
    });
    return token;
  }

  async function signIn(email: string, client = browser()) {
    const token = await createLink(email);
    const response = await client.request('POST', '/v1/auth/email-link/verify', { token });
    expect(response.statusCode).toBe(200);
    return { ...client, user: response.json() };
  }

  return {
    app,
    db,
    redis,
    emails,
    files,
    jobs,
    /** Antworten auf Kommentare samt Empfänger. */
    replies,
    pushes,
    browser,
    createLink,
    signIn,
    async close() {
      await app.close();
      await db.$disconnect();
      redis.disconnect();
      await database.drop();
    },
  };
}
export type Harness = Awaited<ReturnType<typeof createHarness>>;

export const code = (response: LightMyRequestResponse) => [response.statusCode, response.json().code];

export const totpFrom = (otpauthUrl: string) => {
  const secret = new URL(otpauthUrl).searchParams.get('secret')!;
  // Versatz in Schritten von 30 Sekunden, weil jeder Code nur einmal gilt.
  return (offset = 0) => new TOTP({ secret }).generate({ timestamp: Date.now() + offset * 30_000 });
};
