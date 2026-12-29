import { handleOf, PRODUCT_TEXT_MAX, toSlug } from '@aera/core/page';
import { BUNDLE_MAX, BUNDLE_PARTNERS_MAX } from '@aera/core/passes';
import type { BundleEmailJob } from '@aera/core/queues';
import { SPLIT_MAX_BPS, SPLIT_MIN_BPS } from '@aera/core/splits';
import { Prisma, type creators, type DbLike } from '@aera/db';
import { leaveBundles } from '@aera/db/splits';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { bundleInclude, bundleView, isAgreed, isComplete, ownItems } from '../lib/bundles';
import { editing, requireOwnImage } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { namedPageArgs, page, searchPageQuery } from '../lib/pagination';
import { partnerView } from '../lib/partners';
import { fixedPrices, priceView, setPrices } from '../lib/prices';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { uniqueSlug } from '../lib/slug';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const fields = {
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(PRODUCT_TEXT_MAX).nullable(),
  cover_media_id: z.uuid().nullable(),
  status: z.enum(['draft', 'published', 'archived']),
  prices: fixedPrices,
  product_ids: z
    .array(z.uuid())
    .max(BUNDLE_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Jedes Produkt nur einmal'),
  course_ids: z
    .array(z.uuid())
    .max(BUNDLE_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Jeden Kurs nur einmal'),
};
const createBody = z.strictObject(fields).partial().required({ name: true });
const updateBody = z.strictObject(fields).partial();
const params = z.object({ bundleId: z.uuid() });
const partnerBody = z.strictObject({
  /** Adresse der Seite, die mitmachen soll. */
  to: z.string().trim().min(1).max(254),
  share_bps: z.int().min(SPLIT_MIN_BPS).max(SPLIT_MAX_BPS),
});
const offerParams = z.object({ bundlePartnerId: z.uuid() });
const acceptBody = z.strictObject({
  product_ids: fields.product_ids.min(1),
  /** Aus dem Angebot. Hat sich der Preis inzwischen geändert, gilt die Zusage nicht. */
  invited_at: z.coerce.date(),
});

async function findBundle(db: DbLike, creator_id: string, id: string) {
  const bundle = await db.bundles.findFirst({ where: { id, creator_id }, include: bundleInclude });
  if (!bundle) throw notFound();
  return bundle;
}

const freeSlug = (db: DbLike, creator_id: string, name: string, own?: string) =>
  uniqueSlug(toSlug(name) || 'bundle', (startsWith) =>
    db.bundles.findMany({
      where: { creator_id, slug: { startsWith }, id: { not: own } },
      select: { slug: true },
    }),
  );

/** Bundles aus mehreren Produkten und Kursen zu einem gemeinsamen Festpreis (E-9). */
export async function bundleRoutes(app: App) {
  const { db, env, redis, sendBundleEmail } = app.ctx;

  /** Ersetzt, was eine Seite in das Bundle gibt. Die Produkte der anderen bleiben, die des Besitzers stehen vorne. */
  async function setItems(
    tx: DbLike,
    bundle: { id: string; creator_id: string },
    creator_id: string,
    ids: string[],
  ) {
    const bundle_id = bundle.id;
    const usable = await tx.products.count({
      where: {
        id: { in: ids },
        creator_id,
        kind: { notIn: ['physical', 'custom'] },
        status: { not: 'archived' },
        deleted_at: null,
      },
    });
    if (usable !== ids.length) throw invalidField('product_ids', 'not_found', 'Dieses Produkt gibt es nicht');
    await tx.bundle_items.deleteMany({ where: { bundle_id, product_creator_id: creator_id } });
    const others = await tx.bundle_items.count({ where: { bundle_id } });
    const courses = await tx.bundle_courses.count({ where: { bundle_id } });
    if (others + courses + ids.length > BUNDLE_MAX)
      throw invalidField('product_ids', 'too_many', `Zusammen höchstens ${BUNDLE_MAX} Teile`);
    const from = creator_id === bundle.creator_id ? 0 : BUNDLE_MAX;
    await tx.bundle_items.createMany({
      data: ids.map((product_id, i) => ({
        creator_id: bundle.creator_id,
        bundle_id,
        product_id,
        product_creator_id: creator_id,
        position: from + i,
      })),
    });
  }

  async function setCourses(tx: DbLike, creator_id: string, bundle_id: string, ids: string[]) {
    const usable = await tx.courses.count({
      where: { id: { in: ids }, creator_id, status: { not: 'archived' } },
    });
    if (usable !== ids.length) throw invalidField('course_ids', 'not_found', 'Diesen Kurs gibt es nicht');
    await tx.bundle_courses.deleteMany({ where: { bundle_id } });
    await tx.bundle_courses.createMany({
      data: ids.map((course_id, position) => ({ creator_id, bundle_id, course_id, position })),
    });
  }

  /**
   * Beim Veröffentlichen muss alles da sein. Verschwindet später ein Produkt, ruht das Bundle von selbst. Fehlt nur noch
   * die Zusage eines Partners, geht es in den Shop, sobald sie da ist.
   */
  async function checked(tx: DbLike, creator: creators, id: string, publishing: boolean) {
    const bundle = await findBundle(tx, creator.id, id);
    if (bundle.bundle_items.length + bundle.bundle_courses.length > BUNDLE_MAX)
      throw invalidField('product_ids', 'too_many', `Ein Bundle hat höchstens ${BUNDLE_MAX} Teile`);
    if (publishing) {
      if (isAgreed(bundle) ? !isComplete(bundle) : !ownItems(bundle).length && !bundle.bundle_courses.length)
        throw invalidField(
          'product_ids',
          'missing',
          'Ein Bundle braucht mehrere veröffentlichte Produkte oder Kurse',
        );
      if (!bundle.prices.some((price) => price.currency === creator.default_currency))
        throw invalidField('prices', 'missing', 'Der Preis fehlt');
    }
    return bundleView(tx, env, bundle);
  }

  app.get(
    '/bundles',
    { config: { access: 'user' }, schema: { querystring: searchPageQuery } },
    async (request) => {
      const { where, ...args } = namedPageArgs(request.query);
      const rows = await db.bundles.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId, status: { not: 'archived' } },
        include: bundleInclude,
        ...args,
      });
      const list = page(rows, request.query.limit, (row) => row);
      return { ...list, items: await Promise.all(list.items.map((row) => bundleView(db, env, row))) };
    },
  );

  app.post(
    '/bundles',
    { config: { access: 'user' }, schema: { body: createBody } },
    async (request, reply) => {
      const { prices = [], product_ids = [], course_ids = [], ...data } = request.body;
      const view = await editing(request, async (tx, creator, auth) => {
        if (data.cover_media_id) await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
        const { id } = await tx.bundles.create({
          data: { ...data, slug: await freeSlug(tx, creator.id, data.name), creator_id: creator.id },
        });
        await setCourses(tx, creator.id, id, course_ids);
        await setItems(tx, { id, creator_id: creator.id }, creator.id, product_ids);
        await setPrices(tx, creator, auth, { type: 'bundle', id }, prices);
        await enableFeature(tx, creator.id, 'shop');
        return checked(tx, creator, id, data.status === 'published');
      });
      return reply.code(201).send(view);
    },
  );

  app.patch(
    '/bundles/:bundleId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    async (request) => {
      const { view, asked } = await editing(request, async (tx, creator, auth) => {
        const { prices, product_ids, course_ids, ...data } = request.body;
        const { id, ...bundle } = await findBundle(tx, creator.id, request.params.bundleId);
        if (data.cover_media_id && data.cover_media_id !== bundle.cover_media_id)
          await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
        // Solange niemand die Adresse kennt, folgt sie dem Namen.
        const slug =
          bundle.status === 'draft' && data.name && data.name !== bundle.name
            ? await freeSlug(tx, creator.id, data.name, id)
            : undefined;
        await tx.bundles.update({ where: { id }, data: { ...data, slug } });
        // Zuerst die Kurse: setItems zählt sie mit.
        if (course_ids) await setCourses(tx, creator.id, id, course_ids);
        if (product_ids) await setItems(tx, { id, creator_id: creator.id }, creator.id, product_ids);
        const asked = prices && (await setPrices(tx, creator, auth, { type: 'bundle', id }, prices));
        const live = (data.status ?? bundle.status) === 'published';
        return {
          asked: asked ? await askAgain(tx, id) : [],
          view: await checked(
            tx,
            creator,
            id,
            live && Boolean(data.status || prices || product_ids || course_ids),
          ),
        };
      });
      await Promise.all(asked.map((id) => sendBundleEmail({ id, event: 'changed' })));
      return view;
    },
  );

  /** Der Preis ist neu: Jeder Partner sagt nochmals zu. Ergibt, wer schon zugesagt hatte und es erfahren muss. */
  async function askAgain(tx: DbLike, bundle_id: string) {
    const rows = await tx.bundle_partners.findMany({ where: { bundle_id, status: 'active' } });
    await tx.bundle_partners.updateMany({
      where: { bundle_id, status: { in: ['invited', 'active'] } },
      data: { status: 'invited', invited_at: new Date() },
    });
    return rows.map((row) => row.id);
  }

  /** Käufer behalten den Inhalt. */
  app.delete(
    '/bundles/:bundleId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const left = await editing(request, async (tx, creator) => {
        const { id, bundle_partners } = await findBundle(tx, creator.id, request.params.bundleId);
        await leaveBundles(tx, Prisma.sql`p.bundle_id = ${id}::uuid`);
        await tx.bundles.update({ where: { id }, data: { status: 'archived' } });
        return bundle_partners.filter((row) => row.accepted_at);
      });
      await Promise.all(left.map(({ id }) => sendBundleEmail({ id, event: 'ended_by_creator' })));
      return reply.code(204).send();
    },
  );

  /** Lädt eine Seite ein, bei diesem Bundle mitzumachen (P-2). Bis zur Zusage ruht es. */
  app.post(
    '/bundles/:bundleId/partners',
    { config: { access: 'second_factor' }, schema: { params, body: partnerBody } },
    async (request, reply) => {
      await rateLimit(redis, `bundle-invite:${requireCreator(request).creatorId}`, 30, 24 * 3600);
      const { to, share_bps } = request.body;
      const { id, view } = await editing(request, async (tx, creator, { userId }) => {
        const bundle = await findBundle(tx, creator.id, request.params.bundleId);
        if (bundle.status === 'archived') throw notFound();
        const handle = handleOf(env.WEB_ORIGIN, to);
        const partner = handle && (await tx.creators.findFirst({ where: { handle, status: 'published' } }));
        if (!partner) throw invalidField('to', 'not_found', 'Diese Seite gibt es nicht');
        if (partner.id === creator.id) throw invalidField('to', 'own_page', 'Das ist die eigene Seite');
        const others = bundle.bundle_partners;
        if (others.some((row) => row.partner_id === partner.id))
          throw invalidField('to', 'taken', 'Diese Seite ist schon dabei');
        if (others.length >= BUNDLE_PARTNERS_MAX)
          throw new Problem(409, 'too_many_partners', `Höchstens ${BUNDLE_PARTNERS_MAX} Partner je Bundle`);
        const taken = others.reduce((sum, row) => sum + row.share_bps, 0);
        if (taken + share_bps > SPLIT_MAX_BPS)
          throw invalidField(
            'share_bps',
            'too_much',
            `Zusammen höchstens ${SPLIT_MAX_BPS / 100} %, vergeben sind schon ${taken / 100} %`,
          );
        const { id } = await tx.bundle_partners.create({
          data: {
            creator_id: creator.id,
            bundle_id: bundle.id,
            partner_id: partner.id,
            share_bps,
            invited_by: userId,
            invited_at: new Date(),
          },
        });
        await audit(tx, request, {
          action: 'bundle.invite',
          actor_kind: 'creator',
          target_type: 'bundle',
          target_id: bundle.id,
          creator_id: creator.id,
          details: { partner_id: partner.id, share_bps },
        });
        return { id, view: await bundleView(tx, env, await findBundle(tx, creator.id, bundle.id)) };
      });
      await sendBundleEmail({ id, event: 'invited' });
      return reply.code(201).send(view);
    },
  );

  /** Zieht eine Einladung zurück oder trennt sich von einem Partner; dann kommt das Bundle aus dem Shop. */
  app.delete(
    '/bundles/:bundleId/partners/:bundlePartnerId',
    { config: { access: 'user' }, schema: { params: params.extend(offerParams.shape) } },
    async (request) => {
      const { bundleId, bundlePartnerId } = request.params;
      const { row, view } = await editing(request, async (tx, creator) => {
        const bundle = await findBundle(tx, creator.id, bundleId);
        const row = bundle.bundle_partners.find(({ id }) => id === bundlePartnerId);
        if (!row) throw notFound();
        await leaveBundles(tx, Prisma.sql`p.id = ${row.id}::uuid`);
        return { row, view: await bundleView(tx, env, await findBundle(tx, creator.id, bundleId)) };
      });
      if (row.accepted_at) await sendBundleEmail({ id: row.id, event: 'ended_by_creator' });
      return view;
    },
  );

  const offerInclude = {
    bundles: { include: bundleInclude },
  } satisfies Prisma.bundle_partnersInclude;
  type OfferRow = Prisma.bundle_partnersGetPayload<{ include: typeof offerInclude }>;

  /** Schema `BundleOffer`: ein gemeinsames Bundle aus der Sicht eines Partners. */
  const offerView = async (row: OfferRow) => ({
    id: row.id,
    status: row.status,
    changed: row.status === 'invited' && row.accepted_at !== null,
    name: row.bundles.name,
    description: row.bundles.description,
    prices: row.bundles.prices.map((price) => priceView(price)),
    seller: await partnerView(db, env, row.bundles.creators),
    share_bps: row.share_bps,
    product_ids: row.bundles.bundle_items
      .filter((item) => item.product_creator_id === row.partner_id)
      .map((item) => item.product_id),
    others: [
      ...row.bundles.bundle_items
        .filter((item) => item.product_creator_id !== row.partner_id)
        .map((item) => ({ name: item.products.name, creator_name: item.products.creators.name })),
      ...row.bundles.bundle_courses.map((item) => ({
        name: item.courses.name,
        creator_name: row.bundles.creators.name,
      })),
    ],
    on_sale: row.bundles.status === 'published' && isComplete(row.bundles),
    invited_at: row.invited_at,
  });
  const open = { status: { in: ['invited', 'active'] } };

  /** Gemeinsame Bundles, zu denen diese Seite eingeladen ist oder bei denen sie mitmacht. */
  app.get('/me/bundle-offers', { config: { access: 'user' } }, async (request) => {
    const { creatorId: partner_id } = requireAuth(request);
    if (!partner_id) return { items: [] };
    const rows = await db.bundle_partners.findMany({
      where: { partner_id, ...open },
      include: offerInclude,
      orderBy: { id: 'desc' },
    });
    return { items: await Promise.all(rows.map(offerView)) };
  });

  /** Eine Zusage umfasst den Preis, den Anteil und die eigenen Produkte. */
  app.post(
    '/me/bundle-offers/:bundlePartnerId/accept',
    { config: { access: 'second_factor' }, schema: { params: offerParams, body: acceptBody } },
    async (request) => {
      const { creatorId: partner_id } = requireAuth(request);
      const { product_ids, invited_at } = request.body;
      const { bundlePartnerId: id } = request.params;
      const found =
        partner_id && (await db.bundle_partners.findFirst({ where: { id, partner_id, ...open } }));
      if (!found) throw notFound();
      // Ohne Auszahlungskonto bliebe das Geld liegen.
      const account = await db.payout_accounts.findUnique({ where: { creator_id: partner_id } });
      if (!account?.payouts_enabled)
        throw new Problem(409, 'payout_required', 'Zuerst muss die Auszahlung eingerichtet sein');
      const row = await db.$transaction(async (tx) => {
        // Reiht die Zusage mit Änderungen am Bundle auf.
        await tx.$queryRaw`select id from creators where id = ${found.creator_id}::uuid for update`;
        const { count } = await tx.bundle_partners.updateMany({
          where: { id, status: 'invited', invited_at },
          data: { status: 'active', accepted_at: new Date() },
        });
        if (!count) throw new Problem(409, 'offer_changed', 'Das Angebot hat sich geändert');
        const shop = {
          id: { in: product_ids },
          kind: { notIn: ['physical', 'custom'] },
          creator_id: partner_id,
          status: 'published',
          deleted_at: null,
        };
        if ((await tx.products.count({ where: shop })) !== product_ids.length)
          throw invalidField('product_ids', 'not_found', 'Dieses Produkt steht nicht im Shop');
        await setItems(tx, { id: found.bundle_id, creator_id: found.creator_id }, partner_id, product_ids);
        await audit(tx, request, {
          action: 'bundle.accept',
          actor_kind: 'creator',
          target_type: 'bundle',
          target_id: found.bundle_id,
          creator_id: partner_id,
        });
        return tx.bundle_partners.findUniqueOrThrow({ where: { id }, include: offerInclude });
      });
      await sendBundleEmail({ id, event: 'accepted' });
      return offerView(row);
    },
  );

  /** Lehnt ab oder steigt aus. */
  app.delete(
    '/me/bundle-offers/:bundlePartnerId',
    { config: { access: 'user' }, schema: { params: offerParams } },
    async (request, reply) => {
      const { creatorId: partner_id } = requireAuth(request);
      const { bundlePartnerId: id } = request.params;
      const row = partner_id && (await db.bundle_partners.findFirst({ where: { id, partner_id, ...open } }));
      if (!row) throw notFound();
      const event: BundleEmailJob['event'] = row.accepted_at ? 'ended_by_partner' : 'declined';
      const gone = await leaveBundles(
        db,
        Prisma.sql`p.id = ${id}::uuid`,
        row.accepted_at ? 'ended' : 'declined',
      );
      if (!gone.length) throw notFound();
      await sendBundleEmail({ id, event });
      return reply.code(204).send();
    },
  );
}
