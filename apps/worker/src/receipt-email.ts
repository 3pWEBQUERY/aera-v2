import { entryPath } from '@aera/core/forum';
import { giftPath } from '@aera/core/gifts';
import { purchasePath } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import {
  deliver,
  GUEST_LINK_HOURS,
  isSuppressed,
  memberLink,
  renderEmail,
  type EmailDeps,
  type EmailText,
} from './email';

type Kind =
  | 'parcel'
  | 'content'
  | 'request'
  | 'booking'
  | 'group_session'
  | 'question'
  | 'gift'
  | 'tip'
  | 'message'
  | 'joined'
  | 'renewed';
interface Purchase {
  /** Beitrag, Produkt oder Stufe. */
  item: string;
  creator: string;
  total: string;
  receipt: string;
  guest: boolean;
  /** Link für die beschenkte Person. */
  gift: string | null;
}

const texts: Record<'de' | 'en', (kind: Kind, p: Purchase) => EmailText> = {
  de: (kind, p) => ({
    subject: {
      parcel: `Bestellung bei ${p.creator} bestätigt`,
      content: `Freigeschaltet: ${p.item}`,
      gift: 'Dein Geschenk ist bereit',
      tip: `Danke für dein Trinkgeld an ${p.creator}`,
      message: `Deine Nachricht an ${p.creator} ist angekommen`,
      request: `Deine Anfrage ist bei ${p.creator}`,
      question: `Deine Frage an ${p.creator} ist da`,
      booking: `Zahlung für deinen Call mit ${p.creator}`,
      group_session: `Zahlung für deinen Platz bei ${p.creator}`,
      joined: `Willkommen bei ${p.creator}`,
      renewed: `Deine Mitgliedschaft bei ${p.creator} läuft weiter`,
    }[kind],
    intro: [
      'Deine Zahlung von ',
      p.total,
      `${['joined', 'renewed', 'request', 'booking', 'group_session', 'gift'].includes(kind) ? ` für ${p.item}` : ''} ist eingegangen. Belegnummer ${p.receipt}.`,
    ],
    button:
      kind === 'parcel'
        ? 'Zur Bestellung'
        : kind === 'content'
          ? 'Jetzt ansehen'
          : kind === 'gift'
            ? 'Geschenk ansehen'
            : kind === 'message'
              ? 'Zum Gespräch'
              : kind === 'request'
                ? 'Anfrage ansehen'
                : kind === 'booking'
                  ? 'Call ansehen'
                  : kind === 'group_session'
                    ? 'Session ansehen'
                    : kind === 'question'
                      ? 'Frage ansehen'
                      : `Zur Seite von ${p.creator}`,
    note: p.gift
      ? `Schick diesen Link weiter: ${p.gift}. Wer ihn öffnet, löst das Geschenk mit einem Konto ein. Es verlängert sich nicht. Den Link findest du auch unter «Käufe».`
      : p.guest
        ? `Der Link meldet dich gleich an. Er funktioniert einmal und gilt ${GUEST_LINK_HOURS} Stunden. Danach meldest du dich mit dieser E-Mail-Adresse an, ein Passwort brauchst du nicht.`
        : kind === 'message'
          ? 'Kommt innert der Frist keine Antwort, erhältst du dein Geld automatisch zurück.'
          : kind === 'request'
            ? 'Lehnt der Creator ab oder liefert er nicht rechtzeitig, erhältst du dein Geld automatisch zurück.'
            : kind === 'booking'
              ? 'Die Zeit und alles Weitere steht in der E-Mail zu deinem Call.'
              : kind === 'group_session'
                ? 'Die Zeit und alles Weitere steht in der E-Mail zu deiner Session.'
                : kind === 'question'
                  ? 'Kommt innert der Frist keine Antwort, erhältst du dein Geld automatisch zurück.'
                  : 'Deinen Kauf findest du in deinem Konto, wenn du mit dieser E-Mail-Adresse angemeldet bist.',
  }),
  en: (kind, p) => ({
    subject: {
      parcel: `Order confirmed by ${p.creator}`,
      content: `Unlocked: ${p.item}`,
      gift: 'Your gift is ready',
      tip: `Thanks for tipping ${p.creator}`,
      message: `Your message to ${p.creator} was delivered`,
      request: `Your request is with ${p.creator}`,
      question: `Your question reached ${p.creator}`,
      booking: `Payment for your call with ${p.creator}`,
      group_session: `Payment for your spot with ${p.creator}`,
      joined: `Welcome to ${p.creator}`,
      renewed: `Your ${p.creator} membership continues`,
    }[kind],
    intro: [
      'We received your payment of ',
      p.total,
      `${['joined', 'renewed', 'request', 'booking', 'group_session', 'gift'].includes(kind) ? ` for ${p.item}` : ''}. Receipt number ${p.receipt}.`,
    ],
    button:
      kind === 'parcel'
        ? 'View order'
        : kind === 'content'
          ? 'View it now'
          : kind === 'gift'
            ? 'View gift'
            : kind === 'message'
              ? 'Open the conversation'
              : kind === 'request'
                ? 'View request'
                : kind === 'booking'
                  ? 'View call'
                  : kind === 'group_session'
                    ? 'View session'
                    : kind === 'question'
                      ? 'View question'
                      : `Go to ${p.creator}`,
    note: p.gift
      ? `Share this link: ${p.gift}. Whoever opens it can redeem the gift with an account. It doesn’t renew. You’ll also find the link under “Purchases”.`
      : p.guest
        ? `The link signs you in. It works once and expires in ${GUEST_LINK_HOURS} hours. After that, sign in with this email address; you don’t need a password.`
        : kind === 'message'
          ? 'If there’s no reply before the deadline, you’ll get your money back automatically.'
          : kind === 'request'
            ? 'If the creator declines or doesn’t deliver in time, you’ll get your money back automatically.'
            : kind === 'booking'
              ? 'You’ll find the time and everything else in the email about your call.'
              : kind === 'group_session'
                ? 'You’ll find the time and everything else in the email about your session.'
                : kind === 'question'
                  ? 'If there’s no answer before the deadline, you’ll get your money back automatically.'
                  : 'You’ll find your purchase when you’re signed in with this email address.',
  }),
};

export const money = (minor: bigint, currency: string) =>
  `${currency}\u00a0${new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2 }).format(Number(minor) / 100)}`;

/** Bestätigt eine Zahlung und führt zum Gekauften. Gäste kommen über den Link zu ihrem Konto (AN-8). */
export async function sendReceiptEmail(deps: EmailDeps, data: unknown) {
  const { db } = deps;
  const { id } = rowJob.parse(data);
  const payment = await db.payments.findUniqueOrThrow({
    where: { id },
    include: {
      creators: true,
      users: true,
      orders: {
        include: {
          shipments: { select: { order_id: true } },
          order_items: {
            include: { posts: true, products: true, courses: true, bundles: true, gifts: true },
          },
          forum_paid_questions: { include: { forum_threads: { include: { forums: true } } } },
        },
      },
      subscriptions: true,
    },
  });
  const { users: user, creators: creator, orders: order, subscriptions: membership } = payment;
  if (!user.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';

  const item = order?.order_items[0];
  const earlier = membership
    ? await db.payments.count({
        where: { subscription_id: membership.id, paid_at: { lt: payment.paid_at! } },
      })
    : 0;
  const kind = order?.shipments
    ? 'parcel'
    : membership
      ? earlier
        ? 'renewed'
        : 'joined'
      : item?.kind === 'tip'
        ? 'tip'
        : item?.kind === 'gift'
          ? 'gift'
          : item?.kind === 'paid_message'
            ? 'message'
            : item?.kind === 'request' ||
                item?.kind === 'booking' ||
                item?.kind === 'group_session' ||
                item?.kind === 'question'
              ? item.kind
              : 'content';
  const question = order?.forum_paid_questions;
  const inTalk = item?.kind === 'paid_message' || item?.kind === 'message_unlock';
  const path =
    kind === 'parcel'
      ? '/bestellungen#' + order!.id
      : kind === 'request'
        ? '/anfragen'
        : kind === 'booking' || kind === 'group_session'
          ? '/calls'
          : inTalk
            ? `/nachricht/${creator.handle}`
            : question?.forum_threads
              ? `/c/${creator.handle}${entryPath(question.forum_threads, question.comment_id)}`
              : `/c/${creator.handle}${purchasePath(item)}`;
  const gift = item?.gifts ? new URL(giftPath(item.gifts.code), deps.webOrigin).href : null;
  // Der Link zum Geschenk meldet niemanden an, denn er wird weitergegeben.
  const { url, guest } = gift ? { url: gift, guest: false } : await memberLink(deps, user, path);
  const locale = user.locale === 'en' ? 'en' : 'de';
  const text = texts[locale](kind, {
    item:
      payment.item_name ??
      (item?.kind === 'message_unlock'
        ? `${locale === 'de' ? 'Anhang von' : 'Attachment from'} ${creator.name}`
        : ''),
    creator: creator.name,
    total: money(payment.gross_minor, payment.currency),
    receipt: payment.receipt_number!,
    guest,
    gift,
  });
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url, text) },
    { kind: 'receipt', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
