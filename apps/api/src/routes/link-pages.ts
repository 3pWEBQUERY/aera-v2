import { PLAN_LINK_PAGES, toPlan } from '@aera/core/flags';
import { FIRST_BLOCKS, linkSlug } from '@aera/core/link-page';
import { currentPlan } from '@aera/db/plans';
import type { DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ slug: linkSlug });
const name = z.string().trim().min(1).max(60);

const find = (db: DbLike, creator_id: string, slug: string) =>
  db.pages.findUnique({ where: { creator_id_kind_slug: { creator_id, kind: 'links', slug } } });
async function requireFree(db: DbLike, creator_id: string, slug: string) {
  if (await find(db, creator_id, slug)) throw new Problem(409, 'slug_taken', 'Diese Adresse gibt es schon');
}
const view = ({ name, slug }: { name: string | null; slug: string }) => ({ name: name!, slug });

/** Weitere Link-Seiten, etwa für eine Tour oder einen Podcast (S-5). Den Inhalt sichert PATCH /pages/links. */
export async function linkPagesRoutes(app: App) {
  const { db } = app.ctx;

  app.get('/link-pages', { config: { access: 'user' } }, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    const pages = await db.pages.findMany({
      where: { creator_id, kind: 'links', slug: { not: '' } },
      orderBy: { id: 'asc' },
    });
    return pages.map(view);
  });

  app.post(
    '/link-pages',
    {
      config: { access: 'user' },
      schema: {
        body: z.strictObject({ name, slug: linkSlug, copy_from: z.string().max(40).optional() }),
      },
    },
    async (request, reply) => {
      const page = await editing(request, async (tx, { id: creator_id }) => {
        const { name, slug, copy_from } = request.body;
        await requireFree(tx, creator_id, slug);
        if (
          (await tx.pages.count({ where: { creator_id, kind: 'links', slug: { not: '' } } })) >=
          PLAN_LINK_PAGES[toPlan((await currentPlan(tx, creator_id))?.plan_code)]
        )
          throw new Problem(409, 'too_many_pages', 'Mehr Link-Seiten gehen nicht');
        const source = copy_from === undefined ? null : await find(tx, creator_id, copy_from);
        if (copy_from !== undefined && !source) throw notFound();
        const settings = { ...(source?.settings as Prisma.InputJsonObject | undefined) };
        // Eine Umleitung gilt für jenen Moment auf jener Seite, nicht für die Kopie.
        delete (settings as { redirect_url?: string }).redirect_url;
        const page = await tx.pages.create({ data: { creator_id, kind: 'links', name, slug, settings } });
        const blocks = source
          ? await tx.page_sections.findMany({ where: { page_id: source.id }, orderBy: { position: 'asc' } })
          : FIRST_BLOCKS.slice(0, 1).map((kind) => ({ kind, is_visible: true, content: {} }));
        await tx.page_sections.createMany({
          data: blocks.map(({ kind, is_visible, content }, position) => ({
            creator_id,
            page_id: page.id,
            kind,
            is_visible,
            position,
            content: content as Prisma.InputJsonObject,
          })),
        });
        return view(page);
      });
      return reply.code(201).send(page);
    },
  );

  app.patch(
    '/link-pages/:slug',
    {
      config: { access: 'user' },
      schema: { params, body: z.strictObject({ name, slug: linkSlug }).partial() },
    },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const page = await find(tx, creator_id, request.params.slug);
        if (!page) throw notFound();
        const { slug } = request.body;
        if (slug && slug !== page.slug) await requireFree(tx, creator_id, slug);
        return view(await tx.pages.update({ where: { id: page.id }, data: request.body }));
      }),
  );

  app.delete(
    '/link-pages/:slug',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        const page = await find(tx, creator_id, request.params.slug);
        if (!page) throw notFound();
        await tx.pages.delete({ where: { id: page.id } });
      });
      // Erst jetzt steht die Änderung in der Datenbank.
      return reply.code(204).send();
    },
  );
}
