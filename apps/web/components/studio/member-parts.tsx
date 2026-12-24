'use client';
import Link from 'next/link';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { Member, Money, StudioPayment } from '@/lib/types';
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

export const Face = ({ name }: { name: string | null }) => (
  <span className="face" aria-hidden="true">
    {name ? initials(name) : <Icon name="person" size={18} />}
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
