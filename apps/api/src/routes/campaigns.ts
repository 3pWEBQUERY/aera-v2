import { campaignState, CAMPAIGN_TEXT_MAX, CAMPAIGN_TITLE_MAX, CAMPAIGNS_MAX } from '@aera/core/growth';
import { toSlug } from '@aera/core/page';
import { hashToken } from '@aera/core/tokens';
import type { creators, DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { campaignInclude, campaignViews, publicCampaign } from '../lib/campaigns';
import { editing, findPublicCreator, isOwner, requireOwnImage } from '../lib/creators';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireProof } from '../lib/proof';
import { requestLocale, requestPageLocale } from '../lib/users';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const fields = {
  title: z.string().trim().min(1).max(CAMPAIGN_TITLE_MAX),
  text: z.string().trim().max(CAMPAIGN_TEXT_MAX),
  image_media_id: z.uuid().nullable(),
  offer: z.strictObject({ kind: z.enum(['tier', 'product', 'post']), id: z.uuid() }),
  starts_at: z.iso.datetime({ offset: true }).transform((at) => new Date(at)),
  ends_at: z.iso
    .datetime({ offset: true })
    .transform((at) => new Date(at))
    .nullable(),
};
const createInput = z.strictObject({
  ...fields,
  text: fields.text.default(''),
  image_media_id: fields.image_media_id.default(null),
  ends_at: fields.ends_at.default(null),
});
const updateInput = z.strictObject({ ...fields, status: z.enum(['draft', 'published']) }).partial();
type Offer = z.infer<typeof fields.offer>;
const params = z.object({ campaignId: z.uuid() });
const publicParams = z.object({ handle: z.string().max(60), slug: z.string().max(100) });
/** So lange kommt auf dieselbe Adresse keine zweite Bitte um Bestätigung. */
const CONFIRM_PAUSE = 10 * 60_000;

/** Eigenes Angebot, auch als Entwurf: Die Seite steht oft schon, bevor es fertig ist. */
async function offerColumns(tx: DbLike, creator_id: string, { kind, id }: Offer) {
  const where = { id, creator_id };
  const found =
    kind === 'tier'
      ? await tx.tiers.count({ where: { ...where, status: { not: 'archived' } } })
      : kind === 'product'
        ? await tx.products.count({ where: { ...where, deleted_at: null, status: { not: 'archived' } } })
        : await tx.posts.count({
            where: {
              ...where,
              deleted_at: null,
              status: { not: 'archived' },
              post_access_rules: { some: { kind: 'purchase' } },
            },
          });
  if (!found) throw invalidField('offer', 'not_found', 'Dieses Angebot gibt es nicht');
  return { tier_id: null, product_id: null, post_id: null, [`${kind}_id`]: id };
}

function requireOrder(starts_at: Date, ends_at: Date | null) {
  if (ends_at && ends_at <= starts_at)
    throw invalidField('ends_at', 'too_early', 'Das Ende liegt vor dem Start');
}

/** Aktionsseiten mit Countdown und Warteliste (W-6). */
export async function campaignRoutes(app: App) {
  const { db, env } = app.ctx;
  const view = async (id: string) =>
    (
      await campaignViews(db, env, [
        await db.campaign_pages.findUniqueOrThrow({ where: { id }, include: campaignInclude }),
      ])
    )[0];

  app.get('/campaigns', { config: { access: 'user' } }, async (request) => ({
    items: await campaignViews(
      db,
      env,
      await db.campaign_pages.findMany({
        where: { creator_id: requireCreator(request).creatorId, deleted_at: null },
        include: campaignInclude,
        orderBy: { starts_at: 'desc' },
      }),
    ),
  }));

  app.post(
    '/campaigns',
    { config: { access: 'user' }, schema: { body: createInput } },
    async (request, reply) => {
      const { offer, ...data } = request.body;
      const row = await editing(request, async (tx, { id: creator_id }) => {
        const mine = { creator_id, deleted_at: null };
        if ((await tx.campaign_pages.count({ where: mine })) >= CAMPAIGNS_MAX)
          throw new Problem(409, 'too_many_campaigns', `Höchstens ${CAMPAIGNS_MAX} Aktionsseiten auf einmal`);
        requireOrder(data.starts_at, data.ends_at);
        if (data.image_media_id) await requireOwnImage(tx, creator_id, 'image_media_id', data.image_media_id);
        const target = await offerColumns(tx, creator_id, offer);
        const base = toSlug(data.title) || 'aktion';
        const taken = new Set(
          (
            await tx.campaign_pages.findMany({
              where: { ...mine, slug: { startsWith: base } },
              select: { slug: true },
            })
          ).map(({ slug }) => slug),
        );
        let slug = base;
        for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
        return tx.campaign_pages.create({ data: { ...data, ...target, creator_id, slug } });
      });
      return reply.code(201).send(await view(row.id));
    },
  );

  app.patch(
    '/campaigns/:campaignId',
    { config: { access: 'user' }, schema: { params, body: updateInput } },
    async (request) => {
      const { offer, ...data } = request.body;
      const { campaignId: id } = request.params;
      await editing(request, async (tx, { id: creator_id }) => {
        const row = await tx.campaign_pages.findFirst({ where: { id, creator_id, deleted_at: null } });
        if (!row) throw notFound();
        requireOrder(
          data.starts_at ?? row.starts_at,
          data.ends_at === undefined ? row.ends_at : data.ends_at,
        );
        if (data.image_media_id) await requireOwnImage(tx, creator_id, 'image_media_id', data.image_media_id);
        await tx.campaign_pages.update({
          where: { id },
          data: {
            ...data,
            ...(offer && (await offerColumns(tx, creator_id, offer))),
            updated_at: new Date(),
          },
        });
      });
      return view(id);
    },
  );

  /** Mit der Seite geht auch die Warteliste; ihre Adressen waren nur für diese eine Aktion gedacht. */
  app.delete(
    '/campaigns/:campaignId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { campaignId: id } = request.params;
      await editing(request, async (tx, { id: creator_id }) => {
        const { count } = await tx.campaign_pages.updateMany({
          where: { id, creator_id, deleted_at: null },
          data: { deleted_at: new Date() },
        });
        if (!count) throw notFound();
        await tx.waitlist_entries.deleteMany({ where: { campaign_page_id: id } });
      });
      return reply.code(204).send();
    },
  );

  /** Entwürfe sieht nur der Creator. */
  async function open(request: FastifyRequest, handle: string, slug: string) {
    const creator: creators = await findPublicCreator(db, handle);
    const owner = isOwner(request.auth, creator.id) && creator.status !== 'suspended';
    if (creator.status !== 'published' && !owner) throw notFound();
    const row = await db.campaign_pages.findFirst({
      where: { creator_id: creator.id, slug, deleted_at: null, ...(!owner && { status: 'published' }) },
      include: campaignInclude,
    });
    if (!row) throw notFound();
    return { creator, row };
  }

  app.get('/creators/:handle/campaigns/:slug', { schema: { params: publicParams } }, async (request) => {
    const { creator, row } = await open(request, request.params.handle, request.params.slug);
    return publicCampaign(db, env, creator, row, {
      userId: request.auth?.userId ?? null,
      locale: requestPageLocale(request),
    });
  });

  /**
   * Auf die Warteliste. Angemeldete stehen sofort darauf, alle anderen bestätigen zuerst ihre Adresse. Die Antwort
   * verrät nicht, ob eine Adresse schon darauf steht.
   */
  app.post(
    '/creators/:handle/campaigns/:slug/waitlist',
    {
      config: { fromPages: true, perMinute: 10 },
      schema: {
        params: publicParams,
        body: z.strictObject({
          email: z.string().trim().toLowerCase().max(254).pipe(z.email()).optional(),
        }),
      },
    },
    async (request, reply) => {
      const { creator, row } = await open(request, request.params.handle, request.params.slug);
      if (row.status !== 'published' || campaignState(row) !== 'upcoming')
        throw new Problem(409, 'waitlist_closed', 'Die Warteliste ist geschlossen');
      const entry = { creator_id: creator.id, campaign_page_id: row.id, locale: requestLocale(request) };
      const user = request.auth && (await db.users.findUniqueOrThrow({ where: { id: request.auth.userId } }));
      if (user?.email && !user.is_guest) {
        const confirmed = { user_id: user.id, confirmed_at: new Date() };
        await db.waitlist_entries.upsert({
          where: { campaign_page_id_email: { campaign_page_id: row.id, email: user.email } },
          create: { ...entry, ...confirmed, email: user.email },
          update: confirmed,
        });
        return reply.code(202).send({ status: 'joined' });
      }
      const { email } = request.body;
      if (!email) throw invalidField('email', 'required', 'Die E-Mail fehlt');
      await requireProof(request, `/creators/${request.params.handle}/campaigns/${row.slug}/waitlist`);
      const known = await db.waitlist_entries.findUnique({
        where: { campaign_page_id_email: { campaign_page_id: row.id, email } },
      });
      if (!known) {
        const { count } = await db.waitlist_entries.createMany({
          data: { ...entry, email },
          skipDuplicates: true,
        });
        const made = await db.waitlist_entries.findUniqueOrThrow({
          where: { campaign_page_id_email: { campaign_page_id: row.id, email } },
        });
        if (count) await app.ctx.sendWaitlistEmail({ id: made.id });
      } else if (!known.confirmed_at) {
        // Vielleicht ging die erste E-Mail verloren.
        const { count } = await db.waitlist_entries.updateMany({
          where: { id: known.id, created_at: { lt: new Date(Date.now() - CONFIRM_PAUSE) } },
          data: { created_at: new Date() },
        });
        if (count) await app.ctx.sendWaitlistEmail({ id: known.id });
      }
      return reply.code(202).send({ status: 'confirm' });
    },
  );

  app.delete(
    '/creators/:handle/campaigns/:slug/waitlist',
    { config: { access: 'user', fromPages: true }, schema: { params: publicParams } },
    async (request, reply) => {
      const { userId: user_id } = requireAuth(request);
      const { row } = await open(request, request.params.handle, request.params.slug);
      await db.waitlist_entries.deleteMany({ where: { campaign_page_id: row.id, user_id } });
      return reply.code(204).send();
    },
  );

  /** Hinter dem Link aus der E-Mail: bestätigen oder die Adresse gleich wieder löschen. */
  app.post(
    '/waitlist/:action',
    {
      config: { perMinute: 30 },
      schema: {
        params: z.object({ action: z.enum(['confirm', 'leave']) }),
        body: z.strictObject({ token: z.string().min(1).max(200) }),
      },
    },
    async (request) => {
      const entry = await db.waitlist_entries.findUnique({
        where: { confirm_token_hash: hashToken(request.body.token) },
        include: { campaign_pages: { include: { creators: true } } },
      });
      if (!entry || entry.campaign_pages.deleted_at || entry.campaign_pages.creators.status !== 'published')
        throw new Problem(422, 'link_invalid', 'Der Link ist ungültig');
      if (request.params.action === 'leave') await db.waitlist_entries.delete({ where: { id: entry.id } });
      else if (!entry.confirmed_at)
        await db.waitlist_entries.update({ where: { id: entry.id }, data: { confirmed_at: new Date() } });
      const { title, slug, starts_at, creators: creator } = entry.campaign_pages;
      return { title, slug, starts_at, handle: creator.handle, creator_name: creator.name };
    },
  );
}
