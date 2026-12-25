import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { bundleEmailJob, type BundleEmailJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

interface Facts {
  /** Die andere Seite. */
  name: string;
  bundle: string;
  percent: string;
}
type Event = BundleEmailJob['event'];
const texts: Record<PageLocale, Record<Event, (facts: Facts) => EmailText>> = mailTexts(
  {
    invited: ({ name, bundle, percent }) => ({
      subject: `${name} möchte ein Bundle mit dir verkaufen`,
      intro: [
        'Im Bundle ',
        bundle,
        ` stehen eure Produkte zusammen zu einem Preis. Du bekommst ${percent} % von jedem Verkauf.`,
      ],
      button: 'Angebot ansehen',
      note: 'Welche deiner Produkte dabei sind, wählst du selbst. Ohne deine Zusage passiert nichts.',
    }),
    changed: ({ name, bundle, percent }) => ({
      subject: `${name} hat den Preis eures Bundles geändert`,
      intro: ['', bundle, ` ruht, bis du dem neuen Preis zustimmst. Dein Anteil bleibt bei ${percent} %.`],
      button: 'Neuen Preis ansehen',
      note: 'Was schon verkauft ist, bleibt, wie es war.',
    }),
    accepted: ({ name, bundle }) => ({
      subject: `${name} macht bei deinem Bundle mit`,
      intro: ['Im Bundle ', bundle, ' sind jetzt auch die Produkte deines Partners.'],
      button: 'Bundle ansehen',
      note: 'Hast du es schon veröffentlicht, steht es im Shop, sobald alle zugesagt haben.',
    }),
    declined: ({ name, bundle }) => ({
      subject: `${name} macht bei deinem Bundle nicht mit`,
      intro: ['Die Einladung zu ', bundle, ' ist abgelehnt.'],
      button: 'Bundle ansehen',
      note: 'Du kannst jemand anderen einladen.',
    }),
    ended_by_creator: ({ name, bundle }) => ({
      subject: `${name} hat euer gemeinsames Bundle beendet`,
      intro: ['Deine Produkte sind nicht mehr in ', bundle, '. Was schon verkauft ist, bleibt verteilt.'],
      button: 'Kooperationen ansehen',
      note: 'Wer das Bundle gekauft hat, behält deine Produkte.',
    }),
    ended_by_partner: ({ name, bundle }) => ({
      subject: `${name} ist aus deinem Bundle ausgestiegen`,
      intro: ['', bundle, ' steht nicht mehr im Shop, denn ein Teil der Produkte fehlt.'],
      button: 'Bundle ansehen',
      note: 'Prüfe Inhalt und Preis, dann kannst du es wieder veröffentlichen.',
    }),
  },
  (tr) => ({
    invited: ({ name, bundle, percent }) => ({
      subject: tr('{0} wants to sell a bundle with you', name),
      intro: [
        tr('The bundle '),
        bundle,
        tr(' sells your products together at one price. You get {0} % of every sale.', percent),
      ],
      button: tr('View offer'),
      note: tr('You choose which of your products are included. Nothing happens unless you agree.'),
    }),
    changed: ({ name, bundle, percent }) => ({
      subject: tr('{0} changed the price of your bundle', name),
      intro: [
        '',
        bundle,
        tr(' is on hold until you agree to the new price. Your share stays at {0} %.', percent),
      ],
      button: tr('View new price'),
      note: tr('Past sales stay as they were.'),
    }),
    accepted: ({ name, bundle }) => ({
      subject: tr('{0} joined your bundle', name),
      intro: [tr('The bundle '), bundle, tr(' now includes your partner’s products.')],
      button: tr('View bundle'),
      note: tr('If you’ve already published it, it goes on sale as soon as everyone has agreed.'),
    }),
    declined: ({ name, bundle }) => ({
      subject: tr('{0} won’t join your bundle', name),
      intro: [tr('The invitation to '), bundle, tr(' was declined.')],
      button: tr('View bundle'),
      note: tr('You can invite someone else.'),
    }),
    ended_by_creator: ({ name, bundle }) => ({
      subject: tr('{0} ended your joint bundle', name),
      intro: [
        tr('Your products are no longer part of '),
        bundle,
        tr('. Everything shared so far stays yours.'),
      ],
      button: tr('View collaborations'),
      note: tr('Anyone who bought the bundle keeps your products.'),
    }),
    ended_by_partner: ({ name, bundle }) => ({
      subject: tr('{0} left your bundle', name),
      intro: ['', bundle, tr(' is no longer on sale because some of its products are missing.')],
      button: tr('View bundle'),
      note: tr('Check the contents and price, then you can publish it again.'),
    }),
  }),
);
/** In welchem Stand eine E-Mail noch stimmt. */
const STILL: Record<Event, string> = {
  invited: 'invited',
  changed: 'invited',
  accepted: 'active',
  declined: 'declined',
  ended_by_creator: 'ended',
  ended_by_partner: 'ended',
};

/** Hält beide Seiten eines gemeinsamen Bundles auf dem Laufenden (P-2). */
export async function sendBundleEmail(deps: EmailDeps, data: unknown) {
  const { id, event } = bundleEmailJob.parse(data);
  const { db, webOrigin } = deps;
  const owner = { include: { users_creators_owner_user_idTousers: true } } as const;
  const row = await db.bundle_partners.findUnique({
    where: { id },
    include: { creators: owner, bundles: { include: { creators: owner } } },
  });
  if (row?.status !== STILL[event]) return 'obsolete';
  const toPartner = event === 'invited' || event === 'changed' || event === 'ended_by_creator';
  const [to, other] = toPartner ? [row.creators, row.bundles.creators] : [row.bundles.creators, row.creators];
  const person = to.users_creators_owner_user_idTousers;
  if (to.status === 'deleted' || other.status === 'deleted' || !person.email) return 'obsolete';
  if (await isSuppressed(db, person.email)) return 'suppressed';
  const locale = storedLocale(person.locale);
  const { name } = row.bundles;
  const path = toPartner ? '/studio/kooperationen' : '/studio/angebote';
  await deliver(
    deps,
    {
      to: person.email,
      ...renderEmail(
        locale,
        `${webOrigin}/anmelden?weiter=${path}`,
        texts[locale][event]({
          name: other.name,
          bundle: locale === 'de' ? `«${name}»` : `“${name}”`,
          percent: new Intl.NumberFormat(formatLocale(locale)).format(row.share_bps / 100),
        }),
      ),
    },
    { kind: 'invite', user_id: person.id, creator_id: row.creator_id },
  );
  return 'sent';
}
