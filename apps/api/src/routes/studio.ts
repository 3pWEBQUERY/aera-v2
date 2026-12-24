import { entryPath } from '@aera/core/forum';
import { missingDetails } from '@aera/core/payout-requirements';
import type { TeamRole } from '@aera/core/team';
import { z } from 'zod';
import { activity, overview } from '../lib/overview';
import { pageQuery } from '../lib/pagination';
import { paidOffersVisible } from '../lib/creators';
import { publishState } from '../lib/publish';
import { requestLocale } from '../lib/users';
import { currentMessages } from '../lib/platform';
import { countFading } from '../lib/members';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const TASKS = {
  de: {
    payout: 'Auszahlung einrichten, damit bezahlte Angebote erscheinen',
    requirements: (list: string) => `Stripe braucht noch Angaben für die Auszahlung: ${list}`,
    tiers: 'Stufen fertigstellen, damit Fans sie sehen',
    rejected: 'Deine Seite ist noch nicht für Auszahlungen freigegeben',
    replies: (n: number) =>
      n === 1 ? 'Eine bezahlte Nachricht beantworten' : `${n} bezahlte Nachrichten beantworten`,
    calls: (n: number) => (n === 1 ? 'Bald hast du einen Video-Call' : `Bald hast du ${n} Video-Calls`),
    requests: (n: number) => (n === 1 ? 'Eine Wunsch-Anfrage erledigen' : `${n} Wunsch-Anfragen erledigen`),
    questions: (n: number) =>
      n === 1 ? 'Eine bezahlte Frage beantworten' : `${n} bezahlte Fragen beantworten`,
    fading: (n: number) =>
      n === 1 ? 'Ein Mitglied ist seltener da als früher' : `${n} Mitglieder sind seltener da als früher`,
  },
  en: {
    payout: 'Set up payouts so your paid offers appear',
    requirements: (list: string) => `Stripe needs more details for your payouts: ${list}`,
    tiers: 'Finish your tiers so fans can see them',
    rejected: 'Your page has not been approved for payouts yet',
    replies: (n: number) => (n === 1 ? 'Reply to a paid message' : `Reply to ${n} paid messages`),
    calls: (n: number) => (n === 1 ? 'You have a video call soon' : `You have ${n} video calls soon`),
    requests: (n: number) => (n === 1 ? 'Take care of a request' : `Take care of ${n} requests`),
    questions: (n: number) => (n === 1 ? 'Answer a paid question' : `Answer ${n} paid questions`),
    fading: (n: number) =>
      n === 1 ? 'One member is around less than before' : `${n} members are around less than before`,
  },
};

/** Übersicht nach dem Veröffentlichen (MB-9). Umsatz ist der bezahlte Betrag vor Gebühren. */
export async function studioRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get('/studio/home', { config: { access: 'user', team: 'any' } }, async (request) => {
    const { creatorId, userId, team } = requireCreator(request);
    const may = (role: TeamRole) => !team || team.roles.includes(role);
    const [creator, user] = await Promise.all([
      db.creators.findUniqueOrThrow({ where: { id: creatorId } }),
      db.users.findUniqueOrThrow({ where: { id: userId }, select: { time_zone: true } }),
    ]);
    const zone = user.time_zone;
    const [
      revenue,
      [counts],
      account,
      paid,
      { view },
      offers,
      unanswered,
      requested,
      calls,
      questions,
      fading,
    ] = await Promise.all([
      db.$queryRaw<{ currency: 'CHF' | 'EUR' | 'USD'; today: bigint; month: bigint }[]>`
        select currency::text as currency, sum(gross_minor)::bigint as month,
          coalesce(sum(gross_minor) filter (where paid_at >= date_trunc('day', now(), ${zone})), 0)::bigint as today
        from payments
        where creator_id = ${creatorId}::uuid and status in ('succeeded', 'partially_refunded')
          and paid_at >= date_trunc('month', now(), ${zone})
        group by currency order by currency`,
      db.$queryRaw<{ members: number; followers: number }[]>`
        select
          (select count(distinct user_id)::int from subscriptions where creator_id = ${creatorId}::uuid
            and status <> 'incomplete' and created_at >= date_trunc('month', now(), ${zone})) as members,
          (select count(*)::int from follows where creator_id = ${creatorId}::uuid
            and unfollowed_at is null and created_at >= date_trunc('month', now(), ${zone})) as followers`,
      db.payout_accounts.findUnique({ where: { creator_id: creatorId } }),
      paidOffersVisible(db, creatorId),
      publishState(db, creator),
      db.tiers.count({ where: { creator_id: creatorId, status: 'published' } }),
      db.paid_messages.aggregate({
        where: {
          creator_id: creatorId,
          status: 'awaiting_reply',
          messages_paid_messages_creator_id_message_idTomessages: { status: 'sent' },
        },
        _count: true,
        _min: { reply_due_at: true },
      }),
      db.$queryRaw<{ count: number; due: Date | null }[]>`
        select count(*)::int as count, min(case status when 'open' then decide_by else due_at end) as due
        from requests where creator_id = ${creatorId}::uuid and status in ('open', 'accepted')`,
      db.$queryRaw<{ count: number; due: Date | null }[]>`
        select count(*)::int as count, min(starts_at) as due from (
          select starts_at, ends_at from bookings where creator_id = ${creatorId}::uuid and status = 'booked'
          union all
          select s.starts_at, s.ends_at from group_sessions s where s.creator_id = ${creatorId}::uuid and s.status = 'published'
            and exists (select 1 from group_seats t where t.session_id = s.id and t.status = 'booked')
        ) as planned
        where ends_at > now() and starts_at < now() + interval '24 hours'`,
      db.forum_paid_questions.findMany({
        where: { creator_id: creatorId, status: 'open' },
        select: {
          answer_due_at: true,
          forum_threads: { select: { slug: true, forums: { select: { slug: true, kind: true } } } },
        },
        orderBy: { answer_due_at: 'asc' },
      }),
      countFading(db, creatorId),
    ]);
    const amounts = (key: 'today' | 'month') => {
      const list = revenue.map((r) => ({ amount_minor: Number(r[key]), currency: r.currency }));
      return list.length ? list : [{ amount_minor: 0, currency: creator.default_currency }];
    };
    const texts = TASKS[requestLocale(request)];
    const task = (kind: string, title: string, target_path: string, due_at: Date | null = null) => ({
      kind,
      title,
      due_at,
      target_path,
    });
    const tasks = [];
    // Einrichten kann die Seite nur der Inhaber.
    if (!team && creator.review_status === 'rejected') {
      tasks.push(task('review', texts.rejected, '/seite?aufgabe=payout_account'));
    }
    if (unanswered._count && may('inbox')) {
      tasks.push(
        task(
          'paid_message_due',
          texts.replies(unanswered._count),
          '/studio/postfach?filter=paid',
          unanswered._min.reply_due_at,
        ),
      );
    }
    if (!team && calls[0]!.count)
      tasks.push(task('call_soon', texts.calls(calls[0]!.count), '/studio/calls', calls[0]!.due));
    if (requested[0]!.count && may('inbox')) {
      tasks.push(
        task('request_due', texts.requests(requested[0]!.count), '/studio/anfragen', requested[0]!.due),
      );
    }
    // Antworten kann nur der Creator selbst.
    const first = questions[0];
    if (!team && first) {
      const path = first.forum_threads
        ? `/c/${creator.handle}${entryPath(first.forum_threads)}?fragen=offen`
        : '/studio/forum';
      tasks.push(task('question_due', texts.questions(questions.length), path, first.answer_due_at));
    }
    const missing = (account?.requirements_due ?? []) as string[];
    if (!team && missing.length) {
      const list = missingDetails(missing, requestLocale(request)).join(', ');
      tasks.push(task('payout_requirements', texts.requirements(list), '/seite?aufgabe=payout_account'));
    } else if (!team && !account && !paid && offers) {
      tasks.push(task('payout_requirements', texts.payout, '/seite?aufgabe=payout_account'));
    }
    if (!team && view.checklist.some((i) => i.key === 'tiers_ready' && i.required && !i.done)) {
      tasks.push(task('checklist', texts.tiers, '/seite?aufgabe=tiers_ready'));
    }
    if (fading) tasks.push(task('members_fading', texts.fading(fading), '/studio/mitglieder?sinkt=true'));
    return {
      revenue_today: may('finance') ? amounts('today') : [],
      revenue_month: may('finance') ? amounts('month') : [],
      new_members_month: counts!.members,
      new_followers_month: counts!.followers,
      tasks,
      system_messages: await currentMessages(db, request),
    };
  });

  /** Umsatz, aktive Mitglieder und Beitragsaufrufe je Tag. Was eine Rolle nicht sehen darf, ist null. */
  app.get(
    '/studio/overview',
    {
      config: { access: 'user', team: 'any' },
      schema: { querystring: z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }) },
    },
    async (request) => {
      const { creatorId, userId, team } = requireCreator(request);
      const { time_zone } = await db.users.findUniqueOrThrow({
        where: { id: userId },
        select: { time_zone: true },
      });
      return overview(db, {
        creatorId,
        zone: time_zone,
        days: request.query.days,
        may: (role) => !team || team.roles.includes(role),
      });
    },
  );

  app.get(
    '/studio/activity',
    { config: { access: 'user', team: 'any' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { creatorId, team } = requireCreator(request);
      const { owner_user_id } = await db.creators.findUniqueOrThrow({
        where: { id: creatorId },
        select: { owner_user_id: true },
      });
      return activity(db, env, {
        creatorId,
        ownerId: owner_user_id,
        team: Boolean(team),
        may: (role) => !team || team.roles.includes(role),
        names: Boolean(request.auth?.mfaVerified),
        ...request.query,
      });
    },
  );
}
