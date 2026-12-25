import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { splitEmailJob, type SplitEmailJob } from '@aera/core/queues';
import { splitInviteEnd, type SplitKind } from '@aera/core/splits';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

interface Facts {
  /** Die andere Seite, bei Abgelehntem ohne Konto die eingeladene Adresse. */
  name: string;
  /** «10 % von «Beat Tape»», mit Aufgabe. */
  share: string;
  /** Bis wann sich die Einladung annehmen lässt. */
  day: string;
}
type Event = SplitEmailJob['event'];
const partOf = { de: 'von', en: 'of', es: 'de', fr: 'de', it: 'di', nl: 'van', pt: 'de' };
const ended = mailTexts(
  ({ name, share }: Facts): EmailText => ({
    subject: `${name} hat euren geteilten Umsatz beendet`,
    intro: [
      '',
      share,
      ': Für neue Zahlungen gilt der Anteil nicht mehr. Was bis jetzt verteilt wurde, bleibt.',
    ],
    button: 'Kooperationen ansehen',
    note: 'Wird eine frühere Zahlung erstattet, geht auch der Anteil daran zurück.',
  }),
  (tr) =>
    ({ name, share }: Facts): EmailText => ({
      subject: tr('{0} ended your revenue share', name),
      intro: [
        '',
        share,
        tr(': the share no longer applies to new payments. Everything shared so far stays yours.'),
      ],
      button: tr('View collaborations'),
      note: tr('If an earlier payment is refunded, its share is returned too.'),
    }),
);
const texts: Record<PageLocale, Record<Event, (facts: Facts) => EmailText>> = mailTexts(
  {
    invited: ({ name, share, day }) => ({
      subject: `${name} möchte Einnahmen mit dir teilen`,
      intro: [
        'Du sollst ',
        share,
        ` bekommen, automatisch bei jeder Zahlung. Annehmen kannst du bis zum ${day}.`,
      ],
      button: 'Einladung ansehen',
      note: 'Du kennst diese Seite nicht? Dann ignoriere die E-Mail. Ohne deine Zustimmung passiert nichts.',
    }),
    accepted: ({ name, share }) => ({
      subject: `${name} hat den Anteil angenommen`,
      intro: ['', share, ' geht ab jetzt bei jeder Zahlung automatisch weiter.'],
      button: 'Kooperationen ansehen',
      note: 'Beenden kannst du das jederzeit.',
    }),
    declined: ({ name, share }) => ({
      subject: `${name} hat den Anteil abgelehnt`,
      intro: ['', share, ' bleibt damit bei dir.'],
      button: 'Kooperationen ansehen',
      note: 'Du kannst jederzeit einen neuen Anteil anbieten.',
    }),
    ended_by_creator: ended.de,
    ended_by_recipient: ended.de,
  },
  (tr, language) => ({
    invited: ({ name, share, day }) => ({
      subject: tr('{0} wants to share revenue with you', name),
      intro: [
        tr('You’d get '),
        share,
        tr(', automatically with every payment. You can accept until {0}.', day),
      ],
      button: tr('View invitation'),
      note: tr('Don’t know this page? Just ignore this email. Nothing happens unless you accept.'),
    }),
    accepted: ({ name, share }) => ({
      subject: tr('{0} accepted their share', name),
      intro: [tr('From now on, '), share, tr(' is passed on automatically with every payment.')],
      button: tr('View collaborations'),
      note: tr('You can end this at any time.'),
    }),
    declined: ({ name, share }) => ({
      subject: tr('{0} declined their share', name),
      intro: [tr('That means '), share, tr(' stays with you.')],
      button: tr('View collaborations'),
      note: tr('You can offer a new share at any time.'),
    }),
    ended_by_creator: ended[language],
    ended_by_recipient: ended[language],
  }),
);

const KINDS: Record<PageLocale, Record<SplitKind, string>> = mailTexts(
  {
    memberships: 'Mitgliedschaften',
    posts: 'Beiträgen',
    products: 'Produkten und Kursen',
    contact: 'Nachrichten, Anfragen und Calls',
    tips: 'Trinkgeld',
  },
  (tr) => ({
    memberships: tr('memberships'),
    posts: tr('posts'),
    products: tr('products and courses'),
    contact: tr('messages, requests and calls'),
    tips: tr('tips'),
  }),
);

/** In welchem Stand der Vereinbarung eine E-Mail noch stimmt. */
const STILL: Record<Event, string> = {
  invited: 'invited',
  accepted: 'active',
  declined: 'declined',
  ended_by_creator: 'ended',
  ended_by_recipient: 'ended',
};

/** Hält beide Seiten eines geteilten Umsatzes auf dem Laufenden (P-1, P-3). */
export async function sendSplitEmail(deps: EmailDeps, data: unknown) {
  const { id, event } = splitEmailJob.parse(data);
  const { db, webOrigin } = deps;
  const owner = { include: { users_creators_owner_user_idTousers: true } } as const;
  const split = await db.splits.findUnique({
    where: { id },
    include: {
      posts: { select: { title: true } },
      products: { select: { name: true } },
      courses: { select: { name: true } },
      creators_splits_creator_idTocreators: owner,
      creators_splits_recipient_idTocreators: owner,
    },
  });
  if (split?.status !== STILL[event]) return 'obsolete';
  const giver = split.creators_splits_creator_idTocreators;
  const receiver = split.creators_splits_recipient_idTocreators;
  const toReceiver = event === 'invited' || event === 'ended_by_creator';
  if (event === 'invited' && splitInviteEnd(split.invited_at) < new Date()) return 'obsolete';
  const [target, other] = toReceiver ? [receiver, giver] : [giver, receiver];
  if (giver.status === 'deleted' || target?.status === 'deleted') return 'obsolete';
  const email = target?.users_creators_owner_user_idTousers.email ?? (toReceiver ? split.email : null);
  if (!email) return 'obsolete';
  if (await isSuppressed(db, email)) return 'suppressed';
  const known = await db.users.findFirst({ where: { email, status: 'active' } });
  // Wer noch kein Konto hat, erhält die Sprache der Person, die einlädt.
  const person = known ?? giver.users_creators_owner_user_idTousers;
  const locale = storedLocale(person.locale);
  const list = new Intl.ListFormat(locale, { type: 'conjunction' });
  const about =
    split.posts?.title ??
    split.products?.name ??
    split.courses?.name ??
    list.format(split.kinds.map((kind) => KINDS[locale][kind as SplitKind]));
  const percent = `${new Intl.NumberFormat(formatLocale(locale)).format(split.share_bps / 100)} %`;
  const of = split.scope === 'page' ? about : locale === 'de' ? `«${about}»` : `“${about}”`;
  const share = `${percent} ${partOf[locale]} ${of}${split.role ? ` (${split.role})` : ''}`;
  const day = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: 'long',
    timeZone: person.time_zone,
  }).format(splitInviteEnd(split.invited_at));
  // Wer eingeladen ist, hat vielleicht noch keine Seite; «Beteiligungen» führt dann weiter.
  const path = toReceiver ? '/beteiligungen' : '/studio/kooperationen';
  await deliver(
    deps,
    {
      to: email,
      ...renderEmail(
        locale,
        `${webOrigin}/anmelden?weiter=${path}`,
        texts[locale][event]({ name: other?.name ?? split.email ?? '', share, day }),
      ),
    },
    { kind: 'invite', user_id: known?.id, creator_id: giver.id },
  );
  return 'sent';
}
