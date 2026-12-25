import { storedLocale, type PageLocale } from '@aera/core/translation';
import { creatorUrl } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import { textBlocks, textLines, type Run, type TextBlock } from '@aera/core/rich-text';
import { createToken, hashToken } from '@aera/core/tokens';
import { Prisma, type Db } from '@aera/db';
import { currentPlan } from '@aera/db/plans';
import { mailTexts } from './mail-texts';
import { escapeHtml, renderEmail, type EmailDeps, type EmailText } from './email';

/** So viele Aufträge gehen auf einmal in die Warteschlange. */
const BATCH = 500;

/**
 * Wer einen Beitrag bekommt (I-8): folgt, hat E-Mails zugestimmt, darf den Beitrag lesen und hat die Art nicht
 * abbestellt. Die Einstellung für den Creator geht der Vorgabe für alle vor.
 */
const recipients = (postId: string) => Prisma.sql`
  from posts p
  join creators c on c.id = p.creator_id
  join follows f on f.creator_id = p.creator_id and f.email_opt_in_at is not null and f.unfollowed_at is null
  join users u on u.id = f.user_id and u.status = 'active' and u.email is not null
  where p.id = ${postId}::uuid and p.status = 'published' and p.deleted_at is null and c.status = 'published'
    and u.id <> c.owner_user_id
    and can_access(u.id, 'post', p.id)
    and not exists (select 1 from email_suppressions s where s.email = u.email)
    and coalesce((
      select n.email_enabled from notification_prefs n
      where n.user_id = u.id and n.kind = 'new_post' and (n.creator_id = c.id or n.creator_id is null)
      order by n.creator_id nulls last limit 1
    ), true)`;

/**
 * Plant den Versand erschienener Beiträge. Als verschickt gilt ein Beitrag erst, wenn alle Aufträge stehen; bricht der
 * Worker vorher ab, holt der nächste Lauf den Rest nach. Jede Person bekommt einen Beitrag höchstens einmal.
 */
export async function queuePostEmails(db: Db, add: (messageIds: string[]) => Promise<unknown>) {
  const posts = await db.posts.findMany({
    where: {
      status: 'published',
      send_as_email: true,
      email_sent_at: null,
      deleted_at: null,
      creators: { status: 'published' },
    },
    select: { id: true },
    orderBy: { published_at: 'asc' },
  });
  for (const { id } of posts) {
    await db.$executeRaw`
      insert into email_messages (creator_id, user_id, to_email, kind, post_id)
      select c.id, u.id, u.email, 'new_post', p.id ${recipients(id)}
      on conflict do nothing`;
    const messages = await db.email_messages.findMany({
      where: { post_id: id, kind: 'new_post', status: 'queued' },
      select: { id: true },
    });
    for (let i = 0; i < messages.length; i += BATCH)
      await add(messages.slice(i, i + BATCH).map((message) => message.id));
    await db.posts.update({ where: { id }, data: { email_sent_at: new Date() } });
  }
  return posts.length;
}

const texts: Record<PageLocale, (name: string) => Omit<EmailText, 'subject' | 'body'>> = mailTexts(
  (name) => ({
    intro: ['', name, ' hat einen neuen Beitrag veröffentlicht.'],
    button: 'Beitrag ansehen',
    note: `Du bekommst diese E-Mail, weil du ${name} folgst und Beiträge per E-Mail erhalten möchtest.`,
  }),
  (tr) => (name) => ({
    intro: ['', name, tr(' published a new post.')],
    button: tr('View post'),
    note: tr('You’re getting this email because you follow {0} and asked for posts by email.', name),
  }),
);
export const LEAVE = mailTexts('E-Mails abbestellen', (tr) => tr('Unsubscribe'));

/** Knopf zum Abmelden im Mailprogramm (RFC 8058). */
export const unsubscribeHeaders = (webOrigin: string, token: string) => ({
  'List-Unsubscribe': `<${webOrigin}/v1/email-unsubscribe/one-click?token=${token}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
});

/** Was im Forum verdeckt ist, steht auch in der E-Mail nicht offen da. */
const SPOILER = '▒▒▒▒▒';
function runHtml({ text, bold, italic, strike, code, spoiler, href }: Run) {
  if (spoiler) return SPOILER;
  let html = escapeHtml(text);
  if (code) html = `<code>${html}</code>`;
  if (bold) html = `<strong>${html}</strong>`;
  if (italic) html = `<em>${html}</em>`;
  if (strike) html = `<s>${html}</s>`;
  return href
    ? `<a class="strong" href="${escapeHtml(href)}" style="color:#0a0a0a;text-decoration:underline">${html}</a>`
    : html;
}
/** Im reinen Text steht die Adresse eines Links dahinter, ausser sie ist schon der Text. */
const runText = ({ text, spoiler, href }: Run) =>
  spoiler ? SPOILER : href && !(text.includes('.') && href.includes(text)) ? `${text} (${href})` : text;

/** Der Beitrag als Text und als HTML. Die Farben im dunklen Modus kommen aus den Klassen der Vorlage. */
export function emailBody(blocks: TextBlock[]) {
  const style = 'margin:0 0 20px;font-size:17px;line-height:27px;color:#0a0a0a;text-align:left';
  const html = blocks.map(({ kind, content }) => {
    const lines = textLines(content).map((runs) => runs.map(runHtml).join(''));
    if (kind === 'heading') {
      const size = content.level === 3 ? 19 : 23;
      return `<h${content.level} class="strong" style="margin:32px 0 12px;font-size:${size}px;line-height:1.3;font-weight:600;color:#0a0a0a;text-align:left">${lines.join('<br>')}</h${content.level}>`;
    }
    if (kind === 'list') {
      const tag = content.ordered ? 'ol' : 'ul';
      const items = lines.map((line) => `<li style="margin:0 0 6px">${line}</li>`).join('');
      return `<${tag} class="strong" style="${style};padding-left:24px">${items}</${tag}>`;
    }
    if (kind === 'code')
      return `<pre class="strong" style="${style};font-size:14px;line-height:21px;white-space:pre-wrap">${lines.join('\n')}</pre>`;
    if (kind === 'quote')
      return `<blockquote class="strong" style="${style};padding-left:16px;border-left:3px solid #8f8f8f">${lines.join('<br>')}</blockquote>`;
    return `<p class="strong" style="${style}">${lines.join('<br>')}</p>`;
  });
  const text = blocks.map(({ kind, content }) =>
    textLines(content)
      .map((runs, i) => {
        const line = runs.map(runText).join('');
        if (kind === 'list') return `${content.ordered ? `${i + 1}.` : '–'} ${line}`;
        return kind === 'quote' ? `> ${line}` : line;
      })
      .join('\n'),
  );
  return { html: html.join('\n'), text: text.join('\n\n') };
}

/** Verschickt einen Beitrag an eine Person. Wer inzwischen abbestellt oder den Zugang verloren hat, bekommt nichts. */
export async function sendPostEmail({ db, sendMail, webOrigin }: EmailDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const message = await db.email_messages.findUnique({
    where: { id },
    include: {
      users: true,
      posts: { include: { creators: true, post_blocks: { orderBy: { position: 'asc' } } } },
    },
  });
  if (message?.status !== 'queued' || !message.posts) return 'obsolete';
  const [person] = await db.$queryRaw<{ email: string }[]>`
    select u.email::text as email ${recipients(message.posts.id)} and u.id = ${message.user_id}::uuid`;
  if (!person) {
    await db.email_messages.delete({ where: { id } });
    return 'obsolete';
  }

  const token = createToken();
  await db.email_messages.update({
    where: { id },
    data: { to_email: person.email, unsubscribe_token_hash: hashToken(token) },
  });
  const { title, slug, creators, post_blocks } = message.posts;
  const locale = storedLocale(message.users?.locale);
  const plan = await currentPlan(db, creators.id);
  const own = plan && (await db.plans.findUniqueOrThrow({ where: { code: plan.plan_code } })).own_email_brand;
  const page = creatorUrl(webOrigin, creators.handle);
  const provider_message_id = await sendMail({
    to: person.email,
    // Der Zusatz zeigt, woher die Nachricht kommt, falls sich jemand nach einer fremden Marke nennt. In Premium und
    // Business fällt er weg; dort hat die Person bezahlt und ist uns bekannt.
    from_name: own ? creators.name : `${creators.name} (Ovateo)`,
    headers: unsubscribeHeaders(webOrigin, token),
    ...renderEmail(
      locale,
      `${page}/beitrag/${slug}`,
      {
        subject: title,
        ...texts[locale](creators.name),
        body: emailBody(textBlocks(post_blocks)),
        ...(own && { brand: { name: creators.name, url: page } }),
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
