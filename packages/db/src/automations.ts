import { fillName, type Trigger } from '@aera/core/automations';
import { giveAccess, isOffered, type AccessKind } from './access';
import { isClosing } from './deletion';
import type { MessageNotice } from './inbox';
import type { automation_runs, automations, Db, DbLike, Prisma, subscriptions } from './index';

/*
 * Automationen (B-8, ST-8): Ein Auslöser plant die Schritte jeder passenden Regel in derselben Transaktion, der Worker
 * führt sie aus, sobald sie fällig sind. Den Inhalt liest er erst dann; Änderungen gelten also auch für Geplantes.
 */

export interface Conditions {
  /** Nur für diese Stufen. */
  tier_ids?: string[];
  /** Nur beim Kauf eines dieser Beiträge oder Produkte. */
  item_ids?: string[];
  /** Je Person nur beim ersten Anlass. */
  once?: boolean;
}
export interface Action {
  type: string;
  /** Stunden nach dem Auslöser. */
  delay_hours: number;
  [detail: string]: unknown;
}
export const actionsOf = (row: Pick<automations, 'actions'>) => row.actions as unknown as Action[];

const HOUR = 3600_000;

/** Plant alle passenden Regeln. `source_key` nennt den Anlass; derselbe plant nie zweimal. */
export async function triggerAutomations(
  tx: DbLike,
  event: {
    creator_id: string;
    user_id: string;
    trigger: Trigger;
    source_key: string;
    data?: { tier_id?: string; item_ids?: string[] };
  },
) {
  const { creator_id, user_id, trigger, source_key, data } = event;
  const rules = await tx.automations.findMany({ where: { creator_id, trigger, enabled: true } });
  const now = Date.now();
  for (const rule of rules) {
    const { tier_ids, item_ids, once } = rule.conditions as Conditions;
    if (tier_ids?.length && !tier_ids.includes(data?.tier_id ?? '')) continue;
    if (item_ids?.length && !data?.item_ids?.some((id) => item_ids.includes(id))) continue;
    if (once && (await tx.automation_runs.count({ where: { automation_id: rule.id, user_id } }))) continue;
    await tx.automation_runs.createMany({
      data: actionsOf(rule).map(({ delay_hours }, step) => ({
        creator_id,
        automation_id: rule.id,
        user_id,
        source_key,
        step,
        due_at: new Date(now + delay_hours * HOUR),
      })),
      skipDuplicates: true,
    });
  }
}

/** Meldet einen Anlass rund um eine Mitgliedschaft. */
export const triggerMembership = (
  tx: DbLike,
  { id, creator_id, user_id, tier_id }: subscriptions,
  trigger: 'member_started' | 'member_canceling' | 'member_ended',
) => triggerAutomations(tx, { creator_id, user_id, trigger, source_key: id, data: { tier_id } });

/**
 * Schreibt im Namen des Creators ins Postfach. Ergibt null, wenn die Person hier nichts mehr bekommen soll. Die
 * Nachricht zählt nicht als Antwort: Bezahlte Nachrichten bleiben offen, und das Gespräch gilt weiter als unbeantwortet.
 */
export async function sendAutomatic(
  tx: DbLike,
  { creator_id, user_id, text }: { creator_id: string; user_id: string; text: string },
): Promise<MessageNotice | null> {
  const [creator, person] = await Promise.all([
    tx.creators.findUniqueOrThrow({
      where: { id: creator_id },
      include: { creator_features: { where: { feature: 'inbox', enabled: true } } },
    }),
    tx.users.findUniqueOrThrow({ where: { id: user_id } }),
  ]);
  if (creator.status !== 'published' || !creator.creator_features.length || person.status !== 'active')
    return null;
  const conversation = await tx.conversations.upsert({
    where: { creator_id_user_id: { creator_id, user_id } },
    create: { creator_id, user_id },
    update: {},
  });
  if (conversation.blocked_at) return null;
  const now = new Date();
  const message = await tx.messages.create({
    data: {
      creator_id,
      conversation_id: conversation.id,
      sender_user_id: creator.owner_user_id,
      from_creator: true,
      automatic: true,
      body: fillName(text, person.display_name),
      created_at: now,
    },
  });
  await tx.conversations.update({ where: { id: conversation.id }, data: { last_message_at: now } });
  return {
    message_id: message.id,
    conversation_id: conversation.id,
    users: [user_id, creator.owner_user_id],
  };
}

export type ActionResult = { notice?: MessageNotice } | 'skipped';
/** Führt einen Schritt in der laufenden Transaktion aus. */
type Runner = (tx: DbLike, run: automation_runs, action: Action) => Promise<ActionResult>;

/** Art eines Schritts → was er tut. Weitere Arten hier eintragen. */
const RUNNERS: Record<string, Runner> = {
  message: async (tx, { creator_id, user_id }, action) => {
    const notice = await sendAutomatic(tx, { creator_id, user_id, text: String(action.text) });
    return notice ? { notice } : 'skipped';
  },
  access: async (tx, { creator_id, user_id }, action) => {
    const target = {
      resource_type: action.resource_type as AccessKind,
      resource_id: String(action.resource_id),
    };
    const days = action.days as number | null;
    const person = await tx.users.findUniqueOrThrow({ where: { id: user_id } });
    // Was inzwischen nicht mehr angeboten wird, verschenkt auch eine Automation nicht.
    if (person.status !== 'active' || !(await isOffered(tx, creator_id, target))) return 'skipped';
    const ends_at = days ? new Date(Date.now() + days * 24 * HOUR) : null;
    return (await giveAccess(tx, { creator_id, user_id, ...target, ends_at })) ? {} : 'skipped';
  },
};

const LIVE = { in: ['active', 'past_due', 'paused'] };
const paid = async (tx: DbLike, { source_key: id }: automation_runs) =>
  (await tx.orders.count({ where: { id, status: 'paid' } })) > 0;

/** Gilt der Anlass noch? Wer inzwischen gekündigt hat und keinen Zugang mehr besitzt, bekommt kein Willkommen. */
const STILL_VALID: Record<Trigger, (tx: DbLike, run: automation_runs) => Promise<boolean>> = {
  member_started: async (tx, run) =>
    (await tx.subscriptions.count({
      where: { id: run.source_key, status: LIVE },
    })) > 0 ||
    // Der Anlass kann auch ein eingelöstes Geschenk sein (E-10).
    (await tx.entitlements.count({
      where: {
        source_type: 'gift',
        source_id: run.source_key,
        revoked_at: null,
        ends_at: { gt: new Date() },
      },
    })) > 0,
  member_canceling: async (tx, run) =>
    (await tx.subscriptions.count({
      where: { id: run.source_key, status: LIVE, cancel_at_period_end: true },
    })) > 0,
  // Wer inzwischen wieder Mitglied ist, braucht keinen Abschied.
  member_ended: async (tx, { creator_id, user_id }) =>
    (await tx.subscriptions.count({ where: { creator_id, user_id, status: LIVE } })) === 0,
  followed: async (tx, { creator_id, user_id }) =>
    (await tx.follows.count({ where: { creator_id, user_id, unfollowed_at: null } })) > 0,
  purchased: paid,
  tipped: paid,
};

/** So viele Schritte übernimmt ein Durchgang. */
const BATCH = 200;

/** Führt alle fälligen Schritte aus. Jeder läuft für sich, ein Fehler hält die anderen nicht auf. */
export async function runDueAutomations(db: Db, report: (err: unknown, id: string) => void) {
  const due = await db.automation_runs.findMany({
    where: { status: 'waiting', due_at: { lte: new Date() } },
    orderBy: [{ due_at: 'asc' }, { step: 'asc' }],
    select: { id: true },
    take: BATCH,
  });
  const notices: MessageNotice[] = [];
  for (const { id } of due) {
    const finish = (tx: DbLike, data: Prisma.automation_runsUpdateInput) =>
      tx.automation_runs.update({ where: { id }, data: { ...data, finished_at: new Date() } });
    try {
      const result = await db.$transaction(async (tx) => {
        // Ein zweiter Worker überspringt, was hier schon läuft.
        const [mine] = await tx.$queryRaw<{ id: string }[]>`
          select id from automation_runs where id = ${id}::uuid and status = 'waiting' for update skip locked`;
        if (!mine) return 'skipped';
        const run = await tx.automation_runs.findUniqueOrThrow({
          where: { id },
          include: { automations: true },
        });
        const action = actionsOf(run.automations)[run.step];
        const valid =
          run.automations.enabled &&
          !(await isClosing(tx, run.creator_id)) &&
          (await STILL_VALID[run.automations.trigger as Trigger](tx, run));
        const runner = action && RUNNERS[action.type];
        if (action && !runner) throw new Error(`Unbekannter Schritt «${action.type}»`);
        const done = valid && runner ? await runner(tx, run, action) : 'skipped';
        await finish(tx, { status: done === 'skipped' ? 'skipped' : 'done' });
        return done;
      });
      if (result !== 'skipped' && result.notice) notices.push(result.notice);
    } catch (err) {
      report(err, id);
      await finish(db, { status: 'failed', error: String(err).slice(0, 500) }).catch((e) => report(e, id));
    }
  }
  return notices;
}
