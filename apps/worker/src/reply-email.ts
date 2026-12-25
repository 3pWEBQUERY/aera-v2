import { storedLocale, type PageLocale } from '@aera/core/translation';
import { creatorUrl } from '@aera/core/page';
import { replyEmailJob, type ReplyEmailJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import type { Db } from '@aera/db';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

const texts: Record<PageLocale, (name: string, title: string) => EmailText> = mailTexts(
  (name, title) => ({
    subject: `${name} hat dir geantwortet`,
    intro: ['Antwort auf deinen Kommentar zu «', title, '».'],
    button: 'Antwort ansehen',
    note: 'Du bekommst diese E-Mail, weil du hier kommentiert hast.',
  }),
  (tr) => (name, title) => ({
    subject: tr('{0} replied to you', name),
    intro: [tr('A reply to your comment on “'), title, '”.'],
    button: tr('View reply'),
    note: tr('You’re getting this email because you commented here.'),
  }),
);
const LEAVE = mailTexts('Antworten abbestellen', (tr) => tr('Turn off reply emails'));

/** Antwort auf einen Kommentar, solange sie steht und die Person den Beitrag lesen darf. */
export async function loadReply(db: Db, { id, user_id }: ReplyEmailJob) {
  const reply = await db.comments.findFirst({
    where: {
      id,
      status: 'visible',
      deleted_at: null,
      user_id: { not: user_id },
      comments: { status: 'visible', deleted_at: null },
      posts: {
        status: 'published',
        deleted_at: null,
        comments_enabled: true,
        creators: { status: 'published' },
      },
    },
    include: { users: true, posts: { include: { creators: true } } },
  });
  const person = await db.users.findFirst({ where: { id: user_id, status: 'active' } });
  if (!reply || !person) return null;
  const { posts: post } = reply;
  const { creators: creator } = post;
  const [access] = await db.$queryRaw<{ ok: boolean }[]>`
    select can_access(${user_id}::uuid, 'post', ${post.id}::uuid) as ok`;
  if (!access?.ok) return null;
  const name =
    reply.by_team || reply.user_id === creator.owner_user_id
      ? creator.name
      : (reply.users.display_name ?? creator.name);
  return { reply, post, creator, person, name };
}

/**
 * Meldet eine Antwort auf einen Kommentar (F-6). Zwischen Antwort und Versand liegt etwas Zeit; was bis dahin
 * gelöscht, verborgen oder abbestellt ist, geht nicht mehr hinaus.
 */
export async function sendReplyEmail(deps: EmailDeps, data: unknown) {
  const job = replyEmailJob.parse(data);
  const { db, webOrigin } = deps;
  const { user_id } = job;
  const found = await loadReply(db, job);
  if (!found?.person.email) return 'obsolete';
  const { reply, post, creator, person, name } = found;
  const email = found.person.email;
  const [wanted, suppressed] = await Promise.all([
    wantsEmail(db, { user_id, creator_id: creator.id, kind: 'comment_reply' }),
    isSuppressed(db, email),
  ]);
  if (suppressed || !wanted) return 'obsolete';

  const token = createToken();
  const locale = storedLocale(person.locale);
  await deliver(
    deps,
    {
      to: email,
      from_name: `${creator.name} (Ovateo)`,
      headers: {
        'List-Unsubscribe': `<${webOrigin}/v1/email-unsubscribe/one-click?token=${token}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      ...renderEmail(
        locale,
        `${creatorUrl(webOrigin, creator.handle)}/beitrag/${post.slug}#kommentare`,
        {
          ...texts[locale](name, post.title),
          body: emailBody([{ kind: 'paragraph', content: { text: reply.body } }]),
          leave: { label: LEAVE[locale], url: `${webOrigin}/abmelden#${token}` },
        },
        webOrigin,
      ),
    },
    {
      kind: 'comment_reply',
      user_id,
      creator_id: creator.id,
      post_id: post.id,
      unsubscribe_token_hash: hashToken(token),
    },
  );
  return 'sent';
}
