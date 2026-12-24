import { PLATFORM_NAMES, type Platform } from '@aera/core/channels';
import { creatorUrl } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { liveAudience, liveChannels } from '@aera/db/channels';
import { currentPlan } from '@aera/db/plans';
import { renderEmail, type EmailDeps, type EmailText } from './email';
import { unsubscribeHeaders } from './post-email';

const texts: Record<'de' | 'en', (name: string, platforms: string, title: string | null) => EmailText> = {
  de: (name, platforms, title) => ({
    subject: `${name} ist jetzt live`,
    intro: title
      ? ['', title, ` läuft gerade auf ${platforms}.`]
      : ['Der Stream läuft gerade auf ', platforms, '.'],
    button: 'Stream ansehen',
    note: `Du bekommst diese E-Mail, weil du ${name} folgst oder Mitglied bist.`,
  }),
  en: (name, platforms, title) => ({
    subject: `${name} is live now`,
    intro: title ? ['', title, ` is live on ${platforms}.`] : ['The stream is live on ', platforms, '.'],
    button: 'Watch the stream',
    note: `You’re getting this email because you follow ${name} or are a member.`,
  }),
};
const LEAVE = { de: 'Hinweise auf Streams abbestellen', en: 'Turn off live alerts' };

/** Meldet einem Fan, dass ein Creator live ist (SA-4). Ist der Stream inzwischen vorbei, geht nichts mehr hinaus. */
export async function sendLiveEmail({ db, sendMail, webOrigin }: EmailDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const message = await db.email_messages.findUnique({
    where: { id },
    include: { users: true, creators: true },
  });
  const creator = message?.creators;
  if (message?.status !== 'queued' || !creator) return 'obsolete';
  const [live, [person]] = await Promise.all([
    liveChannels(db, creator.id),
    db.$queryRaw<{ email: string }[]>`
      select u.email::text as email ${liveAudience} and c.id = ${creator.id}::uuid and u.id = ${message.user_id}::uuid`,
  ]);
  if (!person || !live.length) {
    await db.email_messages.delete({ where: { id } });
    return 'obsolete';
  }
  const token = createToken();
  await db.email_messages.update({
    where: { id },
    data: { to_email: person.email, unsubscribe_token_hash: hashToken(token) },
  });
  const locale = message.users?.locale === 'en' ? 'en' : 'de';
  const plan = await currentPlan(db, creator.id);
  const own = plan && (await db.plans.findUniqueOrThrow({ where: { code: plan.plan_code } })).own_email_brand;
  const page = creatorUrl(webOrigin, creator.handle);
  const platforms = new Intl.ListFormat(locale).format([
    ...new Set(live.map((channel) => PLATFORM_NAMES[channel.platform as Platform])),
  ]);
  const title = live.find((channel) => channel.live_title)?.live_title ?? null;
  const provider_message_id = await sendMail({
    to: person.email,
    from_name: own ? creator.name : `${creator.name} (Ovateo)`,
    headers: unsubscribeHeaders(webOrigin, token),
    ...renderEmail(
      locale,
      page,
      {
        ...texts[locale](creator.name, platforms, title),
        ...(own && { brand: { name: creator.name, url: page } }),
        leave: { label: LEAVE[locale], url: `${webOrigin}/abmelden#${token}` },
      },
      webOrigin,
    ),
  });
  await db.email_messages.update({
    where: { id },
    data: { status: 'sent', sent_at: new Date(), provider_message_id },
  });
  return 'sent';
}
