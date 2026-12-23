import { linkRequest, type LinkContent } from '@aera/core/link-page';
import type { link_requests } from '@aera/db';
import { z } from 'zod';
import { shownBlock } from '../lib/link-page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound } from '../lib/problem';
import { ipKey, rateLimit } from '../lib/rate-limit';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const HOUR = 3600;
/** So viele Anfragen nimmt eine Seite von einem Anschluss je Stunde und insgesamt je Tag an. */
const PER_VISITOR = 5;
const PER_CREATOR = 200;

const requestView = ({ creator_id: _creator, ...row }: link_requests) => row;

/** Kontaktformular der Link-Seite (S-5): Anfragen annehmen, lesen und löschen. */
export async function linkRequestRoutes(app: App) {
  const { db, redis, sendLinkRequestEmail } = app.ctx;

  app.post(
    '/link-blocks/:blockId/requests',
    {
      config: { fromPages: true },
      schema: { params: z.object({ blockId: z.uuid() }), body: linkRequest },
    },
    async (request, reply) => {
      const block = await shownBlock(db, request.params.blockId);
      if (block.kind !== 'form') throw notFound();
      const { website, answers, name, email, phone, message } = request.body;
      const { title, ask_phone, no_message, items = [] } = block.content as LinkContent<'form'>;
      if (!no_message && !message) throw invalidField('message', 'required', 'Die Nachricht fehlt');
      // Programme erfahren nicht, dass ihre Anfrage nirgends ankommt.
      if (website) return reply.code(204).send();
      const { creator_id } = block;
      await rateLimit(redis, `link-request:${creator_id}:${ipKey(request.ip)}`, PER_VISITOR, HOUR);
      await rateLimit(redis, `link-request:${creator_id}`, PER_CREATOR, 24 * HOUR);
      const { id } = await db.link_requests.create({
        data: {
          creator_id,
          form_title: title,
          name,
          email,
          phone: (ask_phone && phone) || null,
          message: (!no_message && message) || null,
          answers: items.flatMap(({ question }, i) => (answers[i] ? [{ question, answer: answers[i] }] : [])),
        },
      });
      // Die Anfrage steht im Studio, auch wenn die E-Mail nicht hinausgeht.
      await sendLinkRequestEmail({ id }).catch((err) =>
        request.log.error({ err, request: id }, 'Anfrage liess sich nicht melden'),
      );
      return reply.code(204).send();
    },
  );

  app.get(
    '/link-page/requests',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { creatorId: creator_id } = requireCreator(request);
      const { where, ...args } = pageArgs(request.query);
      const [rows, unread] = await Promise.all([
        db.link_requests.findMany({ ...args, where: { ...where, creator_id } }),
        db.link_requests.count({ where: { creator_id, read_at: null } }),
      ]);
      return { ...page(rows, request.query.limit, requestView), unread };
    },
  );

  app.post('/link-page/requests/read', { config: { access: 'user' } }, async (request, reply) => {
    await db.link_requests.updateMany({
      where: { creator_id: requireCreator(request).creatorId, read_at: null },
      data: { read_at: new Date() },
    });
    return reply.code(204).send();
  });

  app.delete(
    '/link-page/requests/:requestId',
    { config: { access: 'user' }, schema: { params: z.object({ requestId: z.uuid() }) } },
    async (request, reply) => {
      const { count } = await db.link_requests.deleteMany({
        where: { id: request.params.requestId, creator_id: requireCreator(request).creatorId },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );
}
