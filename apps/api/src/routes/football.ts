import { z } from 'zod';
import { hashToken } from '@aera/core/tokens';
import type { Entry, Signal, Rules, Edition } from '@aera/core/fm';
import type { FastifyRequest } from 'fastify';
import { type App } from '../plugins/validation';
import { requireAuth, needsSecondFactor, actsFor } from '../plugins/sessions';
import { editing } from '../lib/creators';
import { notFound, Problem } from '../lib/problem';
import { openForum, forumViews, viewerView } from '../lib/forum';
import { roundViews as questionRounds } from '../lib/rounds';
import { createSheet, BOLD, FONT } from '../lib/pdf';
import { active, bookView, published } from '../lib/fm/access';
import { album, albumChange, albumQuery } from '../lib/fm/album';
import { magazine } from '../lib/fm/reader';
import { action, fanAction, library } from '../lib/fm/fan';
import { command, design, runCommand, studio, studioQuery, team } from '../lib/fm/studio';

const handle = z.string().regex(/^[a-z0-9-]{2,60}$/);
const read = z.object({
  handle,
  slug: handle,
  q: z.string().trim().max(100).optional(),
  episode: z.coerce.number().int().min(1).max(1000000).optional(),
  stand: z.uuid().optional(),
  vs: z.uuid().optional(),
  season: z.string().max(140).optional(),
  history: z
    .enum([
      'profiles',
      'season',
      'world',
      'honours',
      'journey',
      'club',
      'sponsors',
      'community',
      'board',
      'market',
      'lineup',
      'squad',
      'datacenter',
      'development',
    ])
    .optional(),
  player: z
    .string()
    .regex(/^[a-zA-Z0-9._-]{1,64}$/)
    .optional(),
  share: z.string().max(100).optional(),
  preview: z.enum(['guest', 'fan', 'member']).optional(),
  draft: z.uuid().optional(),
  proof: z.literal('portraits').optional(),
});
const bodyLimit = 4 * 1024 * 1024;

async function editionQuestions(request: FastifyRequest, creator_id: string, stand: string) {
  const { db, env } = request.server.ctx;
  const frame = await db.fm_snapshots.findFirst({
    where: { id: stand, ...published() },
    select: { editorial: true },
  });
  const id = (frame?.editorial as Edition | undefined)?.question;
  if (!id) return;
  const thread = await db.forum_threads.findFirst({
    where: { id, creator_id, type: 'questions', status: 'visible', deleted_at: null },
    select: { id: true, title: true, forum_id: true, slug: true, type: true, locked_at: true },
  });
  if (!thread) return;
  try {
    const { forum, viewer, creator } = await openForum(db, request, { id: thread.forum_id });
    const [visible] = await forumViews(db, env, creator, [forum], viewer);
    if (!visible?.can_read) return;
    const round = (await questionRounds(db, creator, [thread], viewer)).get(id);
    if (!round) return;
    const profile = await viewerView(db, creator, viewer);
    if (profile.ban) return;
    return {
      id,
      title: thread.title,
      forumId: forum.id,
      round,
      path: '/c/' + creator.handle + '/forum/' + forum.slug + '/' + thread.slug,
      canWrite:
        !!profile.user_id && viewer.role !== 'creator' && visible.can_comment && round.state === 'open',
      needsName: profile.needs_name,
    };
  } catch (error) {
    if (error instanceof Problem && [403, 404].includes(error.statusCode)) return;
    throw error;
  }
}
export async function footballRoutes(app: App) {
  const { db } = app.ctx;
  const staff = { access: 'user' as const, team };
  app.addHook('onRequest', async (request) => {
    if (!request.url.split('?')[0]?.endsWith('/index') && !(await active(db))) throw notFound();
  });
  app.get(
    '/fm/index',
    { schema: { querystring: z.object({ handle: handle.optional(), status: z.string().optional() }) } },
    async (req) => {
      const enabled = await active(db);
      if (!enabled || req.query.status) return { enabled, items: [] };
      const books = await db.fm_books.findMany({
        where: {
          fm_studios: { enabled: true, creators: { handle: req.query.handle, status: 'published' } },
          fm_snapshots: { some: published() },
        },
        include: { fm_studios: { select: { creators: { select: { handle: true } } } } },
        orderBy: [{ featured: 'desc' }, { created_at: 'desc' }],
        take: 100,
      });
      return { enabled, items: books.map((b) => bookView(b, b.fm_studios.creators.handle)) };
    },
  );
  app.get('/fm/studio', { config: staff, schema: { querystring: studioQuery } }, (req) =>
    studio(req, req.query),
  );
  app.post(
    '/fm/studio',
    { config: { ...staff, perMinute: 90 }, bodyLimit, schema: { body: command } },
    (req) => editing(req, (tx, c) => runCommand(tx, req, c, req.body), { timeout: 15000 }),
  );
  app.get(
    '/fm/library',
    { config: { access: 'user' }, schema: { querystring: z.object({ before: z.uuid().optional() }) } },
    (req) => library(db, requireAuth(req).userId, req.query.before),
  );
  app.get('/fm/album', { config: { access: 'user' }, schema: { querystring: albumQuery } }, (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return album(db, requireAuth(req).userId, req.query);
  });
  app.post(
    '/fm/album',
    { config: { access: 'user', fromPages: true, perMinute: 120 }, schema: { body: albumChange } },
    (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      return db.$transaction((tx) => album(tx, requireAuth(req).userId, req.body));
    },
  );
  app.post(
    '/fm/fan',
    { config: { access: 'user', fromPages: true, perMinute: 70 }, bodyLimit, schema: { body: action } },
    (req) => db.$transaction((tx) => fanAction(tx, requireAuth(req).userId, req.body)),
  );
  for (const path of ['/fm/read', '/fm/pdf']) {
    app.get(path, { config: { team: ['editorial'] }, schema: { querystring: read } }, async (req, reply) => {
      const q = req.query;
      const b = await db.fm_books.findFirst({
        where: { slug: q.slug, fm_studios: { enabled: true, creators: { handle: q.handle } } },
      });
      if (!b || (q.preview && !actsFor(req.auth, b.creator_id, ['editorial'])) || (q.draft && !q.preview))
        throw notFound();
      if (q.proof && (path !== '/fm/read' || !q.preview || !q.draft)) throw notFound();
      const user = req.auth && !needsSecondFactor(req.auth) && !q.preview ? req.auth.userId : undefined;
      const view = await magazine(db, b.id, user, q);
      const f = view.frames.at(-1);
      if (path === '/fm/read') {
        if (
          !view.retained &&
          !q.preview &&
          !q.share &&
          q.history === 'community' &&
          f?.editorial.sections.includes('community')
        )
          return { ...view, question: await editionQuestions(req, b.creator_id, f.id) };
        return view;
      }
      if (
        !q.stand ||
        !f ||
        ![f.id, f.lineage].includes(q.stand) ||
        !f.editorial.sections.includes('pdf') ||
        !f.editorial.paper
      )
        throw notFound();
      const sheet = createSheet({ lang: 'de', title: b.title, author: view.creator.name, bufferPages: true });
      const pdf = sheet.pdf;
      const url = new URL('/c/' + q.handle + '/vereinsheft/' + q.slug, app.ctx.env.WEB_ORIGIN);
      const source = (stand: string, section: string) => {
        url.search = new URLSearchParams({ stand, section }).toString();
        return url.href;
      };
      const room = (height: number) => {
        if (pdf.y + height > pdf.page.height - pdf.page.margins.bottom) pdf.addPage();
      };
      pdf
        .font(BOLD)
        .fillColor(b.color)
        .fontSize(24)
        .text(b.title)
        .moveDown(0.4)
        .fontSize(12)
        .text('#' + f.episode + '   /   ' + f.day + '   /   ' + f.season, {
          link: source(f.lineage, 'paper'),
        })
        .moveDown()
        .fontSize(17)
        .fillColor('#222222')
        .text(f.editorial.headline)
        .moveDown(0.7);
      pdf.font(FONT).fontSize(11);
      for (const para of f.editorial.paper.split(/\n\s*\n/)) {
        const text = para.trim();
        if (!text) continue;
        const height = pdf.heightOfString(text, { lineGap: 4 });
        room(height < 620 ? height : 75);
        pdf.text(text, { lineGap: 4 }).moveDown(0.8);
      }
      for (const item of view.quotations ?? []) {
        const by = (item.name ? item.name + ' · ' : '') + '#' + item.episode;
        const quote = '«' + item.text + '»';
        room(pdf.heightOfString(quote) + 60);
        pdf
          .font(FONT)
          .fontSize(11)
          .text(quote)
          .font(BOLD)
          .fontSize(9)
          .text(by, { link: source(item.lineage, item.section) })
          .moveDown();
      }
      for (const item of view.sources ?? []) {
        room(25);
        pdf
          .font(FONT)
          .fontSize(9)
          .text('#' + item.episode + ' · ' + item.day, {
            link: source(item.lineage, 'archive'),
            underline: true,
          });
      }
      const pages = pdf.bufferedPageRange();
      for (let i = 0; i < pages.count; i++) {
        pdf.switchToPage(i);
        const { width, height, margins } = pdf.page;
        const bottom = margins.bottom;
        margins.bottom = 0;
        pdf
          .moveTo(56, height - 46)
          .lineTo(width - 56, height - 46)
          .strokeColor('#c7c7c7')
          .stroke();
        pdf
          .font(FONT)
          .fontSize(9)
          .fillColor('#434343')
          .text('OVATEO    /    ' + f.season + '    /    #' + f.episode, 56, height - 36, {
            lineBreak: false,
            ellipsis: true,
            width: width - 192,
            height: 15,
          })
          .text(i + 1 + ' / ' + pages.count, width - 130, height - 36, {
            width: 74,
            align: 'right',
            lineBreak: false,
          });
        margins.bottom = bottom;
      }
      return reply
        .header('content-disposition', 'attachment; filename="Ovateo-' + b.slug + '-' + f.episode + '.pdf"')
        .type('application/pdf')
        .send(await sheet.finish());
    });
  }
  app.post(
    '/fm/stream',
    { config: { perMinute: 100 }, schema: { body: z.strictObject({ token: z.string().length(43) }) } },
    (req) =>
      db.$transaction(async (tx) => {
        const hash = hashToken(req.body.token);
        const [current] = await tx.$queryRaw<
          { creator_id: string }[]
        >`select fs.creator_id from fm_studios fs join creators c on c.id=fs.creator_id where fs.enabled and c.status='published' and fs.token_hash=${hash} for update of fs`;
        if (!current) throw notFound();
        const { creator_id } = current;
        const cfg = await tx.fm_studios.findUniqueOrThrow({ where: { creator_id } });
        if (cfg.paused) return { event: null, clear: true };
        const tally = async (id?: string) => {
          if (!id) return;
          const round = await tx.fm_rounds.findFirst({
            where: {
              id,
              kind: 'board',
              published_at: null,
              closes_at: { gt: new Date() },
              fm_books: { creator_id },
              rules: { path: ['secret'], equals: false },
            },
          });
          if (!round || !(await tx.fm_snapshots.count({ where: { id: round.snapshot_id, ...published() } })))
            return;
          const counts = await tx.$queryRaw<
            { choice: number; n: number }[]
          >`select (body->>'choice')::int choice,count(*)::int n from fm_entries where round_id=${id}::uuid and kind='answer' group by 1`;
          return (round.rules as Rules).choices.map((label, i) => ({
            label,
            count: counts.find((r) => r.choice === i)?.n ?? 0,
          }));
        };
        if (cfg.next_at > new Date()) {
          const previous = await tx.fm_stream.findFirst({
            where: { creator_id, shown_at: { not: null } },
            orderBy: { shown_at: 'desc' },
            select: {
              payload: true,
              entry_id: true,
              fm_entries: { select: { approval: true, body: true } },
              fm_snapshots: { select: { withdrawn_at: true } },
            },
          });
          if (!previous || previous.fm_snapshots?.withdrawn_at) return { event: null, clear: true };
          const clearQuote =
            !!previous.entry_id &&
            (!previous.fm_entries?.approval || !(previous.fm_entries.body as Entry).quoted);
          return { event: null, clearQuote, live: await tally((previous.payload as Signal).poll) };
        }
        const item = await tx.fm_stream.findFirst({
          where: { creator_id, shown_at: null },
          include: { fm_entries: true, fm_snapshots: { select: { withdrawn_at: true } } },
          orderBy: { id: 'asc' },
        });
        if (!item) return { event: null, clear: true };
        await tx.fm_stream.update({ where: { id: item.id }, data: { shown_at: new Date() } });
        if (item.fm_snapshots?.withdrawn_at) return { event: null, clear: true };
        const style = design(cfg.overlay);
        await tx.fm_studios.update({
          where: { creator_id },
          data: { next_at: new Date(Date.now() + style.duration * 1000) },
        });
        const event = item.payload as Signal,
          e = item.fm_entries;
        if (e?.approval) {
          const a = e.body as Entry;
          if (a.quoted) event.quote = a.text;
          if (a.quoted && a.consent) event.name = a.name;
        }
        const { poll, ...publicEvent } = event;
        return { event: publicEvent, style, live: await tally(poll) };
      }),
  );
}
