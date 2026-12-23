import { DOMAINS_MAX, hostnameSchema, isApex, VERIFY_LABEL } from '@aera/core/domain';
import { createToken } from '@aera/core/tokens';
import type { custom_domains } from '@aera/db';
import { checkDomain, keepPrimary } from '@aera/db/domains';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { notFound, Problem, unauthorized } from '../lib/problem';
import { safeEqual } from '../lib/secrets';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ domainId: z.uuid() });

/** Eigene Domain eines Creators (S-2). */
export async function domainRoutes(app: App) {
  const { db, env, domains } = app.ctx;
  const main = new URL(env.WEB_ORIGIN).hostname;

  async function records({ hostname, verification_token }: custom_domains) {
    const point = isApex(hostname)
      ? (await domains.addresses()).map((value) => ({ type: 'A', name: hostname, value }))
      : [{ type: 'CNAME', name: hostname, value: main }];
    return [...point, { type: 'TXT', name: `${VERIFY_LABEL}.${hostname}`, value: verification_token }];
  }
  const view = async (domain: custom_domains) => ({
    id: domain.id,
    hostname: domain.hostname,
    status: domain.status,
    dns_records: await records(domain),
    failure_reason: domain.failure_reason,
    is_primary: domain.is_primary,
    activated_at: domain.activated_at,
  });
  const own = async (creator_id: string, id: string) =>
    (await db.custom_domains.findFirst({ where: { id, creator_id } })) ?? Promise.reject(notFound());

  app.get('/domains', { config: { access: 'user' }, schema: { querystring: pageQuery } }, async (request) => {
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.custom_domains.findMany({
      where: { ...where, creator_id: requireCreator(request).creatorId },
      ...args,
    });
    const { items, next_cursor } = page(rows, request.query.limit, view);
    return { items: await Promise.all(items), next_cursor };
  });

  app.post(
    '/domains',
    {
      config: { access: 'second_factor', perMinute: 20 },
      schema: { body: z.strictObject({ hostname: hostnameSchema }) },
    },
    async (request, reply) => {
      const { hostname } = request.body;
      const short = env.LINK_ORIGIN && new URL(env.LINK_ORIGIN).hostname;
      if (hostname === main || hostname.endsWith(`.${main}`) || hostname === short)
        throw new Problem(409, 'domain_reserved', 'Diese Domain gehört zur Plattform');
      const domain = await editing(request, async (tx, { id: creator_id }) => {
        const known = await tx.custom_domains.findUnique({ where: { hostname } });
        if (known?.creator_id === creator_id)
          throw new Problem(409, 'domain_exists', 'Diese Domain steht schon in der Liste');
        // Erst der TXT-Eintrag beweist den Besitz. Ein blosser Anspruch hält die Domain nicht für andere besetzt.
        if (known && ['active', 'issuing_certificate'].includes(known.status))
          throw new Problem(409, 'domain_taken', 'Diese Domain gehört zu einer anderen Seite');
        if (known) await tx.custom_domains.delete({ where: { id: known.id } });
        if ((await tx.custom_domains.count({ where: { creator_id } })) >= DOMAINS_MAX)
          throw new Problem(409, 'too_many_domains', `Höchstens ${DOMAINS_MAX} Domains je Seite`);
        return tx.custom_domains.create({
          data: { creator_id, hostname, verification_token: createToken() },
        });
      });
      return reply.code(201).send(await view(domain));
    },
  );

  app.get('/domains/:domainId', { config: { access: 'user' }, schema: { params } }, async (request) =>
    view(await own(requireCreator(request).creatorId, request.params.domainId)),
  );

  app.delete(
    '/domains/:domainId',
    { config: { access: 'second_factor' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        const { count } = await tx.custom_domains.deleteMany({
          where: { id: request.params.domainId, creator_id },
        });
        if (!count) throw notFound();
        await keepPrimary(tx, creator_id);
      });
      return reply.code(204).send();
    },
  );

  app.post(
    '/domains/:domainId/check',
    { config: { access: 'user', perMinute: 10 }, schema: { params } },
    async (request) => {
      const { creatorId } = requireCreator(request);
      await checkDomain(db, domains, await own(creatorId, request.params.domainId));
      return view(await own(creatorId, request.params.domainId));
    },
  );

  /** Für das Web: Welche Seite gehört zu dieser Domain, und unter welcher Domain ist sie zu Hause? */
  app.get(
    '/hosts/:hostname',
    { schema: { params: z.object({ hostname: z.string().max(253) }) } },
    async (request) => {
      const domain = await db.custom_domains.findUnique({
        where: { hostname: request.params.hostname },
        include: { creators: { select: { handle: true, status: true } } },
      });
      if (domain?.status !== 'active' || domain.creators.status === 'deleted') throw notFound();
      const primary = await db.custom_domains.findFirst({
        where: { creator_id: domain.creator_id, is_primary: true, status: 'active' },
      });
      return { handle: domain.creators.handle, primary: primary?.hostname ?? domain.hostname };
    },
  );
}

/** Liste für den Server, der die Zertifikate ausstellt: eine Domain je Zeile (deploy/vps/eigene-domains.sh). */
export async function certificateRoutes(app: App) {
  const { db, env } = app.ctx;
  app.get('/internal/domains', async (request, reply) => {
    if (!env.DOMAINS_TOKEN) throw notFound();
    const sent = request.headers.authorization ?? '';
    if (!safeEqual(sent, `Bearer ${env.DOMAINS_TOKEN}`)) throw unauthorized();
    const rows = await db.custom_domains.findMany({
      where: { status: { in: ['issuing_certificate', 'active'] } },
      select: { hostname: true },
      orderBy: { hostname: 'asc' },
    });
    return reply.type('text/plain').send(rows.map((row) => `${row.hostname}\n`).join(''));
  });
}
