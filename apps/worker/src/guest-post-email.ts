import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { guestPostEmailJob, type GuestPostEmailJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

interface Facts {
  /** Die andere Seite. */
  name: string;
  /** Titel des Beitrags in Anführungszeichen. */
  post: string;
  topic: string | null;
  note: string;
  /** Null ohne Anteil. */
  percent: string | null;
}
type Event = GuestPostEmailJob['event'];
const texts: Record<PageLocale, Record<Event, (facts: Facts) => EmailText>> = mailTexts(
  {
    invited: ({ name, topic, percent }) => ({
      subject: `${name} lädt dich zu einem Gast-Beitrag ein`,
      intro: [
        'Du kannst einen Beitrag für die Seite von ',
        name,
        ` schreiben.${topic ? ` Thema: ${topic}` : ''}${percent ? ` Vom Einzelverkauf bekommst du ${percent} %.` : ''}`,
      ],
      button: 'Einladung ansehen',
      note: 'Schreib den Beitrag wie gewohnt als Entwurf und reiche ihn dann ein. Dein Name steht dabei.',
    }),
    submitted: ({ name, post }) => ({
      subject: `${name} hat einen Gast-Beitrag eingereicht`,
      intro: ['', post, ' liegt als Entwurf bei deinen Beiträgen. Du entscheidest, wann er erscheint.'],
      button: 'Beitrag ansehen',
      note: 'Fehlt noch etwas? Dann gib ihn mit einem Hinweis zurück.',
    }),
    returned: ({ name, note }) => ({
      subject: `${name} wünscht eine Änderung an deinem Gast-Beitrag`,
      intro: ['Der Hinweis dazu: ', note, ''],
      button: 'Gast-Beitrag ansehen',
      note: 'Passe deinen Entwurf an und reiche ihn nochmals ein.',
    }),
    declined: ({ name }) => ({
      subject: `${name} schreibt keinen Gast-Beitrag`,
      intro: ['', name, ' hat deine Einladung abgelehnt.'],
      button: 'Kooperationen ansehen',
      note: 'Du kannst jemand anderen einladen.',
    }),
    withdrawn: ({ name }) => ({
      subject: `${name} hat den Gast-Beitrag zurückgezogen`,
      intro: ['Der Entwurf von ', name, ' ist nicht mehr bei deinen Beiträgen.'],
      button: 'Kooperationen ansehen',
      note: 'Du kannst jederzeit neu einladen.',
    }),
  },
  (tr) => ({
    invited: ({ name, topic, percent }) => ({
      subject: tr('{0} invited you to write a guest post', name),
      intro: [
        tr('You can write a post for the page of '),
        name,
        tr(
          '.{0}{1}',
          topic ? tr(' Topic: {0}', topic) : '',
          percent ? tr(' You’ll get {0} % when it’s sold on its own.', percent) : '',
        ),
      ],
      button: tr('View invitation'),
      note: tr('Write the post as a draft like any other, then submit it. Your name appears next to it.'),
    }),
    submitted: ({ name, post }) => ({
      subject: tr('{0} submitted a guest post', name),
      intro: ['', post, tr(' is now a draft among your posts. You decide when it’s published.')],
      button: tr('View post'),
      note: tr('Something missing? Send it back with a note.'),
    }),
    returned: ({ name, note }) => ({
      subject: tr('{0} asked for a change to your guest post', name),
      intro: [tr('Their note: '), note, ''],
      button: tr('View guest post'),
      note: tr('Update your draft and submit it again.'),
    }),
    declined: ({ name }) => ({
      subject: tr('{0} won’t be writing a guest post', name),
      intro: ['', name, tr(' declined your invitation.')],
      button: tr('View collaborations'),
      note: tr('You can invite someone else.'),
    }),
    withdrawn: ({ name }) => ({
      subject: tr('{0} withdrew their guest post', name),
      intro: [tr('The draft by '), name, tr(' is no longer among your posts.')],
      button: tr('View collaborations'),
      note: tr('You can send a new invitation at any time.'),
    }),
  }),
);
/** In welchem Stand eine E-Mail noch stimmt. */
const STILL: Record<Event, string> = {
  invited: 'invited',
  submitted: 'submitted',
  returned: 'invited',
  declined: 'declined',
  withdrawn: 'ended',
};

/** Hält beide Seiten eines Gast-Beitrags auf dem Laufenden (P-4). */
export async function sendGuestPostEmail(deps: EmailDeps, data: unknown) {
  const { id, event } = guestPostEmailJob.parse(data);
  const { db, webOrigin } = deps;
  const owner = { include: { users_creators_owner_user_idTousers: true } } as const;
  const row = await db.guest_posts.findUnique({
    where: { id },
    include: {
      creators_guest_posts_creator_idTocreators: owner,
      creators_guest_posts_guest_idTocreators: owner,
      posts_guest_posts_creator_id_post_idToposts: { select: { title: true } },
    },
  });
  if (row?.status !== STILL[event]) return 'obsolete';
  const host = row.creators_guest_posts_creator_idTocreators;
  const guest = row.creators_guest_posts_guest_idTocreators;
  const [to, other] = event === 'invited' || event === 'returned' ? [guest, host] : [host, guest];
  const person = to.users_creators_owner_user_idTousers;
  if (to.status === 'deleted' || other.status === 'deleted' || !person.email) return 'obsolete';
  if (await isSuppressed(db, person.email)) return 'suppressed';
  const locale = storedLocale(person.locale);
  const title = row.posts_guest_posts_creator_id_post_idToposts?.title ?? '';
  await deliver(
    deps,
    {
      to: person.email,
      ...renderEmail(
        locale,
        `${webOrigin}/anmelden?weiter=/studio/kooperationen`,
        texts[locale][event]({
          name: other.name,
          post: locale === 'de' ? `«${title}»` : `“${title}”`,
          topic: row.topic,
          note: row.note ?? '',
          percent: row.share_bps
            ? new Intl.NumberFormat(formatLocale(locale)).format(row.share_bps / 100)
            : null,
        }),
      ),
    },
    { kind: 'invite', user_id: person.id, creator_id: row.creator_id },
  );
  return 'sent';
}
