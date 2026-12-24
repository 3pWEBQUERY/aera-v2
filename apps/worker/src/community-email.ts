import { entryPath, ROUND_ANSWER_DAYS } from '@aera/core/forum';
import { creatorUrl } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import { textBlocks } from '@aera/core/rich-text';
import { createToken, hashToken } from '@aera/core/tokens';
import type { Db } from '@aera/db';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody, unsubscribeHeaders } from './post-email';

type Kind = 'question' | 'reply' | 'mention' | 'approved' | 'removed';
const texts: Record<'de' | 'en', Record<Kind, (name: string, title: string) => EmailText>> = {
  de: {
    question: (name, title) => ({
      subject: `${name} hat dir eine bezahlte Frage gestellt`,
      intro: ['Neue bezahlte Frage in der Fragerunde «', title, '».'],
      button: 'Frage beantworten',
      note: `Du hast dafür bis ${ROUND_ANSWER_DAYS} Tage nach dem Ende der Runde Zeit. Ohne Antwort geht der Betrag an den Fan zurück.`,
    }),
    reply: (name, title) => ({
      subject: `${name} hat in «${title}» geantwortet`,
      intro: ['Neue Antwort im Thema «', title, '».'],
      button: 'Antwort ansehen',
      note: 'Du bekommst diese E-Mail, weil du diesem Thema folgst oder darin geschrieben hast. Bis du es öffnest, melden wir weitere Antworten nicht einzeln.',
    }),
    mention: (name, title) => ({
      subject: `${name} hat dich erwähnt`,
      intro: ['Du wurdest im Thema «', title, '» erwähnt.'],
      button: 'Erwähnung ansehen',
      note: 'Du bekommst diese E-Mail, weil dich jemand im Forum erwähnt hat.',
    }),
    approved: (name, title) => ({
      subject: `Dein Eintrag bei ${name} ist freigegeben`,
      intro: ['Dein Eintrag im Thema «', title, '» ist jetzt für alle sichtbar.'],
      button: 'Eintrag ansehen',
      note: `Du bekommst diese E-Mail, weil du im Forum von ${name} geschrieben hast.`,
    }),
    removed: (name, title) => ({
      subject: `Dein Eintrag bei ${name} wurde entfernt`,
      intro: ['Die Moderation hat deinen Eintrag im Thema «', title, '» entfernt.'],
      button: 'Eintrag ansehen',
      note: `Du bekommst diese E-Mail, weil du im Forum von ${name} geschrieben hast.`,
    }),
  },
  en: {
    question: (name, title) => ({
      subject: `${name} asked you a paid question`,
      intro: ['A new paid question in the Q&A “', title, '”.'],
      button: 'Answer the question',
      note: `You have until ${ROUND_ANSWER_DAYS} days after the Q&A ends. Without an answer, the fan gets their money back.`,
    }),
    reply: (name, title) => ({
      subject: `${name} replied in “${title}”`,
      intro: ['A new reply in the topic “', title, '”.'],
      button: 'View reply',
      note: 'You’re getting this email because you follow this topic or wrote in it. We won’t email you about further replies until you open it.',
    }),
    mention: (name, title) => ({
      subject: `${name} mentioned you`,
      intro: ['You were mentioned in the topic “', title, '”.'],
      button: 'View mention',
      note: 'You’re getting this email because someone mentioned you in the forum.',
    }),
    approved: (name, title) => ({
      subject: `Your entry at ${name} was approved`,
      intro: ['Your entry in the topic “', title, '” is now visible to everyone.'],
      button: 'View entry',
      note: `You’re getting this email because you wrote in ${name}’s forum.`,
    }),
    removed: (name, title) => ({
      subject: `Your entry at ${name} was removed`,
      intro: ['The moderators removed your entry in the topic “', title, '”.'],
      button: 'View entry',
      note: `You’re getting this email because you wrote in ${name}’s forum.`,
    }),
  },
};
const LEAVE = { de: 'E-Mails aus dem Forum abbestellen', en: 'Turn off forum emails' };
const REASON = { de: 'Begründung', en: 'Reason' };

/**
 * Lädt eine Mitteilung aus einem Forum samt Wortlaut. Ergibt null, was inzwischen gelesen oder gelöscht ist. Von
 * mehreren Antworten im selben Thema zählt nur die erste, bis jemand es öffnet.
 */
export async function loadCommunityNotice(db: Db, id: string) {
  const notice = await db.community_notices.findFirst({
    where: { id, read_at: null, creators: { status: 'published' } },
    include: {
      creators: true,
      users_community_notices_user_idTousers: true,
      users_community_notices_actor_user_idTousers: true,
      forum_threads: { include: { forums: true } },
      forum_comments: true,
    },
  });
  const thread = notice?.forum_threads;
  if (!thread) return null;
  const { creators: creator, users_community_notices_user_idTousers: person, user_id, comment_id } = notice;
  const kind = notice.kind as Kind;
  const entry = notice.forum_comments ?? thread;
  const expected = kind === 'removed' ? 'removed' : 'visible';
  if (person.status !== 'active' || entry.deleted_at || entry.status !== expected) return null;
  const [[access], earlier] = await Promise.all([
    db.$queryRaw<{ ok: boolean }[]>`
      select can_access(${user_id}::uuid, 'forum_thread', ${thread.id}::uuid) as ok`,
    kind === 'reply'
      ? db.community_notices.count({
          where: { user_id, thread_id: thread.id, kind, read_at: null, id: { lt: id } },
        })
      : 0,
  ]);
  if (!access?.ok || earlier) return null;

  const locale = person.locale === 'en' ? 'en' : 'de';
  const actor = notice.users_community_notices_actor_user_idTousers;
  const name =
    !actor || actor.id === creator.owner_user_id ? creator.name : (actor.display_name ?? creator.name);
  const blocks =
    kind === 'removed'
      ? [
          {
            kind: 'paragraph' as const,
            content: { text: `${REASON[locale]}: ${entry.status_reason ?? ''}` },
          },
        ]
      : textBlocks(entry.blocks as { kind: string; content: unknown }[]);
  return {
    creator,
    person,
    thread,
    locale,
    blocks,
    text: texts[locale][kind](name, thread.title),
    path: entryPath(thread, comment_id),
  } as const;
}

/** Meldet eine Mitteilung aus einem Forum per E-Mail (FO-12, FO-14), sofern sie niemand abbestellt hat. */
export async function sendCommunityEmail(deps: EmailDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const { db, webOrigin } = deps;
  const found = await loadCommunityNotice(db, id);
  const to = found?.person.email;
  if (!to) return 'obsolete';
  const { creator, person, locale, blocks, text, path } = found;
  const user_id = person.id;
  const [wanted, suppressed] = await Promise.all([
    wantsEmail(db, { user_id, creator_id: creator.id, kind: 'community' }),
    isSuppressed(db, to),
  ]);
  if (!wanted || suppressed) return 'obsolete';

  const token = createToken();
  await deliver(
    deps,
    {
      to,
      from_name: `${creator.name} (Ovateo)`,
      headers: unsubscribeHeaders(webOrigin, token),
      ...renderEmail(
        locale,
        creatorUrl(webOrigin, creator.handle) + path,
        {
          ...text,
          ...(blocks.length && { body: emailBody(blocks) }),
          leave: { label: LEAVE[locale], url: `${webOrigin}/abmelden#${token}` },
        },
        webOrigin,
      ),
    },
    {
      kind: 'community',
      user_id,
      creator_id: creator.id,
      unsubscribe_token_hash: hashToken(token),
    },
  );
  return 'sent';
}
