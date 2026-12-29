import { randomInt } from 'node:crypto';
import { creatorUrl } from '@aera/core/page';
import { createToken, hashToken } from '@aera/core/tokens';
import { z } from 'zod';
import { editing, findPublicCreator } from '../lib/creators';
import {
  liveOffers,
  offerOptions,
  participant,
  participationCookie,
  testResults,
  visitHash,
  type Side,
  type TestRow,
} from '../lib/offer-tests';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const owner = { access: 'user' } as const;
const variant = z.strictObject({
  price_id: z.uuid().toLowerCase(),
  title: z.string().trim().min(1).max(120),
  text: z.string().trim().max(1200),
});
const create = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    a: variant,
    b: variant,
  })
  .refine(({ a, b }) => a.price_id !== b.price_id || a.title !== b.title || a.text !== b.text);
const params = z.object({ id: z.uuid().toLowerCase() });
const stop = z.strictObject({ winner: z.enum(['a', 'b']).nullable() });
const participation = z.strictObject({ choice: z.enum(['open', 'accept', 'skip', 'withdraw']) });

export async function offerTestRoutes(app: App) {
  const { db, env } = app.ctx;
  const live = liveOffers(env.STRIPE_SECRET_KEY);

  app.get('/offer-tests', { config: owner }, async (request) => {
    const { creatorId } = requireCreator(request);
    const creator = await db.creators.findUniqueOrThrow({ where: { id: creatorId } });
    const [tests, options, totals] = await Promise.all([
      db.$queryRaw<
        TestRow[]
      >`select * from offer_tests where creator_id = ${creatorId}::uuid and live=${live} order by created_at desc, id desc`,
      offerOptions(db, creator),
      testResults(db, creatorId, live),
    ]);
    const prices = await db.prices.findMany({
      where: { creator_id: creatorId, id: { in: tests.flatMap((t) => [t.price_a, t.price_b]) } },
      select: {
        id: true,
        currency: true,
        billing_interval: true,
        amount_minor: true,
        tiers: { select: { name: true } },
        products: { select: { name: true } },
      },
    });
    const available = new Set(options.map((o) => o.price.id));
    const lookup = new Map(prices.map((p) => [p.id, p]));
    const items = tests.map((t) => {
      const view = (side: Side) => {
        const price = lookup.get(t[`price_${side}`])!;
        return {
          title: t[`title_${side}`],
          text: t[`text_${side}`],
          name: price.tiers?.name ?? price.products!.name,
          currency: price.currency,
          amount_minor: Number(price.amount_minor),
          billing_interval: price.billing_interval,
          available: available.has(price.id),
          ...totals(t.id, side),
        };
      };
      // Auf der regulären Creator-Domain bleibt das Cookie beim selben Host wie die Kasse.
      const url = creatorUrl(env.WEB_ORIGIN, creator.handle) + '/aktion/test/' + t.id;
      return {
        id: t.id,
        name: t.name,
        created_at: t.created_at,
        ended_at: t.ended_at,
        winner: t.winner,
        url,
        a: view('a'),
        b: view('b'),
      };
    });
    return { items, options, live };
  });

  app.post('/offer-tests', { config: owner, schema: { body: create } }, async (request, reply) => {
    const { name, a, b } = request.body;
    const result = await editing(request, async (tx, creator) => {
      const choices = await offerOptions(tx, creator, [a.price_id, b.price_id]);
      const first = choices.find((o) => o.price.id === a.price_id);
      const second = choices.find((o) => o.price.id === b.price_id);
      if (!first || !second) throw invalidField('price_id', 'not_found', 'Preis nicht verfügbar');
      if (first.kind !== second.kind || first.price.currency !== second.price.currency)
        throw invalidField(
          'price_id',
          'unavailable',
          'Wähle zwei kaufbare Angebote derselben Art und Währung',
        );
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        insert into offer_tests (creator_id, live, name, price_a, title_a, text_a, price_b, title_b, text_b)
        values (${creator.id}::uuid,${live},${name},${a.price_id}::uuid,${a.title},${a.text},${b.price_id}::uuid,${b.title},${b.text})
        returning id`;
      return row!;
    });
    return reply.code(201).send(result);
  });

  // Einmal beendet bleibt der Test zu. Der Inhaber kann den Link der gewählten Seite später deaktivieren.
  app.patch('/offer-tests/:id', { config: owner, schema: { params, body: stop } }, async (request, reply) => {
    const { id } = request.params;
    const { winner } = request.body;
    await editing(request, async (tx, creator) => {
      const [row] = await tx.$queryRaw<TestRow[]>`
        select * from offer_tests where creator_id=${creator.id}::uuid and id=${id}::uuid and live=${live} for update`;
      if (!row) throw notFound();
      if (row.ended_at && (winner || !row.winner))
        throw new Problem(409, 'already_ended', 'Dieser Test ist bereits beendet');
      if (winner && !(await offerOptions(tx, creator, [row[`price_${winner}`]])).length)
        throw invalidField('winner', 'unavailable', 'Diese Variante ist nicht mehr verfügbar');
      await tx.$executeRaw`
        update offer_tests set ended_at=coalesce(ended_at,now()), winner=${winner}
        where creator_id=${creator.id}::uuid and id=${id}::uuid`;
    });
    return reply.code(204).send();
  });

  app.post(
    '/creators/:handle/offer-tests/:id',
    {
      config: { fromPages: true, perMinute: 30 },
      schema: { params: params.extend({ handle: z.string().max(60) }), body: participation },
    },
    async (request, reply) => {
      reply.header('cache-control', 'private, no-store');
      const { id, handle } = request.params;
      const { choice } = request.body;
      const creator = await findPublicCreator(db, handle);
      const key = participationCookie(id);
      const hash = visitHash(request, id);
      const cookie = {
        path: '/v1',
        httpOnly: true,
        sameSite: 'lax' as const,
        secure: env.WEB_ORIGIN.startsWith('https:'),
      };
      return db.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<TestRow[]>`
        select * from offer_tests where creator_id=${creator.id}::uuid and id=${id}::uuid and live=${live} for share`;
        if (!row) throw notFound();
        const skip = choice === 'withdraw' || choice === 'skip';
        if (skip && hash) {
          await tx.$executeRaw`delete from offer_test_visits where test_id=${id}::uuid and token_hash=${hash}`;
          reply.clearCookie(key, cookie);
        }
        const [known] =
          hash && !skip
            ? await tx.$queryRaw<{ variant: Side }[]>`
        select variant from offer_test_visits where test_id=${id}::uuid and token_hash=${hash}
          and consented_at > now() - interval '30 days'`
            : [];
        const ended = { state: 'ended', participating: !!known, offer: null };
        if (row.ended_at && !row.winner) return ended;
        const options = await offerOptions(tx, creator, [row.price_a, row.price_b]);
        const find = (side: Side) => options.find((o) => o.price.id === row[`price_${side}`]);
        if (row.winner ? !find(row.winner) : !find('a') || !find('b')) return ended;

        let side: Side = row.winner ?? 'a';
        let participating = !!known;
        if (!row.ended_at && participant(request, creator.id) && !skip) {
          if (known) side = known.variant;
          else if (choice === 'accept') {
            const token = createToken();
            side = randomInt(2) === 0 ? 'a' : 'b';
            await tx.$executeRaw`
            insert into offer_test_visits (creator_id,test_id,token_hash,variant)
            values (${creator.id}::uuid,${id}::uuid,${hashToken(token)},${side})`;
            reply.setCookie(key, token, { ...cookie, maxAge: 30 * 24 * 3600 });
            participating = true;
          } else return { state: 'choice', participating: false, offer: null };
        }
        return {
          state: 'offer',
          participating,
          offer: {
            ...find(side)!,
            title: row[`title_${side}`],
            text: row[`text_${side}`],
            measured: participating && !row.ended_at && participant(request, creator.id),
          },
        };
      });
    },
  );
}
