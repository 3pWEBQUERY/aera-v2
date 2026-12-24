'use client';
import type { MemberFilter } from '@aera/core/members';
import Link from 'next/link';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { Member, MemberImage, Money, StudioPayment } from '@/lib/types';
import { useArea } from '../area/area';
import { initials } from '../creator-page';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Shell } from './shell';

/** Ohne zweiten Faktor bleiben Angaben zu Fans und Geld verborgen. */
export function Locked({ view }: { view: 'people' | 'income' | 'exports' }) {
  const t = useMessages();
  const [title, hint, action] = { people: t.members, income: t.payments, exports: t.exports }[view].locked;
  return (
    <Shell
      view={view === 'exports' ? 'settings' : view}
      title={view === 'exports' ? t.studio.exports : undefined}
    >
      <div className="blank">
        <span>
          <strong>{title}</strong>
          <small>{hint}</small>
        </span>
        <Link className="btn primary" href="/konto/sicherheit">
          {action}
        </Link>
      </div>
    </Shell>
  );
}

/** Weg zu den Exporten. */
export function ExportLink() {
  const { studio } = useMessages();
  return (
    <Link className="icon-btn" href="/studio/exporte" aria-label={studio.exports} title={studio.exports}>
      <Icon name="download" />
    </Link>
  );
}

/** Schreibt einen Zeitpunkt als Tag in der Zeitzone des Kontos. */
export function useDay() {
  const { user } = useArea().data;
  const locale = useLocale();
  return (at: string) => postDate(at, user.time_zone, locale);
}

/** «CHF 7 + EUR 3»; ohne Betrag null in der üblichen Währung. */
export function useSum() {
  const { creator } = useArea().data;
  return (list: Money[]) =>
    (list.length ? list : [{ amount_minor: 0, currency: creator.default_currency }])
      .map((sum) => formatPrice(sum.amount_minor, sum.currency))
      .join(' + ');
}

export const Face = ({ name, image }: { name: string | null; image?: MemberImage | null }) => (
  <span className="face" aria-hidden="true">
    {image ? <img src={imagePath(image)} alt="" /> : name ? initials(name) : <Icon name="person" size={18} />}
  </span>
);

export function MemberTag({ status, at_risk }: Pick<Member, 'status'> & Partial<Pick<Member, 'at_risk'>>) {
  const { status: t, fading } = useMessages().members;
  if (status === 'follower') return null;
  if (at_risk) return <span className="tag warn">{fading}</span>;
  const tone = { active: '', past_due: 'warn', paused: 'calm', canceled: 'calm' }[status];
  return <span className={`tag ${tone}`}>{t[status]}</span>;
}

export function PaymentRow({ payment, onOpen }: { payment: StudioPayment; onOpen?: () => void }) {
  const t = useMessages().payments;
  const day = useDay();
  const { creator_net_minor: net, currency, status } = payment;
  const kind = t.kind[payment.kind];
  const facts = [
    // In der Akte eines Mitglieds steht der Name schon oben.
    onOpen && payment.fan_name,
    payment.label && kind,
    payment.paid_at && day(payment.paid_at),
  ];
  const body = (
    <>
      <span>
        <strong>{payment.label || kind}</strong>
        <small>{facts.filter(Boolean).join(' · ')}</small>
      </span>
      <span className="worth">
        <strong>{formatPrice(payment.gross_minor, currency)}</strong>
        <small>
          {payment.refund_pending_minor
            ? t.refunding
            : payment.refund_failed_minor
              ? t.refundFailed
              : status === 'succeeded'
                ? net !== null && t.net(formatPrice(net, currency))
                : t.status[status]}
        </small>
      </span>
    </>
  );
  if (!onOpen) return <li className="between">{body}</li>;
  return (
    <li className="opens">
      <button type="button" className="between" aria-haspopup="dialog" onClick={onOpen}>
        {body}
      </button>
    </li>
  );
}

const MONTHS = [3, 6, 12, 24];

/** Auswahl nach Stufe, Dauer und Kaufverhalten (ST-4, D-5). */
export function FilterPicks({
  filter,
  pick,
}: {
  filter: MemberFilter;
  pick: (change: MemberFilter) => void;
}) {
  const t = useMessages().members;
  const { data } = useArea();
  // Der eigene Wert bleibt wählbar, auch wenn er nur aus der Adresse kommt.
  const months = [...new Set([...MONTHS, ...(filter.min_months ? [filter.min_months] : [])])];
  return (
    <>
      <select
        aria-label={t.tier}
        value={filter.tier_id ?? ''}
        onChange={({ target }) => pick({ tier_id: target.value || undefined })}
      >
        <option value="">{t.allTiers}</option>
        {data.tiers.map((tier) => (
          <option key={tier.id} value={tier.id}>
            {tier.name}
          </option>
        ))}
      </select>
      <select
        aria-label={t.months}
        value={filter.min_months ?? ''}
        onChange={({ target }) => pick({ min_months: Number(target.value) || undefined })}
      >
        <option value="">{t.anyMonths}</option>
        {months
          .sort((a, b) => a - b)
          .map((n) => (
            <option key={n} value={n}>
              {t.fromMonth(n)}
            </option>
          ))}
      </select>
      <select
        aria-label={t.activity}
        value={filter.at_risk ? 'fading' : ''}
        onChange={({ target }) => pick({ at_risk: target.value ? true : undefined })}
      >
        <option value="">{t.anyActivity}</option>
        <option value="fading">{t.fading}</option>
      </select>
      <select
        aria-label={t.purchase}
        value={filter.product_id ?? filter.purchase ?? ''}
        onChange={({ target: { value } }) => {
          const purchase = value === 'any' || value === 'none' ? value : undefined;
          pick({ purchase, product_id: purchase ? undefined : value || undefined });
        }}
      >
        <option value="">{t.anyPurchase}</option>
        <option value="any">{t.purchased.any}</option>
        <option value="none">{t.purchased.none}</option>
        {data.products
          .filter((product) => product.status !== 'draft' || product.id === filter.product_id)
          .map((product) => (
            <option key={product.id} value={product.id}>
              {t.boughtProduct(product.name)}
            </option>
          ))}
      </select>
    </>
  );
}
