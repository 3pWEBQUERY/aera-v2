'use client';
import { toPlan } from '@aera/core/flags';
import Form from 'next/form';
import Link from 'next/link';
import { useState } from 'react';
import { coverStyle } from '@/lib/cover-crop';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { AdminCreator, ApiImage, Money, User } from '@/lib/types';
import { initials } from '../creator-page';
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
      <section className="creator-directory" aria-label={t.creators}>
        <div className="creator-tools">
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
          <ul className="review-cards">
            {items.map((item) => (
              <li key={item.id}>
                <ReviewCard creator={item} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="panel review-empty">
            <Icon name={query ? 'search' : 'community'} size={30} />
            <p>{tab === 'pending' ? t.noCreators.pending : t.noCreators.other}</p>
          </div>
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

function ReviewImage({
  image,
  cover,
  fallback,
}: {
  image: ApiImage | null;
  cover?: boolean;
  fallback?: string;
}) {
  const [failed, setFailed] = useState<string>();
  const src = image && imagePath(image);
  if (!src || src === failed) return fallback ?? null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      style={cover ? coverStyle(image.crop) : undefined}
      ref={(img) => {
        // Bei schnellem Ladefehler ist das Ereignis schon vor der Hydrierung vorbei.
        if (img?.complete && !img.naturalWidth) setFailed(src);
      }}
      onError={() => setFailed(src)}
    />
  );
}

export function CreatorFace({ creator }: { creator: AdminCreator }) {
  return (
    <span className="face review-face" aria-hidden="true">
      <ReviewImage image={creator.avatar} fallback={initials(creator.name)} />
    </span>
  );
}

function ReviewCard({ creator }: { creator: AdminCreator }) {
  const t = useMessages().admin;
  const { cover, status, identity_status: identity } = creator;
  return (
    <Link
      className="panel review-card"
      href={`${PATH}/${creator.id}`}
      data-tone={parseInt(creator.id.slice(-2), 16) % 5}
    >
      <div className="review-cover">
        <ReviewImage image={cover} cover />
        <CreatorTag creator={creator} />
      </div>
      <div className="review-profile">
        <CreatorFace creator={creator} />
        <span className="review-plan">{t.planPayment(t.plans[toPlan(creator.plan)])}</span>
      </div>
      <div className="review-name">
        <h2>{creator.name}</h2>
        <Icon name="right" size={18} />
      </div>
      <div className="review-handle">
        <span>@{creator.handle}</span>
        {status !== 'suspended' && (
          <span data-status={status}>
            <span className="vh">{t.page} </span>
            {t.pageStatus[status]}
          </span>
        )}
        {creator.is_minor && <span className="tag warn">{t.minor}</span>}
      </div>
      <div className="review-payment">
        <span data-identity={identity}>
          <Icon
            name={identity === 'active' ? 'shield' : identity === 'verifying' ? 'clock' : 'card'}
            size={17}
          />
          {t.identity[identity]}
        </span>
        {creator.payouts_held && (
          <span className="review-held">
            <Icon name="pause" size={17} />
            {t.held}
          </span>
        )}
        {creator.waiting.length > 0 && (
          <span>
            <Icon name="receipt" size={17} />
            {t.waiting(moneyList(creator.waiting))}
          </span>
        )}
      </div>
    </Link>
  );
}

/** Eine Sperre wiegt mehr als der Stand der Sichtung. */
export function CreatorTag({ creator: { status, review_status } }: { creator: AdminCreator }) {
  const t = useMessages().admin;
  if (status === 'suspended') return <span className="tag warn">{t.pageStatus.suspended}</span>;
  const tone = { pending: 'plan', approved: 'calm', rejected: 'warn' }[review_status];
  return <span className={`tag ${tone}`}>{t.review[review_status]}</span>;
}
