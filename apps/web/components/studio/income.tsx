'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { startTransition, useOptimistic, useState } from 'react';
import { api } from '@/lib/api';
import { incomePath, PAYMENT_KINDS, PERIODS, type IncomeFilter } from '@/lib/income';
import { formatPrice } from '@/lib/money';
import { monthName } from '@/lib/post-time';
import type { Balance, BankPayout, PayoutAccount, Statement, StudioPayment } from '@/lib/types';
import { useArea } from '../area/area';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { RefundDialog } from '../refund-dialog';
import { ExportLink, PaymentRow, useDay, useSum } from './member-parts';
import { Shell } from './shell';

/** Saldo, Zahlungen mit allen Abzügen und Auszahlungen (ST-5). */
export function Income({
  balance,
  payouts,
  statements,
  payments,
  filter: loaded,
  older,
  paged,
}: {
  balance: Balance;
  payouts: BankPayout[];
  statements: Statement[];
  payments: StudioPayment[];
  filter: IncomeFilter;
  older: string | null;
  paged: boolean;
}) {
  const t = useMessages().payments;
  const { data, open } = useArea();
  const router = useRouter();
  // Gilt schon, während die Seite lädt; sonst ginge die erste von zwei schnellen Änderungen verloren.
  const [filter, setFilter] = useOptimistic(loaded);
  const [shown, setShown] = useState<StudioPayment | null>(null);
  const pick = (change: Partial<IncomeFilter>) =>
    startTransition(() => {
      const next = { ...filter, ...change };
      setFilter(next);
      router.push(incomePath(next));
    });
  const filtered = Boolean(loaded.kind) || loaded.period !== 'all';
  const [title, hint, action] = t.setUp;
  return (
    <Shell view="income" actions={<ExportLink />}>
      {data.payout.status === 'not_started' && !data.user.team && (
        <div className="blank">
          <span>
            <strong>{title}</strong>
            <small>{hint}</small>
          </span>
          <button type="button" className="btn primary" onClick={() => open({ kind: 'payout' })}>
            {action}
          </button>
        </div>
      )}
      <Saldo balance={balance} />
      <div className="member">
        <div className="stack">
          <section className="panel" aria-labelledby="payments-title">
            <div className="topline">
              <h2 id="payments-title">{t.title}</h2>
              <div className="picks">
                <select
                  aria-label={t.period}
                  value={filter.period}
                  onChange={({ target }) => pick({ period: target.value as IncomeFilter['period'] })}
                >
                  {PERIODS.map((period) => (
                    <option key={period} value={period}>
                      {t.periods[period]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t.kindFilter}
                  value={filter.kind ?? ''}
                  onChange={({ target }) =>
                    pick({ kind: (target.value || undefined) as IncomeFilter['kind'] })
                  }
                >
                  <option value="">{t.allKinds}</option>
                  {PAYMENT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {t.kind[kind]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {payments.length ? (
              <ul className="rows inner-rows">
                {payments.map((payment) => (
                  <PaymentRow key={payment.id} payment={payment} onOpen={() => setShown(payment)} />
                ))}
              </ul>
            ) : (
              <p className="nothing">{filtered ? t.noMatch : t.none}</p>
            )}
          </section>
          {(older || paged) && (
            <nav className="pager" aria-label={t.title}>
              {paged && (
                <Link className="btn" href={incomePath(filter)}>
                  {t.newest}
                </Link>
              )}
              {older && (
                <Link className="btn" href={incomePath(filter, older)}>
                  {t.older}
                </Link>
              )}
            </nav>
          )}
        </div>
        <div className="stack">
          <BankPayouts payouts={payouts} />
          <Statements statements={statements} />
        </div>
      </div>
      {shown && <PaymentDialog payment={shown} onClose={() => setShown(null)} />}
    </Shell>
  );
}

function Saldo({ balance }: { balance: Balance }) {
  const t = useMessages().payments;
  const sum = useSum();
  const day = useDay();
  const { holder, review_status } = useArea().data.payout;
  const viaGuardian = holder === 'guardian';
  const { available, pending, held, next_release_at } = balance;
  const cards: [string, string, string][] = [
    available
      ? [t.available, sum(available), viaGuardian ? t.availableGuardian : t.availableNote]
      : [t.available, t.availableUnknown, t.availableUnknownNote],
    [
      t.pending,
      sum(pending),
      pending.length && review_status !== 'approved'
        ? `${t.pendingNote}, ${t.pendingReview}`
        : next_release_at
          ? `${t.pendingNote}, ${t.pendingNext(day(next_release_at))}`
          : t.pendingNote,
    ],
    ...(held.length ? [[t.held, sum(held), t.heldNote] as [string, string, string]] : []),
  ];
  return (
    <section className="panel" aria-labelledby="balance-title">
      <h2 className="vh" id="balance-title">
        {t.balance}
      </h2>
      <dl className="figures inline">
        {cards.map(([name, value, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {value}
              <small>{note}</small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function BankPayouts({ payouts }: { payouts: BankPayout[] }) {
  const t = useMessages().payments;
  const { data, act } = useArea();
  const day = useDay();
  const { status, holder, payout_interval } = data.payout;
  return (
    <section className="panel" aria-labelledby="payouts-title">
      <header>
        <h2 id="payouts-title">{t.payouts}</h2>
      </header>
      {status !== 'not_started' && (
        <div className="inner">
          <div className="field">
            <label htmlFor="payout-interval">{t.interval}</label>
            <select
              id="payout-interval"
              value={payout_interval}
              onChange={({ target }) =>
                act(() => api('PATCH', '/payout-account', { payout_interval: target.value }), t.intervalSaved)
              }
            >
              {(Object.keys(t.intervals) as PayoutAccount['payout_interval'][]).map((key) => (
                <option key={key} value={key}>
                  {t.intervals[key]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {payouts.length ? (
        <ul className="rows inner-rows">
          {payouts.map((payout) => (
            <li key={payout.id} className="between">
              <span>
                <strong>{formatPrice(payout.amount.amount_minor, payout.amount.currency)}</strong>
                <small>
                  {payout.status === 'failed'
                    ? t.payoutFailed
                    : payout.arrival_date && day(`${payout.arrival_date}T12:00:00Z`)}
                </small>
              </span>
              <span className={`tag ${{ paid: '', failed: 'warn' }[payout.status as string] ?? 'calm'}`}>
                {t.payoutStatus[payout.status]}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="nothing">{holder === 'guardian' ? t.payoutsNoneGuardian : t.payoutsNone}</p>
      )}
    </section>
  );
}

function Statements({ statements }: { statements: Statement[] }) {
  const t = useMessages().payments;
  const locale = useLocale();
  return (
    <section className="panel" aria-labelledby="statements-title">
      <header>
        <h2 id="statements-title">{t.statements}</h2>
      </header>
      {statements.length ? (
        <ul className="rows inner-rows">
          {statements.map(({ id, period_start, currency, totals }) => {
            const month = monthName(period_start.slice(0, 7), locale);
            return (
              <li key={id} className="between">
                <span>
                  <strong>{month}</strong>
                  <small>
                    {t.statementShare(
                      formatPrice(
                        totals.net_minor -
                          totals.returned_net_minor +
                          totals.referral_minor -
                          (totals.shared_minor ?? 0) +
                          (totals.received_minor ?? 0),
                        currency,
                      ),
                    )}
                  </small>
                </span>
                <a
                  className="btn small"
                  href={`/v1/statements/${id}/pdf`}
                  download
                  aria-label={t.statementLoad(month, currency)}
                >
                  <Icon name="download" size={16} />
                  PDF
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="nothing">{t.statementsNone}</p>
      )}
    </section>
  );
}

/** Eine Zahlung vom Betrag bis zu dem, was beim Creator ankommt. */
function PaymentDialog({ payment, onClose }: { payment: StudioPayment; onClose: () => void }) {
  const { area, members, payments: t } = useMessages();
  const { say, refresh } = useArea();
  const day = useDay();
  const [refunding, setRefunding] = useState(false);
  const {
    currency,
    creator_net_minor: net,
    platform_fee_bps: bps,
    creator_returned_minor: returned,
  } = payment;
  const rest = payment.gross_minor - payment.refunded_minor - payment.refund_pending_minor;
  if (refunding)
    return (
      <RefundDialog
        path={`/payments/${payment.id}/refund`}
        text={t.refundText}
        currency={currency}
        rest={rest}
        onDone={() => {
          onClose();
          say(t.refundDone);
          refresh();
        }}
        onBack={() => setRefunding(false)}
        onClose={onClose}
      />
    );
  const minus = (minor: number) =>
    minor ? `−\u2009${formatPrice(minor, currency)}` : formatPrice(0, currency);
  const facts: [string, string][] = [
    [t.from, payment.fan_name || members.noName],
    ...(payment.paid_at ? [[t.date, day(payment.paid_at)] as [string, string]] : []),
    [t.gross, formatPrice(payment.gross_minor, currency)],
  ];
  if (net !== null) {
    if (payment.tax_minor) facts.push([t.tax, minus(payment.tax_minor)]);
    facts.push(
      [t.processingFee, minus(payment.processing_fee_minor ?? 0)],
      [t.platformFee(String((bps ?? 0) / 100)), minus(payment.platform_fee_minor ?? 0)],
      [t.creatorNet, formatPrice(net, currency)],
    );
  }
  if (payment.refunded_minor) facts.push([t.refunded, formatPrice(payment.refunded_minor, currency)]);
  if (payment.refund_pending_minor)
    facts.push([t.refunding, formatPrice(payment.refund_pending_minor, currency)]);
  const { shared_minor: shared } = payment;
  if (net !== null && returned) facts.push([t.returned, minus(returned)]);
  if (net !== null && shared) facts.push([t.shared, minus(shared)]);
  if (net !== null && (returned || shared))
    facts.push([t.kept, formatPrice(net - returned - shared, currency)]);
  if (payment.transfer_status) {
    const at = payment.transfer_status === 'scheduled' && payment.transfer_release_at;
    facts.push([
      t.transfer,
      at ? `${t.transferStatus.scheduled}, ${day(at)}` : t.transferStatus[payment.transfer_status],
    ]);
  }
  return (
    <Dialog title={payment.label || t.kind[payment.kind]} onClose={onClose}>
      <p>
        {payment.label && `${t.kind[payment.kind]} · `}
        {t.status[payment.status]}
      </p>
      <dl className="bill">
        {facts.map(([name, value]) => (
          <div key={name} className={name === t.creatorNet || name === t.kept ? 'total' : undefined}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {payment.refund_failed_minor > 0 && (
        <p className="err">{t.refundFailedText(formatPrice(payment.refund_failed_minor, currency))}</p>
      )}
      {net === null && payment.status !== 'failed' && <p className="sub">{t.feesLater}</p>}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {area.close}
        </button>
        {(payment.status === 'succeeded' || payment.status === 'partially_refunded') && rest > 0 && (
          <button type="button" className="btn" onClick={() => setRefunding(true)}>
            {t.refund}
          </button>
        )}
      </div>
    </Dialog>
  );
}
