import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { entryPath } from '@aera/core/forum';
import { giftPath } from '@aera/core/gifts';
import { purchasePath } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import { receiptItemName } from '@aera/db/purchases';
import { mailTexts } from './mail-texts';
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

const attachmentFrom = {
  de: 'Anhang von',
  en: 'Attachment from',
  es: 'Archivo adjunto de',
  fr: 'Pièce jointe de',
  it: 'Allegato di',
  nl: 'Bijlage van',
  pt: 'Anexo de',
};
const texts: Record<PageLocale, (kind: Kind, p: Purchase) => EmailText> = mailTexts(
  (kind, p) => ({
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
  (tr) => (kind, p) => ({
    subject: {
      parcel: tr('Order confirmed by {0}', p.creator),
      content: tr('Unlocked: {0}', p.item),
      gift: tr('Your gift is ready'),
      tip: tr('Thanks for tipping {0}', p.creator),
      message: tr('Your message to {0} was delivered', p.creator),
      request: tr('Your request is with {0}', p.creator),
      question: tr('Your question reached {0}', p.creator),
      booking: tr('Payment for your call with {0}', p.creator),
      group_session: tr('Payment for your spot with {0}', p.creator),
      joined: tr('Welcome to {0}', p.creator),
      renewed: tr('Your {0} membership continues', p.creator),
    }[kind],
    intro: [
      tr('We received your payment of '),
      p.total,
      tr(
        '{0}. Receipt number {1}.',
        ['joined', 'renewed', 'request', 'booking', 'group_session', 'gift'].includes(kind)
          ? tr(' for {0}', p.item)
          : '',
        p.receipt,
      ),
    ],
    button:
      kind === 'parcel'
        ? tr('View order')
        : kind === 'content'
          ? tr('View it now')
          : kind === 'gift'
            ? tr('View gift')
            : kind === 'message'
              ? tr('Open the conversation')
              : kind === 'request'
                ? tr('View request')
                : kind === 'booking'
                  ? tr('View call')
                  : kind === 'group_session'
                    ? tr('View session')
                    : kind === 'question'
                      ? tr('View question')
                      : tr('Go to {0}', p.creator),
    note: p.gift
      ? tr(
          'Share this link: {0}. Whoever opens it can redeem the gift with an account. It doesn’t renew. You’ll also find the link under “Purchases”.',
          p.gift,
        )
      : p.guest
        ? tr(
            'The link signs you in. It works once and expires in {0} hours. After that, sign in with this email address; you don’t need a password.',
            GUEST_LINK_HOURS,
          )
        : kind === 'message'
          ? tr('If there’s no reply before the deadline, you’ll get your money back automatically.')
          : kind === 'request'
            ? tr(
                'If the creator declines or doesn’t deliver in time, you’ll get your money back automatically.',
              )
            : kind === 'booking'
              ? tr('You’ll find the time and everything else in the email about your call.')
              : kind === 'group_session'
                ? tr('You’ll find the time and everything else in the email about your session.')
                : kind === 'question'
                  ? tr('If there’s no answer before the deadline, you’ll get your money back automatically.')
                  : tr('You’ll find your purchase when you’re signed in with this email address.'),
  }),
);

export const money = (minor: bigint, currency: string, locale: PageLocale) =>
  `${currency}\u00a0${new Intl.NumberFormat(formatLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(minor) / 100)}`;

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
            include: {
              posts: true,
              products: true,
              courses: true,
              bundles: true,
              gifts: true,
              passes: { select: { hours: true } },
            },
          },
          forum_paid_questions: { include: { forum_threads: { include: { forums: true } } } },
        },
      },
      subscriptions: true,
    },
  });
  const { users: user, creators: creator, orders: order, subscriptions: membership } = payment;
  // Eine Erstattung kann den Beleg in der Warteschlange überholen. Dann auch keinen Gastlink ausstellen.
  if (!['succeeded', 'partially_refunded'].includes(payment.status)) return 'obsolete';
  if (order && !['paid', 'partially_refunded'].includes(order.status)) return 'obsolete';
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
  const locale = storedLocale(user.locale);
  const text = texts[locale](kind, {
    item:
      receiptItemName(locale, payment.item_name, item) ??
      (item?.kind === 'message_unlock' ? `${attachmentFrom[locale]} ${creator.name}` : ''),
    creator: creator.name,
    total: money(payment.gross_minor, payment.currency, locale),
    receipt: payment.receipt_number!,
    guest,
    gift,
  });
  if (item?.kind === 'wish' && order) {
    const w = await db.wish_contributions.findUniqueOrThrow({ where: { order_id: order.id } });
    const de = locale === 'de';
    text.subject = de ? 'Danke für deinen Beitrag zur Wunschliste' : 'Thank you for supporting a wish';
    text.intro = [
      de ? 'Dein Beitrag für ' : 'Your contribution for ',
      w.title,
      de ? ' ist angekommen.' : ' was received.',
    ];
    text.note = [
      w.thanks,
      (de ? 'Wunschbetrag' : 'Wish amount') + ' ' + money(BigInt(w.amount_minor), payment.currency, locale),
      (de ? 'Servicegebühr' : 'Service fee') + ' ' + money(BigInt(w.fee_minor), payment.currency, locale),
      (de ? 'Gesamtbetrag' : 'Total') + ' ' + money(payment.gross_minor, payment.currency, locale),
      payment.receipt_number,
      de
        ? 'Der Creator kauft selbst ein. Ovateo versendet keine Ware.'
        : 'The creator buys the item. Ovateo does not ship a product.',
    ]
      .filter(Boolean)
      .join(' · ');
    text.button = de ? 'Zur Creator-Seite' : 'Creator page';
  }
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url, text) },
    { kind: 'receipt', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
