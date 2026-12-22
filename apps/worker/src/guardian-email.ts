import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

const VALID_DAYS = 14;

const texts: Record<'de' | 'en', (name: string) => EmailText> = {
  de: (name: string) => ({
    subject: 'Bitte um deine Zustimmung',
    intro: [
      '',
      name,
      ' möchte bei aera eine eigene Seite betreiben und ist noch nicht 18. Dafür braucht es die Zustimmung der gesetzlichen Vertretung. Hier siehst du, worum es geht, und kannst zustimmen oder ablehnen.',
    ],
    button: 'Anfrage ansehen',
    note: `Der Link gilt ${VALID_DAYS} Tage. Du kennst diese Person nicht? Dann kannst du diese E-Mail ignorieren.`,
  }),
  en: (name: string) => ({
    subject: 'Your consent is needed',
    intro: [
      '',
      name,
      ' wants to run their own page on aera and is not yet 18. This requires the consent of a legal guardian. Here you can see what it is about and agree or decline.',
    ],
    button: 'View request',
    note: `The link is valid for ${VALID_DAYS} days. Don’t know this person? You can ignore this email.`,
  }),
};

/** Schickt der gesetzlichen Vertretung den Link zur Anfrage. Frühere Links dazu verlieren ihre Gültigkeit. */
export async function sendGuardianEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const consent = await db.guardian_consents.findUnique({ where: { id }, include: { creators: true } });
  if (consent?.status !== 'requested') return 'obsolete';
  if (await isSuppressed(db, consent.guardian_email)) return 'suppressed';

  const token = createToken();
  await db.$transaction([
    db.login_tokens.deleteMany({ where: { guardian_consent_id: id } }),
    db.login_tokens.create({
      data: {
        email: consent.guardian_email,
        token_hash: hashToken(token),
        purpose: 'guardian_consent',
        guardian_consent_id: id,
        expires_at: new Date(Date.now() + VALID_DAYS * 24 * 3600 * 1000),
      },
    }),
  ]);

  const url = new URL('/einwilligung', webOrigin);
  url.hash = token;
  const locale = consent.creators.locale === 'en' ? 'en' : 'de';
  await deliver(
    deps,
    { to: consent.guardian_email, ...renderEmail(locale, url.href, texts[locale](consent.creators.name)) },
    { kind: 'guardian_consent', creator_id: consent.creator_id },
  );
  return 'sent';
}
