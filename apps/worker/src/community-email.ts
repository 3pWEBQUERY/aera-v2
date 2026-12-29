import { storedLocale, type PageLocale } from '@aera/core/translation';
import { entryPath, ROUND_ANSWER_DAYS } from '@aera/core/forum';
import { creatorUrl } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import { textBlocks } from '@aera/core/rich-text';
import { createToken, hashToken } from '@aera/core/tokens';
import type { Db } from '@aera/db';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody, unsubscribeHeaders } from './post-email';

const forumAlerts = {
  de: {
    topic: 'Neues Thema',
    announcement: 'Ankündigung',
    button: 'Im Forum ansehen',
    note: 'Du hast Benachrichtigungen für dieses Forum aktiviert.',
  },
  en: {
    topic: 'New topic',
    announcement: 'Announcement',
    button: 'View in forum',
    note: 'You enabled notifications for this forum.',
  },
  fr: {
    topic: 'Nouveau sujet',
    announcement: 'Annonce',
    button: 'Voir sur le forum',
    note: 'Vous avez activé les notifications de ce forum.',
  },
  it: {
    topic: 'Nuovo argomento',
    announcement: 'Annuncio',
    button: 'Vedi nel forum',
    note: 'Hai attivato le notifiche di questo forum.',
  },
  es: {
    topic: 'Nuevo tema',
    announcement: 'Anuncio',
    button: 'Ver en el foro',
    note: 'Has activado las notificaciones de este foro.',
  },
  nl: {
    topic: 'Nieuw onderwerp',
    announcement: 'Aankondiging',
    button: 'Bekijken op het forum',
    note: 'Je hebt meldingen voor dit forum ingeschakeld.',
  },
  pt: {
    topic: 'Novo tópico',
    announcement: 'Anúncio',
    button: 'Ver no fórum',
    note: 'Ativou as notificações deste fórum.',
  },
};
type Kind = 'question' | 'reply' | 'mention' | 'approved' | 'removed';
const texts: Record<PageLocale, Record<Kind, (name: string, title: string) => EmailText>> = mailTexts(
  {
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
  (tr) => ({
    question: (name, title) => ({
      subject: tr('{0} asked you a paid question', name),
      intro: [tr('A new paid question in the Q&A “'), title, '”.'],
      button: tr('Answer the question'),
      note: tr(
        'You have until {0} days after the Q&A ends. Without an answer, the fan gets their money back.',
        ROUND_ANSWER_DAYS,
      ),
    }),
    reply: (name, title) => ({
      subject: tr('{0} replied in “{1}”', name, title),
      intro: [tr('A new reply in the topic “'), title, '”.'],
      button: tr('View reply'),
      note: tr(
        'You’re getting this email because you follow this topic or wrote in it. We won’t email you about further replies until you open it.',
      ),
    }),
    mention: (name, title) => ({
      subject: tr('{0} mentioned you', name),
      intro: [tr('You were mentioned in the topic “'), title, '”.'],
      button: tr('View mention'),
      note: tr('You’re getting this email because someone mentioned you in the forum.'),
    }),
    approved: (name, title) => ({
      subject: tr('Your entry at {0} was approved', name),
      intro: [tr('Your entry in the topic “'), title, tr('” is now visible to everyone.')],
      button: tr('View entry'),
      note: tr('You’re getting this email because you wrote in {0}’s forum.', name),
    }),
    removed: (name, title) => ({
      subject: tr('Your entry at {0} was removed', name),
      intro: [tr('The moderators removed your entry in the topic “'), title, '”.'],
      button: tr('View entry'),
      note: tr('You’re getting this email because you wrote in {0}’s forum.', name),
    }),
  }),
);
const LEAVE = mailTexts('E-Mails aus dem Forum abbestellen', (tr) => tr('Turn off forum emails'));
const REASON = mailTexts('Begründung', (tr) => tr('Reason'));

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
  const kind = notice.kind as Kind | 'topic' | 'announcement';
  const entry = notice.forum_comments ?? thread;
  const expected = kind === 'removed' ? 'removed' : 'visible';
  if (person.status !== 'active' || entry.deleted_at || entry.status !== expected) return null;
  // Der Beitrag bleibt nach der Erstattung sichtbar, die Antwort ist dann aber nicht mehr geschuldet.
  if (kind === 'question') {
    const open =
      comment_id &&
      (await db.forum_paid_questions.count({
        where: { comment_id, status: 'open', orders: { status: { in: ['paid', 'partially_refunded'] } } },
      }));
    if (!open) return null;
  }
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

  const locale = storedLocale(person.locale);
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
    text:
      kind === 'topic' || kind === 'announcement'
        ? ({
            subject: forumAlerts[locale][kind] + ' · ' + name,
            intro: [forumAlerts[locale][kind] + ' «', thread.title, '»'],
            button: forumAlerts[locale].button,
            note: forumAlerts[locale].note,
          } satisfies EmailText)
        : texts[locale][kind](name, thread.title),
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
