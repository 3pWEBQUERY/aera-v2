'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { startTransition, useOptimistic, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { incomePath, PAYMENT_KINDS, PERIODS, type IncomeFilter } from '@/lib/income';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import type { Balance, BankPayout, PayoutAccount, StudioPayment } from '@/lib/types';
import { useArea } from '../area/area';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { ExportLink, PaymentRow, useDay, useSum } from './member-parts';
import { Shell } from './shell';

/** Saldo, Zahlungen mit allen Abzügen und Auszahlungen (ST-5). */
export function Income({
  balance,
  payouts,
  payments,
  filter: loaded,
  older,
  paged,
}: {
  balance: Balance;
  payouts: BankPayout[];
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
      {data.payout.status === 'not_started' && (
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
        <BankPayouts payouts={payouts} />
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

/** Eine Zahlung vom Betrag bis zu dem, was beim Creator ankommt. */
function PaymentDialog({ payment, onClose }: { payment: StudioPayment; onClose: () => void }) {
  const { area, members, payments: t } = useMessages();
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
      <RefundDialog payment={payment} rest={rest} onBack={() => setRefunding(false)} onClose={onClose} />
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
  if (net !== null && returned)
    facts.push([t.returned, minus(returned)], [t.kept, formatPrice(net - returned, currency)]);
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

const REASONS = ['requested', 'withdrawal', 'duplicate', 'fraud', 'moderation'] as const;

/** Erstattet eine Zahlung ganz oder teilweise. Der Betrag steht auf der Schaltfläche, darum fragt sie nicht nochmals. */
function RefundDialog({
  payment: { id, currency },
  rest,
  onBack,
  onClose,
}: {
  payment: StudioPayment;
  rest: number;
  onBack: () => void;
  onClose: () => void;
}) {
  const { area, payments: t } = useMessages();
  const { say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [amount, setAmount] = useState(priceText(rest));
  const [reason, setReason] = useState<(typeof REASONS)[number]>('requested');
  // Bleibt bei einer Anfrage ohne Antwort gleich, damit ein zweiter Versuch nicht doppelt erstattet.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const minor = parsePrice(amount);
  const valid = minor !== null && minor > 0 && minor <= rest;
  const most = formatPrice(rest, currency);
  const renew = () => setKey(crypto.randomUUID());
  return (
    <Dialog title={t.refundTitle} onClose={onClose}>
      <p>{t.refundText}</p>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          void run('refund', async () => {
            try {
              await api(
                'POST',
                `/payments/${id}/refund`,
                { reason, amount_minor: minor },
                { 'idempotency-key': key },
              );
            } catch (err) {
              if (err instanceof ApiError && err.code !== 'offline') renew();
              throw err;
            }
            onClose();
            say(t.refundDone);
            refresh();
          });
        }}
      >
        <div className="field">
          <label htmlFor="refund-amount">{t.refundAmount}</label>
          <span className="affix">
            <span className="before">{currency}</span>
            <input
              id="refund-amount"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={({ target }) => {
                setAmount(target.value);
                renew();
              }}
              aria-invalid={!valid}
              aria-describedby="refund-hint"
            />
          </span>
          <p className={valid ? 'sub' : 'err'} id="refund-hint">
            {valid ? t.refundAll(most) : t.refundInvalid(most)}
          </p>
        </div>
        <div className="field">
          <label htmlFor="refund-reason">{t.refundReason}</label>
          <select
            id="refund-reason"
            value={reason}
            onChange={({ target }) => {
              setReason(target.value as typeof reason);
              renew();
            }}
          >
            {REASONS.map((key) => (
              <option key={key} value={key}>
                {t.refundReasons[key]}
              </option>
            ))}
          </select>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onBack}>
            {area.cancel}
          </button>
          <button type="submit" className="btn danger" aria-disabled={!valid || pending !== null}>
            {valid ? t.refundDo(formatPrice(minor, currency)) : t.refund}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
