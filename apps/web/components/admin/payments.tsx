'use client';
import Form from 'next/form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatPrice } from '@/lib/money';
import { postDate, postTime } from '@/lib/post-time';
import type { PlanPayment, RiskPayment, User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { RefundDialog } from '../refund-dialog';
import { AdminShell, Pager } from './shell';

const PATH = '/admin/zahlungen';
const TABS = {
  disputes: PATH,
  refunds: `${PATH}?ansicht=erstattungen`,
  risk: `${PATH}?ansicht=verdacht`,
  all: `${PATH}?ansicht=alle`,
};
export type PaymentTab = keyof typeof TABS;

/** Rückbuchungen, Erstattungen und Zahlungen mit Betrugsverdacht (A-6). */
export function Payments({
  user,
  items,
  next_cursor,
  tab,
  receipt,
  paged,
}: {
  user: User;
  items: (RiskPayment | PlanPayment)[];
  next_cursor: string | null;
  tab: PaymentTab;
  receipt: string;
  paged: boolean;
}) {
  const { admin: t, payments } = useMessages();
  const router = useRouter();
  const [refunding, setRefunding] = useState<RiskPayment | null>(null);
  const [done, setDone] = useState(false);
  const payment = refunding?.payment;
  return (
    <AdminShell user={user} view="payments">
      <p role="status" className={done ? 'notice good' : 'vh'}>
        {done && payments.refundDone}
      </p>
      <section className="panel" aria-label={t.payments}>
        <div className="topline">
          <nav className="segments scroll" aria-label={t.filter}>
            {(Object.keys(TABS) as PaymentTab[]).map((key) => (
              <Link key={key} href={TABS[key]} aria-current={key === tab ? 'page' : undefined}>
                {t.paymentTabs[key]}
              </Link>
            ))}
          </nav>
          <Form action={PATH} role="search" className="search" key={receipt}>
            <input
              type="search"
              name="beleg"
              aria-label={t.receiptSearch}
              placeholder={t.receiptSearch}
              maxLength={60}
              defaultValue={receipt}
            />
            <button className="icon-btn" aria-label={t.searchAction}>
              <Icon name="search" size={18} />
            </button>
          </Form>
        </div>
        {items.length ? (
          <ul className="entries">
            {items.map((item) =>
              'plan' in item ? (
                <PlanItem key={item.id} item={item} user={user} />
              ) : (
                <PaymentItem
                  key={item.payment.id}
                  item={item}
                  user={user}
                  onRefund={() => setRefunding(item)}
                />
              ),
            )}
          </ul>
        ) : (
          <p className="nothing">{t.noRiskPayments[tab]}</p>
        )}
      </section>
      <Pager
        path={receipt ? `${PATH}?beleg=${encodeURIComponent(receipt)}` : TABS[tab]}
        next={next_cursor}
        paged={paged}
      />
      {payment && (
        <RefundDialog
          path={`/admin/payments/${payment.id}/refund`}
          text={t.refundText(refunding.creator_name)}
          currency={payment.currency}
          rest={refundable(payment)}
          onDone={() => {
            setRefunding(null);
            setDone(true);
            router.refresh();
          }}
          onBack={() => setRefunding(null)}
          onClose={() => setRefunding(null)}
        />
      )}
    </AdminShell>
  );
}

const refundable = (payment: RiskPayment['payment']) =>
  ['succeeded', 'partially_refunded'].includes(payment.status)
    ? payment.gross_minor - payment.refunded_minor - payment.refund_pending_minor
    : 0;

function PaymentItem({ item, user, onRefund }: { item: RiskPayment; user: User; onRefund: () => void }) {
  const { admin: t, payments } = useMessages();
  const locale = useLocale();
  const { payment, dispute, refunds } = item;
  const label = payment.label || payments.kind[payment.kind];
  const amount = formatPrice(payment.gross_minor, payment.currency);
  const reasons = payments.refundReasons as Record<string, string>;
  const urgent = dispute?.status === 'needs_response';
  return (
    <li>
      <div>
        <strong>
          {amount}, {label}
        </strong>
        <small>
          {t.toWhom(payment.fan_name || t.unnamed)}{' '}
          <Link href={`/admin/creator/${item.creator_id}`}>{item.creator_name}</Link>
          {payment.paid_at && `, ${postTime(payment.paid_at, user.time_zone, locale)}`}
          {item.receipt_number && `, ${t.receipt(item.receipt_number)}`}
        </small>
        {dispute && (
          <p>
            {t.disputeStatus[dispute.status]}:{' '}
            {formatPrice(dispute.amount.amount_minor, dispute.amount.currency)}
            {dispute.reason &&
              `, ${(t.disputeReason as Record<string, string>)[dispute.reason] ?? dispute.reason}`}
            {urgent &&
              dispute.evidence_due_at &&
              `. ${t.evidenceDue(postDate(dispute.evidence_due_at, user.time_zone, locale))}`}
          </p>
        )}
        {refunds.map((refund) => (
          <p key={refund.id}>
            {t.refundStatus[refund.status]}: {formatPrice(refund.amount.amount_minor, refund.amount.currency)}
            , {reasons[refund.reason] ?? t.refundAutomatic},{' '}
            {postDate(refund.created_at, user.time_zone, locale)}
          </p>
        ))}
      </div>
      {item.risk_level && item.risk_level !== 'normal' && (
        <span className="tag warn">{t.risk[item.risk_level]}</span>
      )}
      <span className={`tag ${urgent ? 'warn' : 'calm'}`}>{t.paymentStatus[payment.status]}</span>
      {item.stripe_url && (
        <a className="btn small" href={item.stripe_url} target="_blank" rel="noopener">
          <Icon name="external" size={16} />
          {dispute ? t.answerAtStripe : t.openAtStripe}
          <span className="vh">: {label}</span>
        </a>
      )}
      {refundable(payment) > 0 && (
        <button type="button" className="btn small" onClick={onRefund}>
          {payments.refund}
          <span className="vh">
            : {amount}, {label}
          </span>
        </button>
      )}
    </li>
  );
}

/** Tarif eines Creators. Erstatten lässt er sich nur bei Stripe. */
function PlanItem({ item, user }: { item: PlanPayment; user: User }) {
  const { admin: t } = useMessages();
  const locale = useLocale();
  const { currency } = item.amount;
  const label = t.planPayment(t.plans[item.plan]);
  return (
    <li>
      <div>
        <strong>
          {formatPrice(item.amount.amount_minor, currency)}, {label}
        </strong>
        <small>
          <Link href={`/admin/creator/${item.creator_id}`}>{item.creator_name}</Link> {t.planTo},{' '}
          {postTime(item.paid_at, user.time_zone, locale)}
        </small>
        {item.refunded_minor > 0 && (
          <p>
            {t.refundStatus.succeeded}: {formatPrice(item.refunded_minor, currency)}
          </p>
        )}
      </div>
      <span className="tag">{t.planTag}</span>
      <span className={`tag ${item.status === 'disputed' ? 'warn' : 'calm'}`}>
        {t.paymentStatus[item.status]}
      </span>
      <a className="btn small" href={item.stripe_url} target="_blank" rel="noopener">
        <Icon name="external" size={16} />
        {item.status === 'disputed' ? t.answerAtStripe : t.openAtStripe}
        <span className="vh">: {label}</span>
      </a>
    </li>
  );
}
