import { creatorUrl } from '@aera/core/page';
import { readTarget, type ButtonTarget } from '@aera/core/buy-button';
import { NextResponse, type NextRequest } from 'next/server';
import { priceIn } from '@/components/page-parts';
import { BUY_PARAM, writeItem, type BuyItem } from '@/lib/buy-link';
import { webOrigin } from '@/lib/config';
import { serverApi } from '@/lib/server';
import type { PublicPage } from '@/lib/types';

/** Was gerade gilt: Knöpfe auf anderen Websites bleiben stehen, auch wenn sich ein Preis ändert. */
function currentItem(page: PublicPage, target: ButtonTarget): BuyItem | null {
  const currency = page.creator.default_currency;
  if (target.kind === 'tip') return page.tips_enabled ? { kind: 'tip', currency } : null;
  if (target.kind === 'tier') {
    const tier = page.tiers.find(({ id }) => id === target.id);
    const price = priceIn(tier?.prices.filter((p) => p.billing_interval === 'month') ?? [], currency);
    return price?.id ? { kind: 'tier', id: target.id, price_id: price.id, currency: price.currency } : null;
  }
  const product = page.products.find(({ id }) => id === target.id);
  const price = priceIn(product?.prices ?? [], currency);
  return price && !product?.sold_out && !product?.owned
    ? { kind: 'product', id: target.id, currency: price.currency }
    : null;
}

/**
 * Ziel eines Kauf-Buttons (S-9). Öffnet die Kasse auf der Seite des Creators. Gibt es das Angebot nicht mehr, zeigt
 * die Seite, was es sonst gibt.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string; target: string }> },
) {
  const { handle, target } = await params;
  const page = await serverApi<PublicPage>(`/creators/${encodeURIComponent(handle)}`);
  const wanted = readTarget(target);
  const item = page && wanted && currentItem(page, wanted);
  const url = new URL(page ? creatorUrl(webOrigin(), page.creator.handle) : '/nicht-gefunden', webOrigin());
  if (page) url.search = request.nextUrl.search;
  url.searchParams.delete(BUY_PARAM);
  if (item) url.searchParams.set(BUY_PARAM, writeItem(item));
  return NextResponse.redirect(url, { status: 302, headers: { 'cache-control': 'no-store' } });
}
