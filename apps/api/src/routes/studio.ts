import { isDemoCreator } from '@aera/core/demo';
import { entryPath } from '@aera/core/forum';
import { missingDetails } from '@aera/core/payout-requirements';
import type { TeamRole } from '@aera/core/team';
import type { DbLike } from '@aera/db';
import { z } from 'zod';
import { isMinor } from '../lib/birth-date';
import { activity, overview } from '../lib/overview';
import { choiceQuery, studioChoices } from '../lib/studio-choices';
import { pageQuery } from '../lib/pagination';
import { paidOffersVisible } from '../lib/creators';
import { requestPageLocale } from '../lib/users';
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
  es: {
    payout: 'Configura los pagos para mostrar tus ofertas de pago',
    requirements: (list: string) => `Stripe necesita más datos para los pagos: ${list}`,
    tiers: 'Termina de configurar los niveles para que tus fans puedan verlos',
    rejected: 'Tu página aún no está aprobada para recibir pagos',
    replies: (n: number) => (n === 1 ? 'Responde a un mensaje de pago' : `Responde a ${n} mensajes de pago`),
    calls: (n: number) => (n === 1 ? 'Pronto tendrás una videollamada' : `Pronto tendrás ${n} videollamadas`),
    requests: (n: number) => (n === 1 ? 'Atiende una solicitud' : `Atiende ${n} solicitudes`),
    questions: (n: number) =>
      n === 1 ? 'Responde a una pregunta de pago' : `Responde a ${n} preguntas de pago`,
    fading: (n: number) =>
      n === 1 ? 'Un miembro participa menos que antes' : `${n} miembros participan menos que antes`,
  },
  fr: {
    payout: 'Configure les versements pour afficher tes offres payantes',
    requirements: (list: string) => `Stripe a besoin de précisions pour tes versements\u00a0: ${list}`,
    tiers: 'Finalise tes niveaux pour que tes fans puissent les voir',
    rejected: 'Ta page n’est pas encore autorisée à recevoir des versements',
    replies: (n: number) => (n === 1 ? 'Réponds à un message payant' : `Réponds à ${n} messages payants`),
    calls: (n: number) => (n === 1 ? 'Tu as bientôt un appel vidéo' : `Tu as bientôt ${n} appels vidéo`),
    requests: (n: number) => (n === 1 ? 'Traite une demande' : `Traite ${n} demandes`),
    questions: (n: number) =>
      n === 1 ? 'Réponds à une question payante' : `Réponds à ${n} questions payantes`,
    fading: (n: number) =>
      n === 1 ? 'Un membre est moins actif qu’avant' : `${n} membres sont moins actifs qu’avant`,
  },
  it: {
    payout: 'Configura gli accrediti per mostrare le offerte a pagamento',
    requirements: (list: string) => `Stripe richiede altri dati per gli accrediti: ${list}`,
    tiers: 'Completa i livelli per renderli visibili ai fan',
    rejected: 'La tua pagina non è ancora abilitata a ricevere accrediti',
    replies: (n: number) =>
      n === 1 ? 'Rispondi a un messaggio a pagamento' : `Rispondi a ${n} messaggi a pagamento`,
    calls: (n: number) =>
      n === 1 ? 'Hai una videochiamata in programma a breve' : `Hai ${n} videochiamate in programma a breve`,
    requests: (n: number) => (n === 1 ? 'Gestisci una richiesta' : `Gestisci ${n} richieste`),
    questions: (n: number) =>
      n === 1 ? 'Rispondi a una domanda a pagamento' : `Rispondi a ${n} domande a pagamento`,
    fading: (n: number) =>
      n === 1 ? 'Un membro è meno attivo di prima' : `${n} membri sono meno attivi di prima`,
  },
  nl: {
    payout: 'Stel uitbetalingen in om je betaalde aanbod te tonen',
    requirements: (list: string) => `Stripe heeft meer gegevens nodig voor je uitbetalingen: ${list}`,
    tiers: 'Rond je niveaus af zodat fans ze kunnen zien',
    rejected: 'Je pagina is nog niet goedgekeurd voor uitbetalingen',
    replies: (n: number) =>
      n === 1 ? 'Beantwoord een betaald bericht' : `Beantwoord ${n} betaalde berichten`,
    calls: (n: number) =>
      n === 1 ? 'Je hebt binnenkort een videogesprek' : `Je hebt binnenkort ${n} videogesprekken`,
    requests: (n: number) => (n === 1 ? 'Handel een verzoek af' : `Handel ${n} verzoeken af`),
    questions: (n: number) => (n === 1 ? 'Beantwoord een betaalde vraag' : `Beantwoord ${n} betaalde vragen`),
    fading: (n: number) =>
      n === 1 ? 'Eén lid is minder actief dan voorheen' : `${n} leden zijn minder actief dan voorheen`,
  },
  pt: {
    payout: 'Configure os repasses para exibir suas ofertas pagas',
    requirements: (list: string) => `A Stripe precisa de mais informações para os repasses: ${list}`,
    tiers: 'Conclua os níveis para que seus fãs possam vê-los',
    rejected: 'Sua página ainda não foi aprovada para receber repasses',
    replies: (n: number) => (n === 1 ? 'Responda a uma mensagem paga' : `Responda a ${n} mensagens pagas`),
    calls: (n: number) =>
      n === 1 ? 'Você terá uma videochamada em breve' : `Você terá ${n} videochamadas em breve`,
    requests: (n: number) => (n === 1 ? 'Atenda a um pedido' : `Atenda a ${n} pedidos`),
    questions: (n: number) => (n === 1 ? 'Responda a uma pergunta paga' : `Responda a ${n} perguntas pagas`),
    fading: (n: number) =>
      n === 1 ? 'Um membro está menos ativo que antes' : `${n} membros estão menos ativos que antes`,
  },
};

/** Unabhängig von der ersten Seite der Angebotslisten und dem angezeigten Umsatzzeitraum. */
async function salesProgress(db: DbLike, id: string, minor: boolean) {
  const [row] = await db.$queryRaw<{ draft: boolean; offer: boolean; confirmed: boolean }[]>`
    with enabled as (select feature from creator_features where creator_id = ${id}::uuid and enabled)
    select
      exists(select 1 from tiers where creator_id = ${id}::uuid and status = 'draft'
        and 'memberships' in (select feature from enabled)) as draft,
      exists(select 1 from payments where creator_id = ${id}::uuid
        and status in ('succeeded', 'partially_refunded') and paid_at is not null and gross_minor > 0) as confirmed,
      ('tips' in (select feature from enabled) or exists(
        select 1 from prices p where p.creator_id = ${id}::uuid and p.valid_until is null and p.amount_minor > 0
          and (
            ('memberships' in (select feature from enabled) and exists(
              select 1 from tiers where id = p.tier_id and status = 'published'))
            or ('shop' in (select feature from enabled) and (
              exists(select 1 from products where id = p.product_id and status = 'published' and deleted_at is null)
              or exists(select 1 from bundles where id = p.bundle_id and status = 'published')))
            or ('courses' in (select feature from enabled) and exists(
              select 1 from courses where id = p.course_id and status = 'published'))
            or ('posts' in (select feature from enabled) and (
              exists(select 1 from passes where id = p.pass_id and status = 'published')
              or exists(select 1 from posts b join post_access_rules r on r.post_id = b.id
                where b.id = p.post_id and b.status = 'published' and b.deleted_at is null
                  and r.kind = 'purchase' and (r.available_from is null or r.available_from <= now()))))
          )
      ) or (not ${minor} and 'forum' in (select feature from enabled) and exists(
        select 1 from forum_question_rounds r
          join forum_question_prices p on p.thread_id = r.thread_id
          join forum_threads t on t.id = r.thread_id
          join forums f on f.id = t.forum_id
        where r.creator_id = ${id}::uuid and r.starts_at <= now() and r.ends_at > now()
          and t.status = 'visible' and t.deleted_at is null and t.locked_at is null and f.deleted_at is null
      )) or (not ${minor} and 'inbox' in (select feature from enabled) and (
        exists(select 1 from inbox_settings join inbox_prices using (creator_id)
          where creator_id = ${id}::uuid and paid_messages_enabled and who_can_write <> 'nobody')
        or exists(select 1 from request_types r join request_type_prices p on p.request_type_id = r.id
          where r.creator_id = ${id}::uuid and r.status = 'published')
        or exists(select 1 from booking_types b join booking_type_prices p on p.booking_type_id = b.id
          where b.creator_id = ${id}::uuid and b.status = 'published'
            and exists(select 1 from availability_rules where creator_id = b.creator_id))
        or exists(select 1 from group_sessions s join group_session_prices p on p.session_id = s.id
          where s.creator_id = ${id}::uuid and s.status = 'published' and s.starts_at > now())
      ))) as offer`;
  return row!;
}

/** Übersicht nach dem Veröffentlichen (MB-9). Umsatz ist der bezahlte Betrag vor Gebühren. */
export async function studioRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get(
    '/studio/choices',
    { config: { access: 'user' }, schema: { querystring: choiceQuery } },
    (request) => studioChoices(db, requireCreator(request).creatorId, request.query),
  );

  app.get('/studio/home', { config: { access: 'user', team: 'any' } }, async (request) => {
    const { creatorId, userId, team } = requireCreator(request);
    const may = (role: TeamRole) => !team || team.roles.includes(role);
    const [creator, user] = await Promise.all([
      db.creators.findUniqueOrThrow({ where: { id: creatorId } }),
      db.users.findUniqueOrThrow({ where: { id: userId }, select: { time_zone: true, birth_date: true } }),
    ]);
    const zone = user.time_zone;
    const [revenue, [counts], account, paid, sales, unanswered, requested, calls, questions, fading] =
      await Promise.all([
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
        team ? null : db.payout_accounts.findUnique({ where: { creator_id: creatorId } }),
        team ? false : paidOffersVisible(db, creatorId),
        team ? null : salesProgress(db, creatorId, isMinor(user.birth_date)),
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
    const texts = TASKS[requestPageLocale(request)];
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
      const list = missingDetails(missing, requestPageLocale(request)).join(', ');
      tasks.push(task('payout_requirements', texts.requirements(list), '/seite?aufgabe=payout_account'));
    } else if (!account && !paid && sales?.offer) {
      tasks.push(task('payout_requirements', texts.payout, '/seite?aufgabe=payout_account'));
    }
    if (sales?.draft) {
      tasks.push(task('checklist', texts.tiers, '/seite?aufgabe=tiers_ready'));
    }
    if (fading) tasks.push(task('members_fading', texts.fading(fading), '/studio/mitglieder?sinkt=true'));
    const firstSale = () => {
      if (!sales || creator.status !== 'published' || isDemoCreator(creatorId)) return null;
      if (sales.confirmed) return 'confirmed';
      if (!sales.offer) return 'offer';
      if (!paid || missing.length || creator.review_status === 'rejected') return 'payout';
      return 'preview';
    };
    return {
      first_sale: firstSale(),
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
