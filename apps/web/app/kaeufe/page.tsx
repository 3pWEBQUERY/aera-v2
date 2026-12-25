import { formatLocale } from '@aera/core/translation';
import { giftPath } from '@aera/core/gifts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CreatorFace } from '@/components/creator-face';
import { FanEmpty } from '@/components/fan-hero';
import { FanShell } from '@/components/fan-shell';
import { Icon } from '@/components/icons';
import { formatPrice } from '@/lib/money';
import type { SearchParams } from '@/lib/paths';
import { getLocale, getMessages, requireUser, serverApi } from '@/lib/server';
import type { Page as ApiPage, Payment } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.purchases };
}

/** Alle Zahlungen mit Beleg (F-5): einzelne Käufe, Trinkgeld und Mitgliedschaften. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { cursor } = await searchParams;
  const user = await requireUser('/kaeufe');
  const [t, locale, list] = await Promise.all([
    getMessages(),
    getLocale(),
    serverApi<ApiPage<Payment>>(
      `/me/payments?${new URLSearchParams({ limit: '30', ...(typeof cursor === 'string' && { cursor }) })}`,
    ),
  ]);
  const items = list?.items ?? [];
  const date = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: 'medium',
    timeZone: user.time_zone,
  });
  return (
    <FanShell
      view="purchases"
      user={user}
      intro={t.fanIntro.purchases}
      actions={
        <Link className="btn small" href="/bestellungen">
          <Icon name="shop" size={18} />
          {t.studio.orders}
        </Link>
      }
    >
      {items.length === 0 && (
        <FanEmpty
          icon="receipt"
          title={t.purchases.empty}
          description={t.purchases.emptyText}
          discover={t.member.discover}
        />
      )}
      {items.length > 0 && (
        <ul className="panel payments">
          {items.map((payment) => {
            const day = payment.paid_at && date.format(new Date(payment.paid_at));
            return (
              <li key={payment.id}>
                <span className="purchase-summary">
                  {payment.creator && <CreatorFace creator={payment.creator} />}{' '}
                  <span>
                    <strong>{payment.label}</strong>
                    <small>
                      {[payment.creator?.name, day, t.purchases.methods[payment.method]]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                </span>
                {payment.status !== 'succeeded' && (
                  <span className={`tag ${payment.status === 'failed' ? 'warn' : 'calm'}`}>
                    {t.purchases.status[payment.status]}
                  </span>
                )}
                <span className="amount">
                  {formatPrice(payment.amount.amount_minor, payment.amount.currency)}
                </span>
                {payment.gift_code && (
                  <Link className="btn small" href={giftPath(payment.gift_code)}>
                    {t.gifts.open}
                  </Link>
                )}
                {payment.receipt_number ? (
                  <a
                    className="btn small"
                    href={`/v1/me/payments/${payment.id}/receipt`}
                    download
                    aria-label={t.purchases.receiptOf(payment.label, day ?? '')}
                  >
                    <Icon name="download" size={16} />
                    {t.purchases.receipt}
                  </a>
                ) : (
                  <span className="no-receipt" />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(cursor || list?.next_cursor) && (
        <div className="actions start">
          {cursor && (
            <Link className="btn small" href="/kaeufe">
              {t.library.newest}
            </Link>
          )}
          {list?.next_cursor && (
            <Link className="btn small" href={`/kaeufe?cursor=${encodeURIComponent(list.next_cursor)}`}>
              {t.library.older}
            </Link>
          )}
        </div>
      )}
    </FanShell>
  );
}
