import { creatorReturn } from '@/lib/paths';
import { PROMO_PARAM } from '@aera/core/promo';

/** Bei der Anmeldung innerhalb der Kasse ist auch ein bewusst eingegebener Rabattcode wieder nötig. */
export function checkoutLogin(handle: string, current: URL, promo: string) {
  const next = new URL(creatorReturn(handle, current), current);
  if (promo) next.searchParams.set(PROMO_PARAM, promo);
  return next.pathname + next.search + next.hash;
}

/** Die Adresse nach der Bankbestätigung darf weder Checkout-Token noch Stripe-Parameter enthalten. */
export function afterBank(handle: string, current: URL) {
  const url = new URL(current);
  if (
    url.pathname.includes('/vereinsheft/') ||
    (url.pathname.split('/').length === 3 && url.hostname.startsWith('fm.'))
  ) {
    for (const key of Array.from(url.searchParams.keys()))
      if (!['episode', 'stand', 'section', 'detail'].includes(key)) url.searchParams.delete(key);
    url.hash = '';
  } else {
    const clean = new URL(creatorReturn(handle, url), url);
    url.search = clean.search;
    url.hash = clean.hash;
  }
  return url;
}
