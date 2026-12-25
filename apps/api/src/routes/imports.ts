import { IMPORT_MAX_BYTES, readPatreonFile, type PatreonFile } from '@aera/core/patreon';
import { NAME_MAX, PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { hashToken } from '@aera/core/tokens';
import type { creators, DbLike, import_members, imports, offers } from '@aera/db';
import { z } from 'zod';
import { creatorImages, editing, paidOffersVisible } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { setPrices } from '../lib/prices';
import { invalidField, notFound, Problem } from '../lib/problem';
import { tierInclude, tierViews } from '../lib/tiers';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ importId: z.uuid() });
const createBody = z.strictObject({
  source: z.enum(['patreon_api', 'patreon_csv']),
  file_media_id: z.uuid().optional(),
  oauth_code: z.string().max(2000).optional(),
});
const updateBody = z.strictObject({
  tier_mapping: z
    .array(
      z.strictObject({
        import_tier_id: z.uuid(),
        tier_id: z.uuid().nullable().optional(),
        create_tier: z.boolean().optional(),
      }),
    )
    .max(200)
    .optional(),
  // Höchstens die Hälfte, damit auch der kleinste Preis über dem Mindestbetrag von Stripe bleibt.
  discount_percent: z.number().int().min(1).max(50).nullable().optional(),
  discount_months: z.number().int().min(1).max(12).nullable().optional(),
});
const inviteBody = z.strictObject({
  consent_confirmed: z.boolean(),
  member_ids: z.array(z.uuid()).min(1).max(100).optional(),
});

/** Wer noch eine Einladung bekommen kann. */
const open = {
  invited_at: null,
  invite_queued_at: null,
  unsubscribed_at: null,
  joined_subscription_id: null,
};

/** Schema `Import`. Der Stand des Versands ergibt sich aus den Mitgliedern, damit er nie davon abweicht. */
async function importView(db: DbLike, row: imports) {
  const where = { import_id: row.id };
  const [tiers, sizes, members, invited, joined, queued, left] = await Promise.all([
    db.import_tiers.findMany({ where, orderBy: [{ amount_minor: 'asc' }, { name: 'asc' }] }),
    db.import_members.groupBy({ by: ['import_tier_id'], where, _count: true }),
    db.import_members.count({ where }),
    db.import_members.count({ where: { ...where, invited_at: { not: null } } }),
    db.import_members.count({ where: { ...where, joined_subscription_id: { not: null } } }),
    db.import_members.count({ where: { ...where, invited_at: null, invite_queued_at: { not: null } } }),
    db.import_members.count({ where: { ...where, ...open } }),
  ]);
  const size = new Map(sizes.map((s) => [s.import_tier_id, s._count]));
  return {
    id: row.id,
    source: row.source,
    status: queued ? 'inviting' : row.status === 'ready' && invited && !left ? 'done' : row.status,
    tiers: tiers.map((tier) => ({
      id: tier.id,
      name: tier.name,
      amount_minor: tier.amount_minor === null ? null : Number(tier.amount_minor),
      currency: tier.currency,
      member_count: size.get(tier.id) ?? 0,
      tier_id: tier.tier_id,
    })),
    member_count: members,
    invited_count: invited,
    invitable_count: left,
    joined_count: joined,
    discount_percent: row.discount_percent,
    discount_months: row.discount_months,
    error: row.error,
  };
}

const memberView = (row: import_members) => ({
  id: row.id,
  email: row.email,
  name: row.name,
  import_tier_id: row.import_tier_id,
  invited_at: row.invited_at,
  opened_at: row.opened_at,
  joined: row.joined_subscription_id !== null,
  queued: row.invited_at === null && row.invite_queued_at !== null,
  unsubscribed: row.unsubscribed_at !== null,
});

/**
 * Übernimmt die Datei. Je Seite gibt es einen Umzug, dafür sorgt die Sperre in «editing». Wer schon eingeladen ist oder
 * sich abgemeldet hat, behält diesen Stand.
 */
async function store(tx: DbLike, creator_id: string, file: PatreonFile) {
  const before = await tx.imports.findFirst({ where: { creator_id } });
  const { id: import_id } =
    before ?? (await tx.imports.create({ data: { creator_id, source: 'patreon_csv' } }));
  for (const { key, name, amount_minor, currency } of file.tiers) {
    await tx.import_tiers.upsert({
      where: { import_id_external_id: { import_id, external_id: key } },
      create: { creator_id, import_id, external_id: key, name, amount_minor, currency },
      update: { name, amount_minor, currency },
    });
  }
  const { members } = file;
  await tx.$executeRaw`
    insert into import_members (creator_id, import_id, email, name, member_since, import_tier_id)
    select ${creator_id}::uuid, ${import_id}::uuid, m.email, m.name, m.since::date, t.id
    from unnest(
      ${members.map((m) => m.email)}::text[], ${members.map((m) => m.name)}::text[],
      ${members.map((m) => m.since)}::text[], ${members.map((m) => m.tier)}::text[]
    ) as m (email, name, since, tier)
    left join import_tiers t on t.import_id = ${import_id}::uuid and t.external_id = m.tier
    on conflict (import_id, email) do update
      set name = excluded.name, member_since = excluded.member_since, import_tier_id = excluded.import_tier_id
      where import_members.invited_at is null and import_members.invite_queued_at is null
        and import_members.unsubscribed_at is null and import_members.joined_subscription_id is null`;
  // Wer nicht mehr in der Datei steht und nie etwas von uns bekommen hat, verschwindet wieder.
  await tx.$executeRaw`
    delete from import_members where import_id = ${import_id}::uuid and invited_at is null
      and invite_queued_at is null and unsubscribed_at is null
      and email <> all (${members.map((m) => m.email)}::citext[])`;
  await tx.import_tiers.deleteMany({ where: { import_id, import_members: { none: {} } } });
  const unmapped = await tx.import_tiers.count({ where: { import_id, tier_id: null } });
  return tx.imports.update({
    where: { id: import_id },
    data: { status: unmapped ? 'needs_mapping' : 'ready', error: null, updated_at: new Date() },
  });
}

/** Umzug von Patreon (W-1). Zahlungsdaten gibt Patreon nicht heraus, darum schliessen Mitglieder neu ab. */
export async function importRoutes(app: App) {
  const { db, env, storage, sendImportInvites } = app.ctx;

  const findImport = async (tx: DbLike, creator_id: string, id: string) => {
    const row = await tx.imports.findFirst({ where: { id, creator_id } });
    if (!row) throw notFound();
    return row;
  };

  app.get('/imports', { config: { access: 'user' } }, async (request) => {
    const row = await db.imports.findFirst({ where: { creator_id: requireCreator(request).creatorId } });
    return { items: row ? [await importView(db, row)] : [] };
  });

  app.post(
    '/imports',
    { config: { access: 'user', perMinute: 10 }, schema: { body: createBody } },
    async (request, reply) => {
      const { creatorId } = requireCreator(request);
      const { source, file_media_id } = request.body;
      if (source !== 'patreon_csv') throw invalidField('source', 'unsupported', 'Noch nicht verfügbar');
      const media = await db.media_assets.findFirst({
        where: {
          id: file_media_id ?? '00000000-0000-0000-0000-000000000000',
          creator_id: creatorId,
          kind: 'file',
          purpose: 'content',
          file_name: { endsWith: '.csv', mode: 'insensitive' },
          product_files: { none: {} },
          broadcast_attachments: { none: {} },
          message_attachments: { none: {} },
          status: 'ready',
          deleted_at: null,
          post_media: { none: {} },
        },
      });
      if (!media?.storage_key) throw invalidField('file_media_id', 'not_found', 'Diese Datei gibt es nicht');
      try {
        if (Number(media.size_bytes) > IMPORT_MAX_BYTES)
          throw new Problem(422, 'import_too_large', 'Die Datei ist zu gross');
        const file = readPatreonFile(await storage.get(media.storage_key));
        if ('problem' in file)
          throw new Problem(422, `import_${file.problem}`, 'Die Datei enthält keine lesbare Mitgliederliste');
        const row = await editing(request, (tx) => store(tx, creatorId, file));
        return reply.code(201).send(await importView(db, row));
      } finally {
        // Die Datei enthält mehr, als wir brauchen, etwa Postadressen. Sie bleibt nicht liegen.
        await storage.remove([media.storage_key]);
        await db.media_assets.update({ where: { id: media.id }, data: { deleted_at: new Date() } });
      }
    },
  );

  app.get('/imports/:importId', { config: { access: 'user' }, schema: { params } }, async (request) =>
    importView(db, await findImport(db, requireCreator(request).creatorId, request.params.importId)),
  );

  app.patch(
    '/imports/:importId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    async (request) => {
      const { tier_mapping, ...discount } = request.body;
      const row = await editing(request, async (tx, creator, auth) => {
        const current = await findImport(tx, creator.id, request.params.importId);
        const next = { ...current, ...discount };
        if ((next.discount_percent === null) !== (next.discount_months === null))
          throw invalidField(
            next.discount_percent === null ? 'discount_percent' : 'discount_months',
            'required',
            'Zum Rabatt gehören Prozent und Dauer',
          );
        for (const { import_tier_id, tier_id = null, create_tier } of tier_mapping ?? []) {
          const source = await tx.import_tiers.findFirst({
            where: { id: import_tier_id, import_id: current.id },
          });
          if (!source)
            throw invalidField('tier_mapping', 'not_found', 'Diese Stufe steht nicht in der Datei');
          let target = tier_id;
          if (create_tier && !source.tier_id) {
            const last = await tx.tiers.aggregate({
              where: { creator_id: creator.id },
              _max: { rank: true },
            });
            // Vorteile kennt die Datei nicht, darum beginnt die Stufe als Entwurf.
            const made = await tx.tiers.create({
              data: {
                creator_id: creator.id,
                name: source.name.slice(0, NAME_MAX),
                rank: (last._max.rank ?? 0) + 1,
                status: 'draft',
              },
            });
            const amount_minor = Number(source.amount_minor ?? 0);
            if (
              source.currency === creator.default_currency &&
              amount_minor >= PRICE_MIN &&
              amount_minor <= PRICE_MAX
            )
              await setPrices(tx, creator, auth, { type: 'tier', id: made.id }, [
                {
                  currency: source.currency as 'CHF' | 'EUR' | 'USD',
                  model: 'fixed',
                  amount_minor,
                  billing_interval: 'month',
                },
              ]);
            await enableFeature(tx, creator.id, 'memberships');
            target = made.id;
          } else if (create_tier) target = source.tier_id;
          else if (
            tier_id &&
            !(await tx.tiers.count({
              where: { id: tier_id, creator_id: creator.id, status: { not: 'archived' } },
            }))
          )
            throw invalidField('tier_mapping', 'not_found', 'Diese Stufe gibt es nicht');
          await tx.import_tiers.update({ where: { id: source.id }, data: { tier_id: target } });
        }
        return tx.imports.update({
          where: { id: current.id },
          // Wer eine Stufe bewusst nicht zuordnet, lädt diese Mitglieder ohne bestimmte Stufe ein.
          data: { ...discount, ...(tier_mapping && { status: 'ready' }), updated_at: new Date() },
        });
      });
      return importView(db, row);
    },
  );

  app.get(
    '/imports/:importId/members',
    { config: { access: 'user' }, schema: { params, querystring: pageQuery } },
    async (request) => {
      const { id } = await findImport(db, requireCreator(request).creatorId, request.params.importId);
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.import_members.findMany({ where: { ...where, import_id: id }, ...args });
      return page(rows, request.query.limit, memberView);
    },
  );

  app.post(
    '/imports/:importId/invite',
    {
      config: { access: 'second_factor', perMinute: 10 },
      schema: { params, body: inviteBody },
    },
    async (request, reply) => {
      const { consent_confirmed, member_ids } = request.body;
      if (!consent_confirmed)
        throw invalidField(
          'consent_confirmed',
          'required',
          'Bestätige, dass du diese Leute anschreiben darfst',
        );
      const { row, ids } = await editing(request, async (tx, creator) => {
        const row = await findImport(tx, creator.id, request.params.importId);
        if (row.status !== 'ready')
          throw new Problem(409, 'import_not_mapped', 'Zuerst kommt die Zuordnung der Stufen');
        if (creator.status !== 'published')
          throw new Problem(409, 'page_not_published', 'Die Seite ist noch nicht veröffentlicht');
        // Ohne Auszahlung ist die Stufe auf der Seite nicht zu sehen, die Einladung führte ins Leere.
        if (!(await paidOffersVisible(tx, creator.id)))
          throw new Problem(409, 'payouts_missing', 'Die Auszahlung ist noch nicht eingerichtet');
        const where = {
          import_id: row.id,
          ...open,
          ...(member_ids && { id: { in: member_ids } }),
        };
        const hidden = await tx.import_members.count({
          where: { ...where, import_tiers: { tiers: { status: { not: 'published' } } } },
        });
        if (hidden)
          throw new Problem(
            409,
            'tier_not_published',
            'Eine zugeordnete Stufe ist noch nicht veröffentlicht',
          );
        const ids = (await tx.import_members.findMany({ where, select: { id: true } })).map((m) => m.id);
        const now = new Date();
        await tx.import_members.updateMany({ where, data: { invite_queued_at: now } });
        return {
          ids,
          row: await tx.imports.update({ where: { id: row.id }, data: { consent_confirmed_at: now } }),
        };
      });
      try {
        await sendImportInvites(ids);
      } catch (err) {
        await db.import_members.updateMany({
          where: { id: { in: ids }, invited_at: null },
          data: { invite_queued_at: null },
        });
        throw err;
      }
      return reply.code(202).send(await importView(db, row));
    },
  );

  /** Schema `Invite`. */
  async function inviteView(
    kind: 'patreon' | 'win_back',
    creator: creators,
    tierId: string | null | undefined,
    given: offers | null,
    email: string,
  ) {
    const [images, tier] = await Promise.all([
      creatorImages(db, env, creator),
      tierId
        ? db.tiers.findFirst({ where: { id: tierId, status: 'published' }, include: tierInclude })
        : null,
    ]);
    const valid = given && !given.redeemed_at && (given.expires_at ?? new Date()) >= new Date();
    const offer = valid ? given : null;
    return {
      kind,
      creator: {
        id: creator.id,
        handle: creator.handle,
        name: creator.name,
        bio: creator.bio,
        default_currency: creator.default_currency,
        ...images,
        following: false,
        email_opt_in: false,
        membership_tier_id: null,
      },
      tier: tier && (await tierViews(db, env, [tier]))[0],
      percent_off: offer && offer.percent_off / 100,
      duration_months: offer && offer.duration_months,
      email_hint: email.replace(/^(.)[^@]*/, '$1…'),
    };
  }

  /** Persönlicher Link aus einer E-Mail: Einladung aus dem Umzug von Patreon oder Angebot zur Rückkehr (B-4). */
  app.get(
    '/invites/:token',
    { config: { perMinute: 30 }, schema: { params: z.object({ token: z.string().min(1).max(200) }) } },
    async (request) => {
      const hash = hashToken(request.params.token);
      const back = await db.offers.findUnique({
        where: { token_hash: hash },
        include: {
          creators: true,
          users: true,
          subscriptions_offers_creator_id_won_back_fromTosubscriptions: true,
        },
      });
      if (back?.creators.status === 'published' && back.users?.email) {
        const from = back.subscriptions_offers_creator_id_won_back_fromTosubscriptions;
        return inviteView('win_back', back.creators, from?.tier_id, back, back.users.email);
      }
      const member = await db.import_members.findUnique({
        where: { invite_token_hash: hash },
        include: { imports: { include: { creators: true } }, import_tiers: true, offers: true },
      });
      const creator = member?.imports.creators;
      if (!member || creator?.status !== 'published') throw notFound();
      if (!member.opened_at)
        await db.import_members.update({ where: { id: member.id }, data: { opened_at: new Date() } });
      return inviteView('patreon', creator, member.import_tiers?.tier_id, member.offers, member.email);
    },
  );
}
