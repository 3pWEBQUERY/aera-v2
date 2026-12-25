import { storedLocale, formatLocale } from '@aera/core/translation';
import { PLAN_NAMES, toPlan } from '@aera/core/flags';
import { planEmailJob, type PlanEmailJob } from '@aera/core/queues';
import type { Db } from '@aera/db';
import { graceEnd, syncPlan, unpaidPlans, type PlanChange } from '@aera/db/plans';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import type { Payments } from './payments';

const texts = mailTexts(
  {
    started: (plan: string, _name: string, day: string): EmailText => ({
      subject: `Du bist jetzt im ${plan}-Tarif`,
      intro: ['Er gilt bis zum ', day, ' und verlängert sich danach jeden Monat.'],
      button: 'Zum Tarif',
      note: 'Dort findest du deine Rechnungen und kannst jederzeit auf das Ende des Monats kündigen.',
    }),
    payment_failed: (plan: string, name: string, day: string): EmailText => ({
      subject: `Die Zahlung für ${plan} hat nicht geklappt`,
      intro: [
        `Wir konnten den ${plan}-Tarif von «${name}» nicht abbuchen. Er bleibt noch bis zum `,
        day,
        '.',
      ],
      button: 'Zahlungsart ändern',
      note: 'Hinterlege bis dahin eine andere Zahlungsart, dann buchen wir gleich nochmals ab. Sonst wechselt deine Seite in den Standard-Tarif.',
    }),
    ended: (plan: string, name: string): EmailText => ({
      subject: `Dein ${plan}-Tarif ist zu Ende`,
      intro: ['Für ', `«${name}»`, ' gilt ab jetzt der Standard-Tarif.'],
      button: 'Zum Tarif',
      note: 'Deine Inhalte und Mitglieder bleiben, wie sie sind. Du kannst jederzeit wieder wechseln.',
    }),
  },
  (tr) => ({
    started: (plan: string, _name: string, day: string): EmailText => ({
      subject: tr('You’re now on the {0} plan', plan),
      intro: [tr('It runs until '), day, tr(' and then renews every month.')],
      button: tr('Go to your plan'),
      note: tr(
        'You’ll find your invoices there, and you can cancel at any time, effective at the end of the month.',
      ),
    }),
    payment_failed: (plan: string, name: string, day: string): EmailText => ({
      subject: tr('Your payment for {0} didn’t go through', plan),
      intro: [tr('We couldn’t charge the {0} plan for “{1}”. It stays active until ', plan, name), day, '.'],
      button: tr('Change payment method'),
      note: tr(
        'Add another payment method by then and we’ll try again right away. Otherwise your page moves to the Standard plan.',
      ),
    }),
    ended: (plan: string, name: string): EmailText => ({
      subject: tr('Your {0} plan has ended', plan),
      intro: [tr('The Standard plan now applies to '), tr('“{0}”', name), '.'],
      button: tr('Go to your plan'),
      note: tr('Your content and members stay as they are. You can switch again at any time.'),
    }),
  }),
);
const PATHS: Record<PlanChange, string> = {
  started: '/studio/tarif',
  payment_failed: '/konto/zahlungsarten?waehrung=CHF',
  ended: '/studio/tarif',
};

/** Nachricht an den Creator, wenn ein Tarif beginnt, eine Abbuchung scheitert oder er endet (S-7). */
export async function sendPlanEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id, change } = planEmailJob.parse(data);
  const plan = await db.creator_plans.findUnique({
    where: { id },
    include: { creators: { include: { users_creators_owner_user_idTousers: true } } },
  });
  // Inzwischen bezahlt oder beendet.
  if (!plan || (change === 'payment_failed' && (plan.status !== 'past_due' || plan.ended_at)))
    return 'obsolete';
  const { users_creators_owner_user_idTousers: user, name } = plan.creators;
  if (!user.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';
  const locale = storedLocale(user.locale);
  const day = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: 'long',
    timeZone: user.time_zone,
  }).format(graceEnd(plan) ?? plan.current_period_end ?? new Date());
  await deliver(
    deps,
    {
      to: user.email,
      ...renderEmail(
        locale,
        new URL(PATHS[change], webOrigin).href,
        texts[locale][change](PLAN_NAMES[toPlan(plan.plan_code)], name, day),
      ),
    },
    {
      kind: change === 'payment_failed' ? 'payment_failed' : 'subscription',
      user_id: user.id,
      creator_id: plan.creator_id,
    },
  );
  return 'sent';
}

/** Beendet den Tarif, wenn eine Abbuchung nach der Frist noch offen ist. Darauf, was Stripe dann täte, ist kein Verlass. */
export async function endUnpaidPlans(
  deps: { db: Db; payments: Payments; sendPlanEmail(job: PlanEmailJob): Promise<unknown> },
  report: (err: unknown, id: string) => void,
) {
  const { db, payments } = deps;
  for (const { id, creator_id, stripe_subscription_id } of await unpaidPlans(db)) {
    try {
      const { state } = await payments.membership(stripe_subscription_id!);
      // Eben doch noch bezahlt; das Ereignis dazu ist unterwegs.
      if (state.status === 'active') continue;
      await payments.endMembership(stripe_subscription_id!);
      const ended = await payments.membership(stripe_subscription_id!);
      const result = await db.$transaction((tx) => syncPlan(tx, creator_id, ended.state));
      if (result?.change) await deps.sendPlanEmail({ id, change: result.change });
    } catch (err) {
      report(err, id);
    }
  }
}
