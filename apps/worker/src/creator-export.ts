import { storedLocale, type PageLocale } from '@aera/core/translation';
import { PassThrough } from 'node:stream';
import type { Quiz } from '@aera/core/courses';
import { EXPORT_DAYS, isCreatorExport, type CreatorExport } from '@aera/core/exports';
import { rowJob } from '@aera/core/queues';
import { textBlocks } from '@aera/core/rich-text';
import type { Storage } from '@aera/core/storage';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { Prisma, type creators, type Db, type export_jobs } from '@aera/db';
import { people } from '@aera/db/members';
import { ZipFile } from 'yazl';
import { mailTexts } from './mail-texts';
import { toCsv, type Cell } from './csv';
import { deliver, escapeHtml, renderEmail, type EmailDeps, type EmailText } from './email';
import { texts } from './export-texts';
import { emailBody } from './post-email';

const DAY = 24 * 3600 * 1000;
type Texts = (typeof texts)['de'];
interface Source {
  db: Db;
  storage: Storage;
  job: export_jobs;
  creator: creators;
  zone: string;
  t: Texts;
}

/** Baut den Export eines Creators (ST-5, ST-6), legt ihn in den Bucket und meldet ihn per E-Mail. */
export async function exportCreatorData(deps: EmailDeps & { storage: Storage }, data: unknown) {
  const { db, storage, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const job = await db.export_jobs.findUnique({ where: { id }, include: { creators: true, users: true } });
  if (!job?.creators || !isCreatorExport(job.kind) || !['queued', 'running'].includes(job.status))
    return 'obsolete';
  await db.export_jobs.update({ where: { id }, data: { status: 'running' } });
  const locale = storedLocale(job.users.locale);
  const source = {
    db,
    storage,
    job,
    creator: job.creators,
    zone: job.users.time_zone,
    t: texts[locale === 'de' ? 'de' : 'en'],
  };

  const table = tables[job.kind as keyof typeof tables];
  const storage_key = `exports/${id}.${table ? 'csv' : 'zip'}`;
  if (table) await storage.put(storage_key, await table(source), 'text/csv');
  else await zip(source, storage_key);

  // Von jeder Art bleibt nur der neuste Export liegen, sonst sammeln sich die Medien mehrfach im Bucket.
  const old = await db.export_jobs.findMany({
    where: { creator_id: job.creator_id, kind: job.kind, status: 'ready', id: { not: id } },
  });
  await storage.remove(old.flatMap((o) => o.storage_key ?? []));
  await db.$transaction([
    db.export_jobs.updateMany({
      where: { id: { in: old.map((o) => o.id) } },
      data: { status: 'expired', storage_key: null },
    }),
    db.export_jobs.update({
      where: { id },
      data: { status: 'ready', storage_key, expires_at: new Date(Date.now() + EXPORT_DAYS * DAY) },
    }),
  ]);
  if (job.users.email)
    // Die Datei steht im Studio. Geht nur die E-Mail schief, soll der Auftrag nicht von vorn beginnen.
    await deliver(
      deps,
      { to: job.users.email, ...renderEmail(locale, `${webOrigin}/studio/exporte`, mails[locale]) },
      { kind: 'export_ready', user_id: job.users.id, creator_id: job.creators.id },
    ).catch(() => {});
  return 'ready';
}
const mails: Record<PageLocale, EmailText> = mailTexts(
  {
    subject: 'Dein Export ist bereit',
    intro: ['Die Datei liegt ', `${EXPORT_DAYS} Tage`, ' in deinem Studio bereit.'],
    button: 'Zum Herunterladen',
    note: 'Du hast das nicht angefordert? Melde im Konto unter «Angemeldete Geräte» fremde Geräte ab.',
  },
  (tr) => ({
    subject: tr('Your export is ready'),
    intro: [tr('The file is in your studio for '), tr('{0} days', EXPORT_DAYS), '.'],
    button: tr('Go to download'),
    note: tr('Didn’t request this? Sign out unknown devices under “Signed-in devices” in your account.'),
  }),
);

const money = (minor: bigint | number | null) =>
  minor === null ? null : Number((Number(minor) / 100).toFixed(2));
/** «2026-12-24 18:00» in der Zeitzone des Kontos. Tabellenprogramme erkennen das als Zeitpunkt. */
const moment = (at: Date | null, zone: string) => {
  if (!at) return null;
  const { day, time } = toLocal(at, zone);
  return `${day} ${time}`;
};
const name = (map: Record<string, string>, key: string) => map[key] ?? key;

/** Grenzen des gewählten Zeitraums; das Ende zählt nicht mehr dazu. */
function period({ job, zone }: Source) {
  const day = (at: Date) => at.toISOString().slice(0, 10);
  return {
    gte: job.period_start ? fromLocal(day(job.period_start), '00:00', zone) : undefined,
    lt: job.period_end ? fromLocal(addDays(day(job.period_end), 1), '00:00', zone) : undefined,
  };
}

async function membersTable({ db, creator, zone, t }: Source) {
  const rows = await db.$queryRaw<
    {
      name: string | null;
      email: string | null;
      status: string;
      tier: string | null;
      member_since: Date;
      months: number;
      spent: Record<string, number> | null;
    }[]
  >`
    select p.name, p.email, p.status, t.name as tier, p.member_since, p.months, (
      select jsonb_object_agg(currency, amount) from (
        select currency, sum(gross_minor - coalesce((
          select sum(r.amount_minor) from refunds r where r.payment_id = y.id and r.status = 'succeeded'
        ), 0)) as amount
        from payments y where y.creator_id = ${creator.id}::uuid and y.user_id = p.user_id
          and y.status in ('succeeded', 'partially_refunded') group by currency
      ) sums
    ) as spent
    from (${people(creator.id)}) p left join tiers t on t.id = p.tier_id
    order by p.member_since, p.user_id`;
  const currencies = [...new Set(rows.flatMap((row) => Object.keys(row.spent ?? {})))].sort();
  return toCsv(
    [...t.members, ...currencies.map((currency) => `${t.spent} ${currency}`)],
    rows.map((row) => [
      row.name,
      row.email,
      name(t.memberStatus, row.status),
      row.tier,
      moment(row.member_since, zone),
      row.months,
      ...currencies.map((currency) => money(row.spent?.[currency] ?? 0)),
    ]),
  );
}

async function notesTable({ db, creator, zone, t }: Source) {
  const rows = await db.member_notes.findMany({
    where: { creator_id: creator.id },
    include: { users_member_notes_user_idTousers: { select: { display_name: true } } },
    orderBy: { id: 'asc' },
  });
  return toCsv(
    t.notes,
    rows.map((row) => [
      row.users_member_notes_user_idTousers.display_name,
      moment(row.created_at, zone),
      row.body,
    ]),
  );
}

/** Wofür bezahlt wurde und von wem, für zwei Tabellen gleich. `p` ist die Zahlung. */
const sale = Prisma.sql`
  left join users u on u.id = p.user_id
  left join lateral (
    select i.kind, coalesce(post.title, product.name, course.name, bundle.name) as title from order_items i
    left join posts post on post.id = i.post_id left join products product on product.id = i.product_id
    left join courses course on course.id = i.course_id left join bundles bundle on bundle.id = i.bundle_id
    where i.order_id = p.order_id limit 1
  ) i on true
  left join subscriptions s on s.id = p.subscription_id left join tiers t on t.id = s.tier_id`;

async function paymentsTable(source: Source) {
  const { db, creator, zone, t } = source;
  const { gte, lt } = period(source);
  const rows = await db.$queryRaw<
    {
      paid_at: Date;
      receipt_number: string | null;
      kind: string;
      title: string | null;
      fan: string | null;
      status: string;
      currency: string;
      gross_minor: bigint;
      refunded: bigint;
      tax_minor: bigint;
      processing_fee_minor: bigint | null;
      platform_fee_minor: bigint | null;
      creator_net_minor: bigint | null;
    }[]
  >`
    select p.paid_at, p.receipt_number, coalesce(i.kind, 'subscription') as kind, coalesce(p.item_name, i.title, t.name) as title,
      u.display_name as fan, p.status, p.currency::text as currency, p.gross_minor, p.tax_minor,
      p.processing_fee_minor, p.platform_fee_minor, p.creator_net_minor,
      coalesce((select sum(r.amount_minor) from refunds r where r.payment_id = p.id and r.status = 'succeeded'), 0)::bigint as refunded
    from payments p ${sale}
    where p.creator_id = ${creator.id}::uuid and p.paid_at is not null
      and p.paid_at >= coalesce(${gte ?? null}::timestamptz, '-infinity')
      and p.paid_at < coalesce(${lt ?? null}::timestamptz, 'infinity')
    order by p.paid_at, p.id`;
  return toCsv(
    t.payments,
    rows.map((row) => [
      moment(row.paid_at, zone),
      row.receipt_number,
      name(t.kind, row.kind),
      row.title,
      row.fan,
      name(t.paymentStatus, row.status),
      row.currency,
      money(row.gross_minor),
      money(row.tax_minor),
      money(row.processing_fee_minor),
      money(row.platform_fee_minor),
      money(row.creator_net_minor),
      money(row.refunded),
    ]),
  );
}

/**
 * Jede Buchung eine Zeile, auch Rückerstattungen und Auszahlungen, damit die Summen stimmen. Einnahmen sind positiv,
 * Abzüge negativ. Im Kontobuch steht der Anteil des Creators mit umgekehrtem Vorzeichen.
 * Kosten, die die Plattform bei Erstattungen trägt, stehen als zurückerhaltene Zahlungsgebühr da, damit jede Zeile
 * aufgeht; was nur die Plattform betrifft, fehlt.
 */
async function ledgerTable(source: Source) {
  const { db, creator, zone, t } = source;
  const { gte, lt } = period(source);
  const start = Prisma.sql`coalesce(${gte ?? null}::timestamptz, '-infinity')`;
  const end = Prisma.sql`coalesce(${lt ?? null}::timestamptz, 'infinity')`;
  const rows = await db.$queryRaw<
    {
      at: Date;
      kind: string;
      receipt_number: string | null;
      title: string | null;
      currency: string;
      gross: bigint;
      tax: bigint;
      processing_fee: bigint;
      platform_fee: bigint;
      share: bigint;
      payout: bigint;
    }[]
  >`
    select x.at, x.kind, p.receipt_number, coalesce(p.item_name, i.title, t.name) as title, x.currency, x.gross, x.tax,
      x.processing_fee, x.platform_fee, x.share, x.payout
    from (
      select l.created_at as at, l.kind, l.payment_id, e.currency::text as currency,
        coalesce(sum(e.amount_minor) filter (where account = 'gross'), 0)::bigint as gross,
        coalesce(sum(e.amount_minor) filter (where account = 'tax'), 0)::bigint as tax,
        coalesce(sum(e.amount_minor) filter (where account in ('processing_fee', 'platform_cost')), 0)::bigint as processing_fee,
        coalesce(sum(e.amount_minor) filter (where account = 'platform_fee'), 0)::bigint as platform_fee,
        coalesce(-sum(e.amount_minor) filter (where account in ('creator_balance', 'referral_share')), 0)::bigint as share,
        0::bigint as payout
      from ledger_entries e join ledger_transactions l on l.id = e.transaction_id
      where e.creator_id = ${creator.id}::uuid and l.kind not in ('transfer', 'transfer_reversal')
        and l.created_at >= ${start} and l.created_at < ${end}
      group by l.id, e.currency
      having bool_or(account in ('gross', 'creator_balance', 'referral_share'))
      union all
      select created_at, 'payout', null, currency::text, 0, 0, 0, 0, 0, -amount_minor from payouts
      where creator_id = ${creator.id}::uuid and status not in ('failed', 'canceled')
        and created_at >= ${start} and created_at < ${end}
    ) x
    -- Ein Werbeanteil stammt aus der Zahlung eines anderen Creators; deren Angaben gehen niemanden etwas an.
    left join payments p on p.id = x.payment_id and p.creator_id = ${creator.id}::uuid ${sale}
    order by x.at, x.currency`;
  return toCsv(
    t.ledger,
    rows.map((row) => [
      moment(row.at, zone),
      name(t.entry, row.kind),
      row.receipt_number,
      row.title,
      row.currency,
      money(row.gross),
      money(row.tax),
      money(row.processing_fee),
      money(row.platform_fee),
      money(row.share),
      money(row.payout),
    ]),
  );
}

const tables: Partial<Record<CreatorExport, (source: Source) => Promise<Buffer>>> = {
  members: membersTable,
  revenue: paymentsTable,
  accounting: ledgerTable,
};

const withFile = { include: { media_variants: { where: { kind: 'display' } } } } as const;
type Media = Prisma.media_assetsGetPayload<typeof withFile>;
/** Namen, mit denen jedes Betriebssystem zurechtkommt. */
const safe = (text: string) =>
  [...text.normalize('NFC')]
    // eslint-disable-next-line no-control-regex
    .map((char) => (/[\\/:*?"<>|\u0000-\u001f]/.test(char) ? '-' : char))
    .slice(-120)
    .join('')
    .replace(/^\.+|[. ]+$/g, '') || 'datei';

const list = (items: string[]) => (items.length ? `<ul>${items.join('')}</ul>` : '');
const htmlPage = (title: string, parts: (string | null | undefined)[]) =>
  Buffer.from(
    `<!doctype html><html><meta charset="utf-8"><title>${escapeHtml(title)}</title><body>\n${parts.filter(Boolean).join('\n')}\n</body></html>\n`,
  );

/** Beiträge, Produkte, Kurse und ihre Dateien, beim vollständigen Export dazu alle Tabellen. */
async function zip(source: Source, key: string) {
  const { db, storage, job, creator, zone, t } = source;
  const archive = new ZipFile();
  const target = new PassThrough();
  archive.outputStream.pipe(target);
  // Ein Fehler beim Lesen einer Datei muss auch das Hochladen beenden, sonst wartet es für immer.
  archive.on('error', (err: unknown) => target.destroy(err as Error));
  const upload = storage.putStream(key, target, 'application/zip');
  // Scheitert es, während noch Dateien dazukommen, zeigt sich der Fehler erst unten; bis dahin gilt er als behandelt.
  upload.catch(() => {});
  const used = new Set<string>();
  /** Legt eine Datei ab und nennt ihren Ort. Gelesen wird sie erst, wenn sie an der Reihe ist. */
  const addMedia = (media: Media, folder: string, position: number) => {
    const [variant] = media.media_variants;
    const file = media.kind === 'image' ? variant?.storage_key : media.storage_key;
    if (media.status !== 'ready' || media.deleted_at || !file) return null;
    used.add(media.id);
    // Von Bildern und Videos gibt es nur noch die Fassung der Seite.
    const stem = media.file_name.replace(/\.[^.]*$/, '');
    const title = { image: `${stem}.webp`, video: `${stem}.mp4` }[media.kind] ?? media.file_name;
    const path = `${folder}/${String(position).padStart(2, '0')}-${safe(title)}`;
    archive.addReadStreamLazy(path, { compress: false }, (open) => {
      storage.getStream(file).then(
        (stream) => open(null, stream),
        (err) => open(err, undefined as never),
      );
    });
    return path;
  };

  try {
    if (job.kind === 'creator_full') {
      archive.addBuffer(await membersTable(source), t.files.members);
      archive.addBuffer(await notesTable(source), t.files.notes);
      archive.addBuffer(await paymentsTable(source), t.files.payments);
      archive.addBuffer(await ledgerTable(source), t.files.ledger);
    }

    const posts = await db.posts.findMany({
      where: { creator_id: creator.id, deleted_at: null },
      include: {
        post_blocks: { orderBy: { position: 'asc' } },
        post_media: { orderBy: { position: 'asc' }, include: { media_assets: withFile } },
        post_tags: { include: { tags: true } },
        post_access_rules: true,
        collection_posts: { include: { collections: { select: { title: true } } } },
        polls: { include: { poll_options: { orderBy: { position: 'asc' } } } },
      },
      orderBy: { id: 'asc' },
    });
    const postRows: Cell[][] = [];
    for (const post of posts) {
      const day = toLocal(post.published_at ?? post.created_at, zone).day;
      const folder = `${t.files.posts}/${day}-${safe(post.slug)}`;
      const files = post.post_media.flatMap((m, i) => {
        const path = addMedia(m.media_assets, folder, i + 1);
        return path ? [{ path, title: m.title ?? m.media_assets.file_name }] : [];
      });
      const html = [
        `<h1>${escapeHtml(post.title)}</h1>`,
        emailBody(textBlocks(post.post_blocks)).html,
        post.link_url && `<p><a href="${escapeHtml(post.link_url)}">${escapeHtml(post.link_url)}</a></p>`,
        post.polls && `<h2>${escapeHtml(post.polls.question)}</h2>`,
        list((post.polls?.poll_options ?? []).map((o) => `<li>${escapeHtml(o.label)}</li>`)),
        list(
          files.map(({ path, title }) => {
            const file = path.slice(folder.length + 1);
            return `<li><a href="${escapeHtml(encodeURIComponent(file))}">${escapeHtml(title)}</a></li>`;
          }),
        ),
      ];
      archive.addBuffer(htmlPage(post.title, html), `${folder}/${t.files.post}`);
      postRows.push([
        post.title,
        name(t.postType, post.type),
        name(t.postStatus, post.status),
        moment(post.published_at ?? post.publish_at, zone),
        [...new Set(post.post_access_rules.map((r) => name(t.access, r.kind)))].join(', '),
        post.post_tags.map((tag) => tag.tags.name).join(', '),
        post.collection_posts.map((c) => c.collections.title).join(', '),
        folder,
      ]);
    }
    archive.addBuffer(toCsv(t.posts, postRows), t.files.postList);

    const products = await db.products.findMany({
      where: { creator_id: creator.id, deleted_at: null },
      include: {
        prices: { where: { valid_until: null } },
        product_files: { orderBy: { position: 'asc' }, include: { media_assets: withFile } },
      },
      orderBy: { id: 'asc' },
    });
    for (const product of products)
      product.product_files.forEach((file, i) =>
        addMedia(file.media_assets, `${t.files.products}/${safe(product.slug)}`, i + 1),
      );
    archive.addBuffer(
      toCsv(
        t.products,
        products.map((product) => [
          product.name,
          product.description,
          name(t.postStatus, product.status),
          product.prices.map((p) => `${p.currency} ${money(p.amount_minor)}`).join(', '),
          product.product_files.length ? `${t.files.products}/${safe(product.slug)}` : null,
        ]),
      ),
      t.files.productList,
    );

    const courses = await db.courses.findMany({
      where: { creator_id: creator.id },
      include: {
        prices: { where: { valid_until: null } },
        modules: {
          orderBy: { position: 'asc' },
          include: { lessons: { orderBy: { position: 'asc' }, include: { media_assets: withFile } } },
        },
      },
      orderBy: { id: 'asc' },
    });
    for (const course of courses)
      course.modules.forEach((module, m) =>
        module.lessons.forEach((lesson, l) => {
          const place = `${String(m + 1).padStart(2, '0')}-${String(l + 1).padStart(2, '0')}`;
          const folder = `${t.files.courses}/${safe(course.slug)}/${place}-${safe(lesson.title)}`;
          const path = lesson.media_assets && addMedia(lesson.media_assets, folder, 1);
          const file = path?.slice(folder.length + 1);
          const quiz = lesson.quiz as Quiz | null;
          const html = [
            `<p>${escapeHtml(course.name)}, ${escapeHtml(module.title)}</p>`,
            `<h1>${escapeHtml(lesson.title)}</h1>`,
            emailBody(textBlocks(lesson.blocks as unknown as Parameters<typeof textBlocks>[0])).html,
            file && `<p><a href="${escapeHtml(encodeURIComponent(file))}">${escapeHtml(file)}</a></p>`,
            ...(quiz?.questions ?? []).flatMap((q) => [
              `<h2>${escapeHtml(q.question)}</h2>`,
              list(
                q.answers.map((a) => `<li>${escapeHtml(a.text)}${a.correct ? ` (${t.correct})` : ''}</li>`),
              ),
            ]),
          ];
          archive.addBuffer(htmlPage(lesson.title, html), `${folder}/${t.files.lesson}`);
        }),
      );
    archive.addBuffer(
      toCsv(
        t.products,
        courses.map((course) => [
          course.name,
          course.description,
          name(t.postStatus, course.status),
          course.prices.map((p) => `${p.currency} ${money(p.amount_minor)}`).join(', '),
          course.modules.length ? `${t.files.courses}/${safe(course.slug)}` : null,
        ]),
      ),
      t.files.courseList,
    );

    const website = await db.creator_websites.findUnique({
      where: { creator_id: creator.id },
      select: { draft: true, live: true, history: true, aliases: true, templates: true },
    });
    if (website) archive.addBuffer(Buffer.from(JSON.stringify(website, null, 2)), 'website.json');

    // Profilbild, Titelbild, Cover und was noch in keinem Beitrag steckt.
    const rest = await db.media_assets.findMany({
      where: {
        creator_id: creator.id,
        id: { notIn: [...used] },
        purpose: { in: ['content', 'public_image', 'product', 'avatar_pack'] },
      },
      ...withFile,
      orderBy: { id: 'asc' },
    });
    rest.forEach((media, i) => addMedia(media, t.files.otherMedia, i + 1));
  } catch (err) {
    target.destroy(err as Error);
    throw err;
  }
  archive.end();
  await upload;
}
