import { purchasePath } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

const LINK_HOURS = 24;
type Kind = 'content' | 'tip' | 'message' | 'joined' | 'renewed';
interface Purchase {
  /** Beitrag, Produkt oder Stufe. */
  item: string;
  creator: string;
  total: string;
  receipt: string;
  guest: boolean;
}

const texts: Record<'de' | 'en', (kind: Kind, p: Purchase) => EmailText> = {
  de: (kind, p) => ({
    subject: {
      content: `Freigeschaltet: ${p.item}`,
      tip: `Danke für dein Trinkgeld an ${p.creator}`,
      message: `Deine Nachricht an ${p.creator} ist angekommen`,
      joined: `Willkommen bei ${p.creator}`,
      renewed: `Deine Mitgliedschaft bei ${p.creator} läuft weiter`,
    }[kind],
    intro: [
      'Deine Zahlung von ',
      p.total,
      `${kind === 'joined' || kind === 'renewed' ? ` für ${p.item}` : ''} ist eingegangen. Belegnummer ${p.receipt}.`,
    ],
    button:
      kind === 'content'
        ? 'Jetzt ansehen'
        : kind === 'message'
          ? 'Zum Gespräch'
          : `Zur Seite von ${p.creator}`,
    note: p.guest
      ? `Der Link meldet dich gleich an. Er funktioniert einmal und gilt ${LINK_HOURS} Stunden. Danach meldest du dich mit dieser E-Mail-Adresse an, ein Passwort brauchst du nicht.`
      : kind === 'message'
        ? 'Kommt innert der Frist keine Antwort, erhältst du dein Geld automatisch zurück.'
        : 'Deinen Kauf findest du in deinem Konto, wenn du mit dieser E-Mail-Adresse angemeldet bist.',
  }),
  en: (kind, p) => ({
    subject: {
      content: `Unlocked: ${p.item}`,
      tip: `Thanks for tipping ${p.creator}`,
      message: `Your message to ${p.creator} was delivered`,
      joined: `Welcome to ${p.creator}`,
      renewed: `Your ${p.creator} membership continues`,
    }[kind],
    intro: [
      'We received your payment of ',
      p.total,
      `${kind === 'joined' || kind === 'renewed' ? ` for ${p.item}` : ''}. Receipt number ${p.receipt}.`,
    ],
    button:
      kind === 'content'
        ? 'View it now'
        : kind === 'message'
          ? 'Open the conversation'
          : `Go to ${p.creator}`,
    note: p.guest
      ? `The link signs you in. It works once and expires in ${LINK_HOURS} hours. After that, sign in with this email address; you don’t need a password.`
      : kind === 'message'
        ? 'If there’s no reply before the deadline, you’ll get your money back automatically.'
        : 'You’ll find your purchase when you’re signed in with this email address.',
  }),
};

export const money = (minor: bigint, currency: string) =>
  `${currency}\u00a0${new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2 }).format(Number(minor) / 100)}`;

/** Bestätigt eine Zahlung und führt zum Gekauften. Gäste kommen über den Link zu ihrem Konto (AN-8). */
export async function sendReceiptEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const payment = await db.payments.findUniqueOrThrow({
    where: { id },
    include: {
      creators: true,
      users: true,
      orders: { include: { order_items: { include: { posts: true, products: true } } } },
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
  const kind = membership
    ? earlier
      ? 'renewed'
      : 'joined'
    : item?.kind === 'tip'
      ? 'tip'
      : item?.kind === 'paid_message'
        ? 'message'
        : 'content';
  const inTalk = item?.kind === 'paid_message' || item?.kind === 'message_unlock';
  const path = inTalk ? `/nachricht/${creator.handle}` : `/c/${creator.handle}${purchasePath(item)}`;
  const guest = user.email_verified_at === null;
  // Wer schon angemeldet ist, kommt von der Anmeldeseite gleich weiter.
  const url = new URL(guest ? '/anmelden/link' : '/anmelden', webOrigin);
  url.searchParams.set('weiter', path);
  if (guest) {
    const token = createToken();
    await db.login_tokens.create({
      data: {
        email: user.email,
        token_hash: hashToken(token),
        purpose: 'guest_access',
        redirect_path: path,
        expires_at: new Date(Date.now() + LINK_HOURS * 3600_000),
      },
    });
    url.hash = token;
  }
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
  });
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url.href, text) },
    { kind: 'receipt', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
