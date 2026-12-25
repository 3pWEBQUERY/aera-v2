import { storedLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import type { creators, guardian_consents } from '@aera/db';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

const VALID_DAYS = 14;

type Texts = Record<PageLocale, (name: string) => EmailText>;

const consentTexts: Texts = mailTexts(
  (name: string) => ({
    subject: 'Bitte um deine Zustimmung',
    intro: [
      '',
      name,
      ' möchte bei Ovateo eine eigene Seite betreiben und ist noch nicht 18. Dafür braucht es die Zustimmung der gesetzlichen Vertretung. Hier siehst du, worum es geht, und kannst zustimmen oder ablehnen.',
    ],
    button: 'Anfrage ansehen',
    note: `Der Link gilt ${VALID_DAYS} Tage. Du kennst diese Person nicht? Dann kannst du diese E-Mail ignorieren.`,
  }),
  (tr) => (name: string) => ({
    subject: tr('Your consent is needed'),
    intro: [
      '',
      name,
      tr(
        ' wants to run their own page on Ovateo and is not yet 18. This requires the consent of a legal guardian. Here you can see what it is about and agree or decline.',
      ),
    ],
    button: tr('View request'),
    note: tr(
      'The link is valid for {0} days. Don’t know this person? You can ignore this email.',
      VALID_DAYS,
    ),
  }),
);

const payoutTexts: Texts = mailTexts(
  (name) => ({
    subject: 'Auszahlung einrichten',
    intro: [
      'Du hast der Seite von ',
      name,
      ' zugestimmt. Bis zum 18. Geburtstag geht das Geld daraus an dich. Dafür fragt unser Partner Stripe nach deinen Angaben und deinem Bankkonto.',
    ],
    button: 'Auszahlung einrichten',
    note: `Der Link gilt ${VALID_DAYS} Tage. Halte Ausweis und Bankverbindung bereit. Gib den Link nicht weiter.`,
  }),
  (tr) => (name) => ({
    subject: tr('Set up payouts'),
    intro: [
      tr('You agreed to the page of '),
      name,
      tr(
        '. Until their 18th birthday, the money from it goes to you. For this, our partner Stripe asks for your details and your bank account.',
      ),
    ],
    button: tr('Set up payouts'),
    note: tr(
      'The link is valid for {0} days. Have your ID and bank details ready. Don’t share this link.',
      VALID_DAYS,
    ),
  }),
);

type Consent = guardian_consents & { creators: creators };

/** Schickt der gesetzlichen Vertretung einen Link. Frühere Links zum selben Zweck verlieren ihre Gültigkeit. */
async function sendLink(deps: EmailDeps, consent: Consent, purpose: string, path: string, texts: Texts) {
  const { db, webOrigin } = deps;
  if (await isSuppressed(db, consent.guardian_email)) return 'suppressed';

  const token = createToken();
  await db.$transaction([
    db.login_tokens.deleteMany({ where: { guardian_consent_id: consent.id, purpose } }),
    db.login_tokens.create({
      data: {
        email: consent.guardian_email,
        token_hash: hashToken(token),
        purpose,
        guardian_consent_id: consent.id,
        expires_at: new Date(Date.now() + VALID_DAYS * 24 * 3600 * 1000),
      },
    }),
  ]);

  const url = new URL(path, webOrigin);
  url.hash = token;
  const locale = storedLocale(consent.creators.locale);
  await deliver(
    deps,
    { to: consent.guardian_email, ...renderEmail(locale, url.href, texts[locale](consent.creators.name)) },
    { kind: 'guardian_consent', creator_id: consent.creator_id },
  );
  return 'sent';
}

const load = (db: EmailDeps['db'], data: unknown) =>
  db.guardian_consents.findUnique({
    where: { id: rowJob.parse(data).id },
    include: { creators: { include: { payout_accounts: true } } },
  });

/** Anfrage um Zustimmung (ON-9). */
export async function sendGuardianEmail(deps: EmailDeps, data: unknown) {
  const consent = await load(deps.db, data);
  if (consent?.status !== 'requested') return 'obsolete';
  return sendLink(deps, consent, 'guardian_consent', '/einwilligung', consentTexts);
}

/** Weg zum Auszahlungskonto, das unter 18 auf die gesetzliche Vertretung lautet (ON-10). */
export async function sendGuardianPayoutEmail(deps: EmailDeps, data: unknown) {
  const consent = await load(deps.db, data);
  const account = consent?.creators.payout_accounts;
  if (consent?.status !== 'granted' || account?.holder !== 'guardian' || account.payouts_enabled) {
    return 'obsolete';
  }
  return sendLink(deps, consent, 'guardian_payout', '/einwilligung/auszahlung', payoutTexts);
}
