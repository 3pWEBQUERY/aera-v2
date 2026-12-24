import { FAN_PARAM } from '@aera/core/growth';
import { cleanPromoCode, PROMO_PARAM } from '@aera/core/promo';
import { LINK_PARAM, UTM_KEYS, type Utm } from '@aera/core/source';

/** Persönliche Einladung aus dem Patreon-Import (W-1). */
export const INVITE_PARAM = 'einladung';
export function inviteToken(search = location.search): { invite_token?: string } {
  const token = new URLSearchParams(search).get(INVITE_PARAM);
  return token ? { invite_token: token.slice(0, 200) } : {};
}

/** Persönlicher Link eines Fans (W-4). Er zählt nur beim Kauf, nicht beim Besuch. */
export function referralCode(search = location.search): { referral_code?: string } {
  const code = new URLSearchParams(search).get(FAN_PARAM);
  return code ? { referral_code: code.slice(0, 40) } : {};
}

/** Rabattcode aus der Adresse (E-10). */
export const promoFromAddress = (search = location.search) =>
  cleanPromoCode(new URLSearchParams(search).get(PROMO_PARAM) ?? '').slice(0, 60);

/** Angaben zur Herkunft, wie sie in der Adresse stehen. Auf dem Gerät wird dafür nichts gespeichert (AN-15). */
const KEYS = [LINK_PARAM, ...UTM_KEYS, INVITE_PARAM, FAN_PARAM, PROMO_PARAM];

/** Herkunft für Bestellung und Abo: Kurzlink und UTM-Angaben (W-3). */
export function purchaseSource(search = location.search): { tracking_code?: string; utm?: Utm } {
  const params = new URLSearchParams(search);
  const utm: Utm = {};
  for (const key of UTM_KEYS) {
    const value = params.get(key)?.slice(0, 200);
    if (value) utm[key] = value;
  }
  const code = params.get(LINK_PARAM);
  return {
    ...(code && { tracking_code: code.slice(0, 40) }),
    ...(Object.keys(utm).length > 0 && { utm }),
  };
}

/** Gibt die Herkunft an eine Adresse auf derselben Seite weiter, damit sie bis zum Kauf erhalten bleibt. */
export function carrySource(href: string, from = location.href) {
  const [target, here] = [new URL(href, from), new URL(from)];
  if (target.origin !== here.origin) return href;
  for (const key of KEYS) {
    const value = here.searchParams.get(key);
    if (value && !target.searchParams.has(key)) target.searchParams.set(key, value);
  }
  return target.href;
}
