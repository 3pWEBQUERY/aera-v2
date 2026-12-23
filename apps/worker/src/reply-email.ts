import { creatorUrl } from '@aera/core/page';
import { replyEmailJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

const texts: Record<'de' | 'en', (name: string, title: string) => EmailText> = {
  de: (name, title) => ({
    subject: `${name} hat dir geantwortet`,
    intro: ['Antwort auf deinen Kommentar zu «', title, '».'],
    button: 'Antwort ansehen',
    note: 'Du bekommst diese E-Mail, weil du hier kommentiert hast.',
  }),
  en: (name, title) => ({
    subject: `${name} replied to you`,
    intro: ['A reply to your comment on “', title, '”.'],
    button: 'View reply',
    note: 'You’re getting this email because you commented here.',
  }),
};
const LEAVE = { de: 'Antworten abbestellen', en: 'Turn off reply emails' };

/**
 * Meldet eine Antwort auf einen Kommentar (F-6). Zwischen Antwort und Versand liegt etwas Zeit; was bis dahin
 * gelöscht, verborgen oder abbestellt ist, geht nicht mehr hinaus.
 */
export async function sendReplyEmail(deps: EmailDeps, data: unknown) {
  const { id, user_id } = replyEmailJob.parse(data);
  const { db, webOrigin } = deps;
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
  const person = await db.users.findFirst({ where: { id: user_id, status: 'active', email: { not: null } } });
  if (!reply || !person?.email) return 'obsolete';
  const { posts: post } = reply;
  const { creators: creator } = post;
  const [[access], prefs, suppressed] = await Promise.all([
    db.$queryRaw<{ ok: boolean }[]>`select can_access(${user_id}::uuid, 'post', ${post.id}::uuid) as ok`,
    db.notification_prefs.findMany({
      where: { user_id, kind: 'comment_reply', OR: [{ creator_id: creator.id }, { creator_id: null }] },
    }),
    isSuppressed(db, person.email),
  ]);
  // Die Einstellung für den Creator geht der Vorgabe für alle vor.
  const pref = prefs.find((p) => p.creator_id) ?? prefs[0];
  if (!access?.ok || suppressed || pref?.email_enabled === false) return 'obsolete';

  const token = createToken();
  const locale = person.locale === 'en' ? 'en' : 'de';
  const name =
    reply.user_id === creator.owner_user_id ? creator.name : (reply.users.display_name ?? creator.name);
  await deliver(
    deps,
    {
      to: person.email,
      from_name: `${creator.name} (aera)`,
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
