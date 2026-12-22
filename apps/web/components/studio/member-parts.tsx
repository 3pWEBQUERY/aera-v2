'use client';
import Link from 'next/link';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { Member, StudioPayment } from '@/lib/types';
import { useArea } from '../area/area';
import { initials } from '../creator-page';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Shell } from './shell';

/** Ohne zweiten Faktor bleiben Namen und Adressen der Fans verborgen. */
export function MembersLocked() {
  const [title, hint, action] = useMessages().members.locked;
  return (
    <Shell view="people">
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

/** Schreibt einen Zeitpunkt als Tag in der Zeitzone des Kontos. */
export function useDay() {
  const { user } = useArea().data;
  const locale = useLocale();
  return (at: string) => postDate(at, user.time_zone, locale);
}

export const Face = ({ name }: { name: string | null }) => (
  <span className="face" aria-hidden="true">
    {name ? initials(name) : <Icon name="person" size={18} />}
  </span>
);

export function MemberTag({ status }: { status: Member['status'] }) {
  const t = useMessages().members.status;
  if (status === 'follower') return null;
  const tone = { active: '', past_due: 'warn', paused: 'calm', canceled: 'calm' }[status];
  return <span className={`tag ${tone}`}>{t[status]}</span>;
}

export function PaymentRow({ payment }: { payment: StudioPayment }) {
  const t = useMessages().payments;
  const day = useDay();
  const { creator_net_minor: net, currency, status } = payment;
  return (
    <li className="between">
      <span>
        <strong>{payment.label || t.kind[payment.kind]}</strong>
        <small>
          {payment.label && `${t.kind[payment.kind]}`}
          {payment.paid_at && `${payment.label ? ' · ' : ''}${day(payment.paid_at)}`}
        </small>
      </span>
      <span className="sum">
        <strong>{formatPrice(payment.gross_minor, currency)}</strong>
        <small>
          {status === 'succeeded' ? net !== null && t.net(formatPrice(net, currency)) : t.status[status]}
        </small>
      </span>
    </li>
  );
}
