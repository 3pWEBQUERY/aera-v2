import { CREDIT_MAX, CREDIT_MIN, FAN_PARAM } from '@aera/core/growth';
import type { creators, DbLike, fan_referral_programs } from '@aera/db';
import { z } from 'zod';
import { creatorImages, editing } from '../lib/creators';
import { invalidField, notFound } from '../lib/problem';
import { ipKey, rateLimit } from '../lib/rate-limit';
import { newCode } from '../lib/short-code';
import { siteUrl } from '@aera/db/domains';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const programInput = z.strictObject({
  enabled: z.boolean(),
  reward_kind: z.enum(['free_month', 'credit']),
  credit_minor: z.number().int().min(CREDIT_MIN).max(CREDIT_MAX).nullish(),
});

const reward = (program: Pick<fan_referral_programs, 'reward_kind' | 'credit_minor' | 'currency'>) => ({
  reward_kind: program.reward_kind,
  credit: program.credit_minor && {
    amount_minor: Number(program.credit_minor),
    currency: program.currency!,
  },
});

/** Belohnungen je Stand. */
async function counts(db: DbLike, where: { creator_id: string } | { link_id: { in: string[] } }) {
  const rows = await db.fan_referral_rewards.groupBy({
    by: ['link_id', 'status', 'reward_kind'],
    where,
    _count: true,
  });
  return (status: string, link_id?: string) =>
    rows
      .filter((row) => row.status === status && (!link_id || row.link_id === link_id))
      .reduce((sum, row) => sum + row._count, 0);
}

/** Fan-Empfehlungen: was der Creator dafür gibt, und was ein Fan damit verdient hat (W-4). */
export async function fanReferralRoutes(app: App) {
  const { db, env } = app.ctx;

  async function programView(creator: Pick<creators, 'id' | 'default_currency'>) {
    const [program, count] = await Promise.all([
      db.fan_referral_programs.findUnique({ where: { creator_id: creator.id } }),
      counts(db, { creator_id: creator.id }),
    ]);
    return {
      enabled: program?.enabled ?? false,
      ...reward(program ?? { reward_kind: 'free_month', credit_minor: null, currency: null }),
      currency: creator.default_currency,
      waiting_count: count('pending'),
      rewarded_count: count('granted'),
    };
  }

  app.get('/fan-referral-program', { config: { access: 'user' } }, async (request) =>
    programView(await db.creators.findUniqueOrThrow({ where: { id: requireCreator(request).creatorId } })),
  );

  app.put(
    '/fan-referral-program',
    { config: { access: 'user' }, schema: { body: programInput } },
    async (request) => {
      const { enabled, reward_kind, credit_minor } = request.body;
      const credit = reward_kind === 'credit';
      if (credit && !credit_minor) throw invalidField('credit_minor', 'required', 'Der Betrag fehlt');
      const creator = await editing(request, async (tx, creator) => {
        const data = {
          enabled,
          reward_kind,
          credit_minor: credit ? credit_minor : null,
          currency: credit ? creator.default_currency : null,
          updated_at: new Date(),
        };
        await tx.fan_referral_programs.upsert({
          where: { creator_id: creator.id },
          create: { creator_id: creator.id, ...data },
          update: data,
        });
        return creator;
      });
      return programView(creator);
    },
  );

  /**
   * Creator, denen die Person folgt und die für Empfehlungen etwas geben, dazu jene, bei denen sie schon einen Link oder
   * Guthaben hat. Der Link entsteht beim ersten Ansehen.
   */
  app.get('/me/fan-referrals', { config: { access: 'user' } }, async (request) => {
    const { userId: user_id } = requireAuth(request);
    // Gäste haben keine bestätigte Adresse; ihnen fehlt der Weg zurück zu ihrer Belohnung.
    const { is_guest } = await db.users.findUniqueOrThrow({ where: { id: user_id } });
    const open = is_guest
      ? []
      : await db.creators.findMany({
          where: {
            status: 'published',
            owner_user_id: { not: user_id },
            fan_referral_programs: { enabled: true },
            follows: { some: { user_id, unfollowed_at: null } },
          },
          select: { id: true },
          take: 200,
        });
    await db.fan_referral_links.createMany({
      data: open.map(({ id }) => ({ creator_id: id, user_id, code: newCode() })),
      skipDuplicates: true,
    });
    const [links, credits] = await Promise.all([
      db.fan_referral_links.findMany({
        where: { user_id, creators: { status: 'published' } },
        include: { creators: { include: { fan_referral_programs: true } } },
        orderBy: { creators: { name: 'asc' } },
      }),
      db.credits.groupBy({
        by: ['creator_id', 'currency'],
        where: { user_id },
        _sum: { amount_minor: true },
      }),
    ]);
    const count = await counts(db, { link_id: { in: links.map((link) => link.id) } });
    const months = await db.fan_referral_rewards.findMany({
      where: {
        link_id: { in: links.map((link) => link.id) },
        status: 'pending',
        reward_kind: 'free_month',
        release_at: { lte: new Date() },
      },
    });
    const following = new Set(open.map((creator) => creator.id));
    const items = await Promise.all(
      links.map(async (link) => {
        const { creators: creator } = link;
        const program = creator.fan_referral_programs;
        const active = program?.enabled && following.has(creator.id);
        return {
          creator: {
            name: creator.name,
            handle: creator.handle,
            avatar: (await creatorImages(db, env, creator)).avatar,
          },
          url: active ? `${env.WEB_ORIGIN}/e/${link.code}` : null,
          ...(active ? reward(program) : { reward_kind: null, credit: null }),
          waiting_count: count('pending', link.id),
          rewarded_count: count('granted', link.id),
          /** Fällige Freimonate, denen eine laufende Mitgliedschaft fehlt. */
          held_months: months.filter((row) => row.link_id === link.id).length,
          balance: credits
            .filter((row) => row.creator_id === creator.id && Number(row._sum.amount_minor) > 0)
            .map((row) => ({ amount_minor: Number(row._sum.amount_minor), currency: row.currency.trim() })),
        };
      }),
    );
    return {
      items: items.filter(
        (item) => item.url || item.waiting_count || item.rewarded_count || item.balance.length,
      ),
    };
  });
}

/** «/e/abc» führt auf die Seite des empfohlenen Creators. Wer empfohlen hat, steht dort nirgends. */
export async function fanLinkRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  app.get(
    '/e/:code',
    { schema: { params: z.object({ code: z.string().max(40) }) } },
    async (request, reply) => {
      await rateLimit(redis, `short-link:${ipKey(request.ip)}`, 120, 60);
      const link = await db.fan_referral_links.findUnique({
        where: { code: request.params.code },
        include: { creators: true },
      });
      if (!link || link.creators.status !== 'published') throw notFound();
      const url = new URL(await siteUrl(db, env.WEB_ORIGIN, link.creators));
      url.searchParams.set('utm_source', 'fan-link');
      url.searchParams.set(FAN_PARAM, link.code);
      return reply.header('cache-control', 'no-store').redirect(url.href, 302);
    },
  );
}
