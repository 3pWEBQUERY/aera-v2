import { storedLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import type { Db } from '@aera/db';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

type Kind =
  | 'post'
  | 'comment'
  | 'forum_thread'
  | 'forum_comment'
  | 'product'
  | 'message'
  | 'media'
  | 'creator'
  | 'user';
type What = Kind | 'payouts';

/** Betreff und erster Satz: vor dem Namen, danach bei einer Sperre, danach bei der Freigabe. */
const lines: Record<
  PageLocale,
  Record<What, [stopped: string, freed: string, before: string, off: string, on: string]>
> = mailTexts(
  {
    post: [
      'Dein Beitrag ist gesperrt',
      'Dein Beitrag ist wieder frei',
      'Dein Beitrag ',
      ' ist gesperrt. Ausser dir sieht ihn niemand mehr.',
      ' ist nicht mehr gesperrt.',
    ],
    comment: [
      'Dein Kommentar ist gesperrt',
      'Dein Kommentar ist wieder frei',
      'Dein Kommentar zu ',
      ' ist gesperrt und nicht mehr sichtbar.',
      ' ist nicht mehr gesperrt.',
    ],
    forum_thread: [
      'Dein Thema ist gesperrt',
      'Dein Thema ist wieder frei',
      'Dein Thema ',
      ' ist gesperrt und nicht mehr sichtbar.',
      ' ist nicht mehr gesperrt.',
    ],
    forum_comment: [
      'Deine Antwort ist gesperrt',
      'Deine Antwort ist wieder frei',
      'Deine Antwort zu ',
      ' ist gesperrt und nicht mehr sichtbar.',
      ' ist nicht mehr gesperrt.',
    ],
    product: [
      'Dein Produkt ist gesperrt',
      'Dein Produkt ist wieder frei',
      'Dein Produkt ',
      ' ist gesperrt und nicht mehr erhältlich.',
      ' ist nicht mehr gesperrt.',
    ],
    message: [
      'Deine Nachricht ist gesperrt',
      'Deine Nachricht ist wieder frei',
      'Deine Nachricht an ',
      ' ist gesperrt und nicht mehr sichtbar.',
      ' ist nicht mehr gesperrt.',
    ],
    media: [
      'Eine Datei ist gesperrt',
      'Eine Datei ist wieder frei',
      'Deine Datei ',
      ' ist gesperrt und nicht mehr sichtbar.',
      ' ist nicht mehr gesperrt.',
    ],
    creator: [
      'Deine Seite ist gesperrt',
      'Deine Seite ist wieder frei',
      'Deine Seite ',
      ' ist gesperrt und nicht mehr öffentlich.',
      ' ist nicht mehr gesperrt.',
    ],
    user: [
      'Dein Konto ist gesperrt',
      'Dein Konto ist wieder frei',
      'Dein Konto ',
      ' ist gesperrt. Du kannst dich nicht mehr anmelden.',
      ' ist nicht mehr gesperrt. Du kannst dich wieder anmelden.',
    ],
    payouts: [
      'Deine Auszahlungen sind angehalten',
      'Deine Auszahlungen laufen wieder',
      'Auszahlungen für ',
      ' sind angehalten, bis das geklärt ist.',
      ' laufen wieder.',
    ],
  },
  (tr) => ({
    post: [
      tr('Your post has been blocked'),
      tr('Your post is available again'),
      tr('Your post '),
      tr(' has been blocked. Only you can still see it.'),
      tr(' is no longer blocked.'),
    ],
    comment: [
      tr('Your comment has been blocked'),
      tr('Your comment is available again'),
      tr('Your comment on '),
      tr(' has been blocked and is no longer visible.'),
      tr(' is no longer blocked.'),
    ],
    forum_thread: [
      tr('Your topic has been blocked'),
      tr('Your topic is available again'),
      tr('Your topic '),
      tr(' has been blocked and is no longer visible.'),
      tr(' is no longer blocked.'),
    ],
    forum_comment: [
      tr('Your reply has been blocked'),
      tr('Your reply is available again'),
      tr('Your reply in '),
      tr(' has been blocked and is no longer visible.'),
      tr(' is no longer blocked.'),
    ],
    product: [
      tr('Your product has been blocked'),
      tr('Your product is available again'),
      tr('Your product '),
      tr(' has been blocked and is no longer available.'),
      tr(' is no longer blocked.'),
    ],
    message: [
      tr('Your message has been blocked'),
      tr('Your message is available again'),
      tr('Your message to '),
      tr(' has been blocked and is no longer visible.'),
      tr(' is no longer blocked.'),
    ],
    media: [
      tr('A file has been blocked'),
      tr('A file is available again'),
      tr('Your file '),
      tr(' has been blocked and is no longer visible.'),
      tr(' is no longer blocked.'),
    ],
    creator: [
      tr('Your page has been suspended'),
      tr('Your page is available again'),
      tr('Your page '),
      tr(' has been suspended and is no longer public.'),
      tr(' is no longer suspended.'),
    ],
    user: [
      tr('Your account has been suspended'),
      tr('Your account is active again'),
      tr('Your account '),
      tr(' has been suspended. You can no longer sign in.'),
      tr(' is no longer suspended. You can sign in again.'),
    ],
    payouts: [
      tr('Your payouts are on hold'),
      tr('Your payouts have resumed'),
      tr('Payouts for '),
      tr(' are on hold until this is resolved.'),
      tr(' have resumed.'),
    ],
  }),
);
const words = mailTexts(
  {
    reason: 'Begründung',
    posts: 'Beiträge ansehen',
    account: 'Zum Konto',
    home: 'Zu Ovateo',
    noteOff: 'Das gilt ab sofort.',
    contact: (address: string) => `Du siehst das anders? Schreib uns an ${address}.`,
    noteOn: 'Du musst nichts weiter tun.',
  },
  (tr) => ({
    reason: tr('Reason'),
    posts: tr('View posts'),
    account: tr('Go to account'),
    home: tr('Go to Ovateo'),
    noteOff: tr('This applies immediately.'),
    contact: (address: string) => tr('Do you disagree? Write to us at {0}.', address),
    noteOn: tr('There is nothing else you need to do.'),
  }),
);

/** Wen es trifft und wie der Inhalt heisst. Auch Gelöschtes, denn die Massnahme galt ihm. */
async function findSubject(db: Db, type: string, id: string) {
  const owner = { select: { owner_user_id: true } } as const;
  switch (type) {
    case 'post': {
      const post = await db.posts.findUnique({ where: { id }, include: { creators: owner } });
      return post && { user_id: post.creators.owner_user_id, title: post.title };
    }
    case 'comment': {
      const comment = await db.comments.findUnique({ where: { id }, include: { posts: true } });
      return comment && { user_id: comment.user_id, title: comment.posts.title };
    }
    case 'forum_thread': {
      const thread = await db.forum_threads.findUnique({ where: { id } });
      return thread && { user_id: thread.user_id, title: thread.title };
    }
    case 'forum_comment': {
      const comment = await db.forum_comments.findUnique({ where: { id } });
      const thread =
        comment && (await db.forum_threads.findUniqueOrThrow({ where: { id: comment.thread_id } }));
      return thread && { user_id: comment.user_id, title: thread.title };
    }
    case 'product': {
      const product = await db.products.findUnique({ where: { id }, include: { creators: owner } });
      return product && { user_id: product.creators.owner_user_id, title: product.name };
    }
    case 'message': {
      const message = await db.messages.findUnique({
        where: { id },
        include: { conversations: { include: { creators: true, users: true } } },
      });
      if (!message) return null;
      const { creators: creator, users: fan } = message.conversations;
      // Der Empfänger, und zwar unter dem Namen, den die andere Seite kennt.
      return {
        user_id: message.sender_user_id,
        title: message.from_creator ? (fan.display_name ?? 'Fan') : creator.name,
      };
    }
    case 'media': {
      const media = await db.media_assets.findUnique({ where: { id } });
      return media && { user_id: media.uploaded_by, title: media.file_name };
    }
    case 'creator': {
      const creator = await db.creators.findUnique({ where: { id } });
      return creator && { user_id: creator.owner_user_id, title: creator.name };
    }
    default:
      return { user_id: id, title: null };
  }
}

/** Teilt der betroffenen Person eine Massnahme oder deren Aufhebung mit, samt Begründung (A-4). */
export async function sendModerationEmail(deps: EmailDeps & { supportEmail?: string }, data: unknown) {
  const { db, webOrigin, supportEmail } = deps;
  const { id } = rowJob.parse(data);
  const row = await db.moderation_actions.findUnique({
    where: { id },
    include: { moderation_actions: true },
  });
  if (!row || row.notified_at) return 'obsolete';
  const subject = await findSubject(db, row.target_type, row.target_id);
  const user = subject && (await db.users.findUnique({ where: { id: subject.user_id } }));
  if (!subject || !user?.email || user.status === 'deleted') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';

  const locale = storedLocale(user.locale);
  const w = words[locale];
  const lifted = row.moderation_actions;
  const kind = row.target_type as Kind;
  const what = (lifted ?? row).action === 'hold_payouts' ? 'payouts' : kind;
  const [stopped, freed, before, off, on] = lines[locale][what];
  const locked = kind === 'user' && !lifted;
  const [button, path] = locked
    ? [w.home, '/']
    : what === 'post'
      ? [w.posts, '/studio/beitraege']
      : [w.account, '/konto'];
  const text: EmailText = {
    subject: lifted ? freed : stopped,
    intro: [before, subject.title === null ? user.email : `«${subject.title}»`, lifted ? on : off],
    body: emailBody([{ kind: 'paragraph', content: { text: `${w.reason}: ${row.reason}` } }]),
    button,
    note: lifted ? w.noteOn : supportEmail ? w.contact(supportEmail) : w.noteOff,
  };
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, new URL(path, webOrigin).href, text) },
    { kind: 'moderation', user_id: user.id, creator_id: row.creator_id ?? undefined },
  );
  await db.moderation_actions.update({ where: { id }, data: { notified_at: new Date() } });
  return 'sent';
}
