import { z } from 'zod';

/** Rabattcodes (E-10). Regeln, die API und Web gemeinsam nutzen. */

export const PROMO_CODE_MIN = 3;
export const PROMO_CODE_MAX = 30;
export const PROMO_PERCENT_MIN = 5;
/** Regulärer Rabatt. 100 % sind ausschliesslich für begrenzte Geschenkcodes zulässig. */
export const PROMO_PERCENT_MAX = 90;
/** So viele Codes kann eine Seite gleichzeitig führen. */
export const PROMO_CODES_MAX = 100;
export const SALE_NAME_MAX = 60;
/** In der Adresse einer Seite füllt «?rabatt=SOMMER» den Code in der Kasse aus. */
export const PROMO_PARAM = 'rabatt';

export const PROMO_KINDS = ['tier', 'post', 'product', 'course', 'bundle', 'pass'] as const;
export const PROMO_TARGETS = ['all', ...PROMO_KINDS] as const;
export type PromoTarget = (typeof PROMO_TARGETS)[number];

/** Gross und ohne Leerzeichen, damit «sommer 24» und «SOMMER24» derselbe Code sind. */
export const cleanPromoCode = (text: string) => text.replace(/\s+/g, '').toUpperCase();
export const promoCode = z
  .string()
  .max(60)
  .transform(cleanPromoCode)
  .pipe(
    z
      .string()
      .min(PROMO_CODE_MIN)
      .max(PROMO_CODE_MAX)
      .regex(/^[A-Z0-9][A-Z0-9-]*$/, 'nur Buchstaben, Ziffern und Bindestriche'),
  );

/** Ohne Zeichen, die man verwechselt (0 und O, 1 und I), und ohne Vokale, damit keine Wörter entstehen. */
const CODE_LETTERS = '23456789BCDFGHJKLMNPQRSTVWXYZ';
export const randomPromoCode = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join(
    '',
  );

/** Der kleinste Preis bleibt stehen, darunter nimmt Stripe keine Zahlung an. */
export const reduced = (amount: number, percent: number, least: number) =>
  Math.max(Math.min(amount, least), amount - Math.round((amount * percent) / 100));
