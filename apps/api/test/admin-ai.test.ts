import type { AiReport, AiSettings } from '@aera/core/ai';
import { afterEach, expect, it, vi } from 'vitest';
import { creator } from './fans';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

const path = '/v1/admin/ai';
const drafts = path + '/drafts';
const assistant = '/v1/studio/assistant';
const model = 'gpt-6.3-astra';
const input = { kind: 'post', tone: 'warm', locale: 'de', brief: 'Vertrauliches Kurskonzept', consent: true };
const update = { enabled: true, model, dailyLimit: null, revision: 0 };

let h: Harness;
afterEach(async () => {
  vi.unstubAllGlobals();
  await h?.close();
});

/** Der Testschlüssel darf weder einen echten Modellkatalog noch echte Antworten abrufen. */
async function setup(configured = true) {
  const generate = vi.fn(async (body: { model: string; input: string; store: boolean }) =>
    Response.json({
      id: 'resp_ai',
      object: 'response',
      model: body.model,
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Entwurf aus dem Test' }] }],
      usage: {
        input_tokens: 30,
        input_tokens_details: { cached_tokens: 10 },
        output_tokens: 12,
        output_tokens_details: { reasoning_tokens: 4 },
        total_tokens: 42,
      },
    }),
  );
  const provider = vi.fn(async (url: string, init?: RequestInit) => {
    if (new URL(url).pathname === '/v1/models') {
      return Response.json({
        object: 'list',
        data: [model, 'gpt-5.4-mini'].map((id) => ({ id, object: 'model' })),
      });
    }
    return generate(JSON.parse(String(init?.body)));
  });
  vi.stubGlobal('fetch', provider);
  h = await createHarness({ draftAI: configured });
  const admin = await signInStaff(h, 'admin');
  const report = async () => {
    const response = await admin.request('GET', path + '?days=1');
    expect(response.statusCode).toBe(200);
    return response.json<AiReport>();
  };
  return { admin, report, generate, provider };
}

it('verlangt für Auswertung und Modellwechsel eine Adminrolle mit zweitem Faktor', async () => {
  const { admin, provider } = await setup();
  const moderator = await signInStaff(h, 'moderator');
  const unconfirmed = await signInStaff(h, 'admin', { factor: false });
  for (const [method, url, body] of [
    ['GET', path],
    ['PUT', drafts, update],
  ] as const) {
    expect((await h.browser().request(method, url, body)).statusCode).toBe(401);
    expect(code(await moderator.request(method, url, body))).toEqual([403, 'role_required']);
    expect(code(await unconfirmed.request(method, url, body))).toEqual([403, 'mfa_required']);
  }
  expect((await admin.request('PUT', drafts, update, { 'x-csrf-token': undefined })).statusCode).toBe(403);
  expect((await admin.request('GET', path + '?days=366')).statusCode).toBe(400);
  expect((await admin.request('PUT', drafts, { ...update, dailyLimit: 0 })).statusCode).toBe(422);
  expect((await admin.request('PUT', drafts, { ...update, apiKey: 'unzulässig' })).statusCode).toBe(422);
  expect(provider).not.toHaveBeenCalled();
});

it('zeigt die Verwaltung auch ohne Schlüssel und verhindert das Aktivieren', async () => {
  const { admin, report, provider } = await setup(false);
  const initial = await report();
  expect(initial).toMatchObject({ keyConfigured: false, catalogAvailable: false, models: [], usage: [] });
  const { revision } = initial.settings.find((item) => item.feature === 'drafts')!;
  expect(code(await admin.request('PUT', drafts, { ...update, revision }))).toEqual([409, 'ai_disabled']);
  expect(provider).not.toHaveBeenCalled();
});

it('behält das laufende Modell bei fehlendem Zugriff oder einer fehlgeschlagenen Probe', async () => {
  const { admin, report, generate } = await setup();
  const initial = await report();
  const { revision } = initial.settings.find((item) => item.feature === 'drafts')!;
  expect((await admin.request('PUT', drafts, { ...update, revision, model: 'gpt-9.9' })).statusCode).toBe(
    422,
  );
  expect(generate).not.toHaveBeenCalled();
  generate.mockResolvedValueOnce(
    Response.json({ error: { message: 'Privater Anbietertext' } }, { status: 400 }),
  );
  const failure = await admin.request('PUT', drafts, { ...update, revision });
  expect(failure.statusCode).toBe(503);
  expect(failure.body).not.toContain('Privater Anbietertext');
  const current = await report();
  expect(current.settings).toEqual(initial.settings);
  expect(current.usage).toMatchObject([
    {
      model,
      feature: 'drafts',
      requests: 1,
      measured: 0,
      failed: 1,
      priced: 0,
      usdNano: null,
      chfNano: null,
    },
  ]);
});

it('übernimmt Astra sofort, misst die Probe und lässt beim letzten freien Platz nur eine Anfrage durch', async () => {
  const { admin, report, generate } = await setup();
  const initial = await report();
  expect(initial).toMatchObject({ days: 1, keyConfigured: true, catalogAvailable: true, usage: [] });
  expect(initial.models).toContain(model);
  const { revision } = initial.settings.find((item) => item.feature === 'drafts')!;
  await h.db.fx_rates.createMany({
    data: [
      { base: 'EUR', quote: 'USD', rate: '1.10', as_of: new Date(initial.today), source: 'ecb' },
      { base: 'EUR', quote: 'CHF', rate: '0.99', as_of: new Date(initial.today), source: 'ecb' },
    ],
  });
  const change = { ...update, revision, dailyLimit: 2 };
  const response = await admin.request('PUT', drafts, change);
  expect(response.statusCode).toBe(200);
  const saved = response.json<AiSettings>();
  expect(saved).toMatchObject({ ...change, revision: revision + 1, feature: 'drafts' });
  expect((await admin.request('PUT', drafts, change)).statusCode).toBe(409);
  expect(generate).toHaveBeenCalledTimes(1);
  const first = await creator(h);
  const second = await creator(h);
  const attempts = await Promise.all(
    [first, second].map((c) => c.request('POST', assistant + '/draft', input)),
  );
  expect(attempts.map((r) => r.statusCode).sort()).toEqual([200, 429]);
  expect(generate).toHaveBeenCalledTimes(2);
  expect(generate.mock.calls[1]?.[0]).toMatchObject({ model, input: input.brief, store: false });
  const current = await report();
  expect(current.usage).toEqual([
    {
      feature: 'drafts',
      model,
      day: current.today,
      requests: 2,
      succeeded: 2,
      failed: 0,
      measured: 2,
      priced: 2,
      usdNano: '1288000',
      chfNano: '1159200',
      chfPerUsd: 0.9,
      fxDay: initial.today,
      input: 60,
      cached: 20,
      output: 24,
      reasoning: 8,
    },
  ]);
  await h.db.fx_rates.deleteMany({ where: { quote: 'CHF' } });
  expect((await report()).usage[0]).toMatchObject({
    priced: 2,
    usdNano: '1288000',
    chfNano: null,
    fxDay: null,
    chfPerUsd: null,
  });
  const log = await h.db.audit_log.findMany({ where: { action: 'ai.settings' } });
  expect(log).toMatchObject([{ actor_user_id: admin.user.id }]);
  for (const secret of ['dummy', input.brief, 'Entwurf aus dem Test']) {
    expect(JSON.stringify([log, current])).not.toContain(secret);
  }
  const off = await admin.request('PUT', drafts, { ...change, enabled: false, revision: saved.revision });
  expect(off.statusCode).toBe(200);
  expect((await first.request('GET', assistant)).json().ai).toBe(false);
  expect(code(await first.request('POST', assistant + '/draft', input))).toEqual([409, 'ai_disabled']);
  expect(generate).toHaveBeenCalledTimes(2);
});
