import { checkDueDomains } from '@aera/db/domains';
import type { DomainProbe } from '@aera/core/dns';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { code, createHarness, DOMAINS_TOKEN, type Harness } from './harness';

/** So sieht die Welt draussen aus. */
const world: { dns: Awaited<ReturnType<DomainProbe['dns']>>; certificate: boolean } = {
  dns: 'no_record',
  certificate: false,
};
const probe: DomainProbe = {
  addresses: async () => ['203.0.113.7'],
  dns: async () => world.dns,
  certificate: async () => world.certificate,
};
let h: Harness;
beforeAll(async () => {
  h = await createHarness({ domains: probe });
});
afterAll(() => h?.close());
beforeEach(() => Object.assign(world, { dns: 'no_record', certificate: false }));

let count = 0;
async function creator({ secondFactor = true } = {}) {
  const handle = `domain${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  for (const [n, body] of [
    [1, { name: 'Mira Vale', handle, birth_date: '1996-03-14' }],
    [2, { creator_types: ['music'] }],
    [3, { features: [] }],
    [4, { accent_color: '#3b5bdb' }],
    [5, { kind: 'tier', tier_name: 'Backstage', monthly_price: { amount_minor: 500, currency: 'CHF' } }],
  ] as const)
    expect((await client.request('PUT', `/v1/onboarding/steps/${n}`, body)).statusCode).toBe(200);
  const { id } = await h.db.creators.findUniqueOrThrow({ where: { handle } });
  await h.db.creators.update({ where: { id }, data: { status: 'published', published_at: new Date() } });
  if (secondFactor)
    await h.db.sessions.updateMany({
      where: { user_id: client.user.id },
      data: { mfa_verified_at: new Date() },
    });
  const add = (hostname: string) => client.request('POST', '/v1/domains', { hostname });
  const check = async (domain: { id: string }) =>
    (await client.request('POST', `/v1/domains/${domain.id}/check`)).json();
  /** Domain, die schon läuft. */
  const active = async (hostname: string) => {
    Object.assign(world, { dns: null, certificate: true });
    return check((await add(hostname)).json());
  };
  const url = async () => (await h.browser().request('GET', `/v1/creators/${handle}`)).json().url;
  return { ...client, id, handle, add, check, active, url };
}

const list = async (token = DOMAINS_TOKEN) =>
  h.browser().request('GET', '/internal/domains', undefined, { authorization: `Bearer ${token}` });

describe('Eigene Domain (S-2)', () => {
  it('führt vom DNS-Eintrag über das Zertifikat zur aktiven Domain', async () => {
    const c = await creator();
    const added = await c.add(' https://Mira.ch/ ');
    expect(added.statusCode).toBe(201);
    const domain = added.json();
    expect(domain).toMatchObject({
      hostname: 'mira.ch',
      status: 'pending_dns',
      dns_records: [
        { type: 'A', name: 'mira.ch', value: '203.0.113.7' },
        { type: 'TXT', name: '_ovateo.mira.ch' },
      ],
      is_primary: false,
    });
    expect(await c.check(domain)).toMatchObject({ status: 'pending_dns', failure_reason: 'no_record' });
    expect((await list()).body).not.toContain('mira.ch');

    world.dns = null;
    expect(await c.check(domain)).toMatchObject({ status: 'issuing_certificate', failure_reason: null });
    // Erst jetzt darf der Server ein Zertifikat holen.
    expect((await list()).body).toContain('mira.ch\n');
    expect((await h.browser().request('GET', '/v1/hosts/mira.ch')).statusCode).toBe(404);
    expect(await c.url()).toBe(`https://${c.handle}.aera.example`);

    world.certificate = true;
    await checkDueDomains(h.db, probe);
    expect((await c.request('GET', '/v1/domains')).json().items).toMatchObject([
      { status: 'active', is_primary: true },
    ]);
    expect(await c.url()).toBe('https://mira.ch');
    expect((await c.request('GET', '/v1/creators/me')).json().url).toBe('https://mira.ch');

    // Eine zweite Domain führt zur ersten und übernimmt, wenn die erste gelöscht wird.
    const www = await c.active('www.mira.ch');
    expect(www.dns_records[0]).toEqual({ type: 'CNAME', name: 'www.mira.ch', value: 'aera.example' });
    const host = async () => (await h.browser().request('GET', '/v1/hosts/www.mira.ch')).json();
    expect(await host()).toEqual({ handle: c.handle, primary: 'mira.ch' });
    expect((await c.request('DELETE', `/v1/domains/${domain.id}`)).statusCode).toBe(204);
    expect(await host()).toEqual({ handle: c.handle, primary: 'www.mira.ch' });
  });

  it('verlangt den zweiten Faktor und eine freie, echte Domain', async () => {
    const [mine, other] = [await creator(), await creator()];
    const plain = await creator({ secondFactor: false });
    expect(code(await plain.add('ohne-faktor.ch'))).toEqual([403, 'mfa_required']);
    for (const wrong of ['kein-punkt', '203.0.113.9', 'a b.ch'])
      expect((await mine.add(wrong)).statusCode).toBe(422);
    expect(code(await mine.add('mira.aera.example'))).toEqual([409, 'domain_reserved']);
    await other.active('vergeben.ch');
    expect(code(await mine.add('vergeben.ch'))).toEqual([409, 'domain_taken']);
    // Wer nur Anspruch erhebt, ohne die Einträge zu setzen, hält niemanden auf.
    const claim = (await other.add('beansprucht.ch')).json();
    expect((await mine.add('beansprucht.ch')).statusCode).toBe(201);
    expect(code(await mine.add('beansprucht.ch'))).toEqual([409, 'domain_exists']);
    expect((await other.request('GET', `/v1/domains/${claim.id}`)).statusCode).toBe(404);
    const { id } = (await mine.request('GET', '/v1/domains')).json().items[0];
    expect((await other.request('DELETE', `/v1/domains/${id}`)).statusCode).toBe(404);
    for (let i = 1; i < 5; i++) expect((await mine.add(`mehr${i}.ch`)).statusCode).toBe(201);
    expect(code(await mine.add('zuviel.ch'))).toEqual([409, 'too_many_domains']);
  });

  it('nimmt eine Domain erst nach dem zweiten Ausfall weg', async () => {
    const c = await creator();
    const domain = await c.active('ausfall.ch');
    world.dns = 'unknown';
    expect(await c.check(domain)).toMatchObject({ status: 'active', failure_reason: null });
    world.dns = 'wrong_target';
    expect(await c.check(domain)).toMatchObject({ status: 'active', failure_reason: 'wrong_target' });
    expect(await c.check(domain)).toMatchObject({ status: 'pending_dns', is_primary: false });
    expect(await c.url()).toBe(`https://${c.handle}.aera.example`);
    // Nach einer Woche ohne Einträge sucht niemand mehr von selbst.
    await h.db.custom_domains.update({
      where: { id: domain.id },
      data: { created_at: new Date(Date.now() - 8 * 24 * 3600_000), checked_at: new Date(0) },
    });
    await checkDueDomains(h.db, probe);
    const read = async () => (await c.request('GET', `/v1/domains/${domain.id}`)).json();
    expect(await read()).toMatchObject({ status: 'failed', failure_reason: 'wrong_target' });
    Object.assign(world, { dns: null, certificate: true });
    expect(await c.check(domain)).toMatchObject({ status: 'active', failure_reason: null });
  });

  it('überschreibt mit einer langsamen Prüfung keine neuere', async () => {
    const c = await creator();
    const { id } = (await c.request('POST', '/v1/domains', { hostname: 'langsam.ch' })).json();
    const slow: DomainProbe = {
      ...probe,
      dns: async () => {
        await h.db.custom_domains.update({
          where: { id },
          data: { status: 'active', activated_at: new Date(), failure_reason: null },
        });
        return 'no_record';
      },
    };
    await checkDueDomains(h.db, slow);
    expect((await c.request('GET', `/v1/domains/${id}`)).json()).toMatchObject({ status: 'active' });
  });

  it('nimmt Meldungen nur von aktiven Domains an und zeigt die Liste nur dem Server', async () => {
    const c = await creator();
    await c.active('zaehlt.ch');
    const visit = async (origin: string, referrer?: string) =>
      (await h.browser().request('POST', '/v1/visits', { handle: c.handle, referrer }, { origin }))
        .statusCode;
    expect(await visit('https://zaehlt.ch', 'https://zaehlt.ch/links')).toBe(204);
    expect(await visit('http://zaehlt.ch')).toBe(403);
    expect(await visit('https://nicht-unsere.ch')).toBe(403);
    // Von der eigenen Domain weitergeklickt ist kein neuer Besuch.
    expect(await h.db.analytics_daily.count({ where: { creator_id: c.id, metric: 'visits' } })).toBe(0);
    // Nur Seiten: Konto und Studio bleiben auf der Hauptdomain.
    const foreign = await c.request(
      'PATCH',
      '/v1/creators/me',
      { bio: 'x' },
      { origin: 'https://zaehlt.ch' },
    );
    expect(code(foreign)).toEqual([403, 'origin_mismatch']);
    expect((await list('b'.repeat(32))).statusCode).toBe(401);
  });
});
