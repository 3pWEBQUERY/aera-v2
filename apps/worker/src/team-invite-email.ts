import { rowJob } from '@aera/core/queues';
import { inviteEnd } from '@aera/core/team';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

const texts: Record<'de' | 'en', (name: string, day: string) => EmailText> = {
  de: (name, day) => ({
    subject: `${name} lädt dich ins Team ein`,
    intro: ['Melde dich mit dieser E-Mail-Adresse an und nimm die Einladung bis zum ', day, ' an.'],
    button: 'Einladung ansehen',
    note: 'Du kennst diese Seite nicht? Dann ignoriere die E-Mail. Ohne deine Zustimmung passiert nichts.',
  }),
  en: (name, day) => ({
    subject: `${name} invited you to their team`,
    intro: ['Sign in with this email address and accept the invitation by ', day, '.'],
    button: 'View invitation',
    note: 'Don’t know this page? Just ignore this email. Nothing happens unless you accept.',
  }),
};

/** Lädt jemanden ins Team eines Creators ein (ST-9). Der Link enthält kein Geheimnis, es zählt die Adresse. */
export async function sendTeamInviteEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const invite = await db.creator_members.findUnique({
    where: { id: rowJob.parse(data).id },
    include: { creators: { include: { users_creators_owner_user_idTousers: true } } },
  });
  if (!invite || invite.user_id || inviteEnd(invite.invited_at) < new Date()) return 'obsolete';
  const { creators: creator, email } = invite;
  if (creator.status === 'deleted') return 'obsolete';
  if (await isSuppressed(db, email)) return 'suppressed';
  const known = await db.users.findFirst({ where: { email, status: 'active' } });
  // Wer noch kein Konto hat, erhält die Sprache der Person, die einlädt.
  const person = known ?? creator.users_creators_owner_user_idTousers;
  const locale = person.locale === 'en' ? 'en' : 'de';
  const day = new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
    dateStyle: 'long',
    timeZone: person.time_zone,
  }).format(inviteEnd(invite.invited_at));
  await deliver(
    deps,
    {
      to: email,
      ...renderEmail(locale, `${webOrigin}/anmelden?weiter=/team`, texts[locale](creator.name, day)),
    },
    { kind: 'invite', user_id: known?.id, creator_id: creator.id },
  );
  return 'sent';
}
