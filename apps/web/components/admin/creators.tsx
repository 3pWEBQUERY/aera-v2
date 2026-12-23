'use client';
import Form from 'next/form';
import Link from 'next/link';
import { formatPrice } from '@/lib/money';
import type { AdminCreator, Money, User } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { AdminShell, Pager } from './shell';

const PATH = '/admin/creator';
const TABS = {
  pending: PATH,
  approved: `${PATH}?stand=freigegeben`,
  rejected: `${PATH}?stand=abgelehnt`,
  all: `${PATH}?stand=alle`,
};
export type CreatorTab = keyof typeof TABS;

export const moneyList = (amounts: Money[]) =>
  amounts.map(({ amount_minor, currency }) => formatPrice(amount_minor, currency)).join(', ');

/** Creator mit Prüfstand; zu prüfen ist zuerst, wer am längsten wartet (A-1). */
export function Creators({
  user,
  items,
  next_cursor,
  tab,
  query,
  paged,
}: {
  user: User;
  items: AdminCreator[];
  next_cursor: string | null;
  tab: CreatorTab;
  query: string;
  paged: boolean;
}) {
  const t = useMessages().admin;
  return (
    <AdminShell user={user} view="creators">
      <section className="panel" aria-label={t.creators}>
        <div className="topline">
          <nav className="segments" aria-label={t.filter}>
            {(Object.keys(TABS) as CreatorTab[]).map((key) => (
              <Link key={key} href={TABS[key]} aria-current={key === tab ? 'page' : undefined}>
                {t.creatorTabs[key]}
              </Link>
            ))}
          </nav>
          <Form action={PATH} role="search" className="search" key={query}>
            <input
              type="search"
              name="suche"
              aria-label={t.creatorSearch}
              placeholder={t.creatorSearch}
              maxLength={100}
              defaultValue={query}
            />
            <button className="icon-btn" aria-label={t.searchAction}>
              <Icon name="search" size={18} />
            </button>
          </Form>
        </div>
        {items.length ? (
          <ul>
            {items.map((item) => (
              <li key={item.id} className="post-row">
                <Link className="post-open" href={`${PATH}/${item.id}`}>
                  <span className="post-info">
                    <strong>{item.name}</strong>
                    <small>
                      {item.handle}, {t.identity[item.identity_status]}
                      {item.is_minor && `, ${t.minor}`}
                    </small>
                    {item.waiting.length > 0 && <small>{t.waiting(moneyList(item.waiting))}</small>}
                  </span>
                </Link>
                <CreatorTag creator={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="nothing">{tab === 'pending' ? t.noCreators.pending : t.noCreators.other}</p>
        )}
      </section>
      <Pager
        path={query ? `${PATH}?suche=${encodeURIComponent(query)}` : TABS[tab]}
        next={next_cursor}
        paged={paged}
      />
    </AdminShell>
  );
}

/** Eine Sperre wiegt mehr als der Stand der Sichtung. */
export function CreatorTag({ creator: { status, review_status } }: { creator: AdminCreator }) {
  const t = useMessages().admin;
  if (status === 'suspended') return <span className="tag warn">{t.pageStatus.suspended}</span>;
  const tone = { pending: 'plan', approved: 'calm', rejected: 'warn' }[review_status];
  return <span className={`tag ${tone}`}>{t.review[review_status]}</span>;
}
