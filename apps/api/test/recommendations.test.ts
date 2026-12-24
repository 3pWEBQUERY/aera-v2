import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as page } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

async function creator() {
  const c = await page(h);
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
  const ask = (address: string, note?: string) => c.request('POST', '/v1/recommendations', { address, note });
  const list = async () => (await c.request('GET', '/v1/recommendations')).json().items;
  const shown = async () =>
    (await h.browser().request('GET', `/v1/creators/${c.handle}`)).json().recommendations;
  return { ...c, ask, list, shown };
}

it('zeigt beide Seiten erst nach der Zusage und blendet beide zusammen wieder aus', async () => {
  const [mira, jon] = [await creator(), await creator()];
  const asked = await mira.ask(`https://${jon.handle}.aera.example`, 'Macht grossartige Beats');
  expect(asked.statusCode).toBe(201);
  const { id } = asked.json();
  expect(h.jobs.at(-1)).toEqual(['recommendation', id]);
  expect(asked.json()).toMatchObject({ status: 'pending', direction: 'sent' });
  expect(await jon.list()).toMatchObject([
    { direction: 'received', partner: { handle: mira.handle }, partner_note: 'Macht grossartige Beats' },
  ]);
  expect([await mira.shown(), await jon.shown()]).toEqual([[], []]);

  // Nur die gefragte Seite kann zusagen.
  const accept = (c: typeof mira) =>
    c.request('POST', `/v1/recommendations/${id}/accept`, { note: 'Echt gut' });
  expect((await accept(mira)).statusCode).toBe(404);
  expect((await accept(jon)).json()).toMatchObject({ status: 'active', note: 'Echt gut' });
  expect(await mira.shown()).toMatchObject([{ handle: jon.handle, note: 'Macht grossartige Beats' }]);
  expect(await jon.shown()).toMatchObject([{ handle: mira.handle, note: 'Echt gut' }]);
  await mira.request('PATCH', `/v1/recommendations/${id}`, { note: null });
  expect((await mira.shown())[0].note).toBeNull();

  await h.db.creators.update({ where: { id: jon.id }, data: { status: 'suspended' } });
  expect(await mira.shown()).toEqual([]);
  await h.db.creators.update({ where: { id: jon.id }, data: { status: 'published' } });

  expect((await jon.request('DELETE', `/v1/recommendations/${id}`)).statusCode).toBe(204);
  expect([await mira.shown(), await jon.shown(), await mira.list()]).toEqual([[], [], []]);
});

it('lässt nach einer Absage nur die andere Seite nochmals fragen', async () => {
  const [mira, jon] = [await creator(), await creator()];
  const { id } = (await mira.ask(jon.handle)).json();
  expect(code(await mira.ask(jon.handle))).toEqual([409, 'already_recommended']);
  expect(code(await jon.ask(mira.handle))).toEqual([409, 'already_recommended']);
  await jon.request('DELETE', `/v1/recommendations/${id}`);
  expect(code(await mira.ask(jon.handle))).toEqual([409, 'recommendation_declined']);
  expect((await jon.ask(mira.handle)).statusCode).toBe(201);
});

it('weist unbekannte Adressen, die eigene Seite und zu viele Anfragen ab', async () => {
  const mira = await creator();
  expect((await mira.ask('gibtesnicht')).json().errors[0].code).toBe('not_found');
  expect((await mira.ask(mira.handle)).json().errors[0].code).toBe('own_page');
  const others = await Promise.all(Array.from({ length: 11 }, () => creator()));
  await h.db.creator_recommendations.createMany({
    data: others.slice(1).map((other) => ({ creator_id: mira.id, partner_id: other.id, status: 'ended' })),
  });
  expect(code(await mira.ask(others[0]!.handle))).toEqual([409, 'too_many_requests_open']);
  await h.db.creators.update({ where: { id: mira.id }, data: { status: 'draft' } });
  expect(code(await mira.ask(others[0]!.handle))).toEqual([409, 'page_not_published']);
});
