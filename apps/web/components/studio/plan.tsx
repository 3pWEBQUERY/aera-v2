'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { CreatorPlan, Page, PlanInvoice, PlanOffer } from '@/lib/types';
import { useArea } from '../area/area';
import { useMethodName } from '../checkout/method-name';
import { Payment } from '../checkout/payment';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useDay } from './member-parts';
import { Shell } from './shell';

const EVERY_MS = 1000;
const GIVE_UP_MS = 60_000;

const change = (plan: PlanOffer['code']) =>
  api<{ client_secret: string | null }>(
    'POST',
    '/creators/me/plan',
    { plan },
    { 'idempotency-key': crypto.randomUUID() },
  );

/** Tarif ansehen, wechseln und kündigen (S-7). */
export function Plan({
  plan,
  offers,
  stripeKey,
}: {
  plan: CreatorPlan;
  offers: PlanOffer[];
  stripeKey: string | null;
}) {
  const { area, studio } = useMessages();
  const t = studio.tariff;
  const { data, say, refresh } = useArea();
  const day = useDay();
  const methodName = useMethodName();
  const { run, pending, error, setError } = useAction();
  const [secret, setSecret] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  /** Bezahlt, die Bestätigung von Stripe steht noch aus. */
  const [waiting, setWaiting] = useState(false);
  const busy = useRef(false);
  const secured = data.user.mfa_verified;
  const pro = offers.find((offer) => offer.code === 'pro')!;
  const running = plan.plan === 'pro';
  const until = plan.current_period_end && day(plan.current_period_end);

  // Zurück aus TWINT oder der Bank.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('zahlung') !== 'zurueck') return;
    // Stripe hängt eigene Angaben an, die niemand teilen soll.
    history.replaceState(null, '', location.pathname);
    if (!running) setWaiting(true);
  }, []);

  useEffect(() => {
    if (!waiting) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + GIVE_UP_MS;
    async function ask() {
      // Eine verlorene Anfrage ist kein Ergebnis; die nächste fragt nochmals.
      const now = await api<CreatorPlan>('GET', '/creators/me/plan?returned=true').catch(() => null);
      if (!current) return;
      if (now?.plan === 'pro') {
        setWaiting(false);
        say(t.started);
        refresh();
      } else if (now?.payment_open) {
        setWaiting(false);
        setError(t.canceled);
      } else if (Date.now() > until) {
        setWaiting(false);
        setError(t.slow);
      } else timer = setTimeout(ask, EVERY_MS);
    }
    void ask();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [waiting]);

  const start = () =>
    run('start', async () => {
      const { client_secret } = await change('pro');
      if (client_secret) setSecret(client_secret);
      else refresh();
    });
  const keep = () =>
    run('keep', async () => {
      await change('pro');
      say(t.kept);
      refresh();
    });
  const cancel = () =>
    run('cancel', async () => {
      await change('standard');
      setAsking(false);
      say(plan.payment_failed ? t.endedNow : t.canceledDone(until ?? ''));
      refresh();
    });

  const lines = (offer: PlanOffer) => {
    const bps = (kind: string) => offer.fees.find((fee) => fee.item_kind === kind)?.fee_bps ?? 0;
    return [
      t.fee(String(bps('subscription') / 100)),
      t.tip(String(bps('tip') / 100)),
      t.storage(offer.video_storage_minutes / 60),
      t.free(offer.free_video_minutes_per_month),
      offer.can_hide_badge ? t.badge : t.badgeShown,
    ];
  };
  const action = !running ? (
    secured ? (
      stripeKey && (
        <button
          type="button"
          className="btn primary"
          aria-disabled={pending !== null || waiting}
          onClick={() => !waiting && start()}
        >
          {t.choose}
        </button>
      )
    ) : (
      <Link className="btn primary" href="/konto/sicherheit">
        {t.secure}
      </Link>
    )
  ) : plan.cancel_at_period_end ? (
    <button type="button" className="btn primary" aria-disabled={pending !== null} onClick={keep}>
      {t.keep}
    </button>
  ) : (
    <button
      type="button"
      className="btn"
      onClick={() => {
        setError('');
        setAsking(true);
      }}
    >
      {t.cancel}
    </button>
  );
  /** Ab diesem Umsatz im Monat kostet Pro weniger als die höhere Gebühr. */
  const [standardFee, proFee] = offers.map(
    (offer) => offer.fees.find((fee) => fee.item_kind === 'subscription')?.fee_bps ?? 0,
  );
  const saved = standardFee! - proFee!;
  const from = saved > 0 && Math.ceil((pro.monthly_price.amount_minor * 10_000) / saved);

  return (
    <Shell view="tariff" title={t.title}>
      <div className="settings tariff">
        {plan.payment_failed && (
          <div className="blank" role="status">
            <span>
              <strong>{t.failed}</strong>
              <small>{plan.grace_ends_at && t.failedText(day(plan.grace_ends_at))}</small>
            </span>
            <Link className="btn primary" href="/konto/zahlungsarten?waehrung=CHF">
              {t.failedAction}
            </Link>
          </div>
        )}
        <p className="err" role="alert">
          {!asking && error}
        </p>
        {waiting && <p role="status">{t.waiting}</p>}
        <div className="offers">
          {offers.map((offer) => {
            const current = offer.code === plan.plan;
            const { amount_minor, currency } = offer.monthly_price;
            return (
              <section className="offer" key={offer.code} aria-labelledby={`plan-${offer.code}`}>
                <h2 id={`plan-${offer.code}`}>
                  {t.names[offer.code]} {current && <span className="tag">{t.current}</span>}
                </h2>
                <p className="price-line">
                  {formatPrice(amount_minor, currency)} <small>{t.month}</small>
                </p>
                <ul className="plan-lines">
                  {lines(offer).map((line) => (
                    <li key={line}>
                      <Icon name="ok" size={16} />
                      {line}
                    </li>
                  ))}
                </ul>
                {offer.code === 'pro' && action}
              </section>
            );
          })}
        </div>
        {!running && from && <p className="sub">{t.worth(formatPrice(from, pro.monthly_price.currency))}</p>}
        {!running && !secured && <p className="sub">{t.secureText}</p>}
        {!running && secured && !stripeKey && <p className="note">{t.unavailable}</p>}
        {running && (
          <section className="panel" aria-labelledby="plan-billing">
            <header>
              <h2 id="plan-billing">{t.billing}</h2>
            </header>
            <ul className="rows inner-rows">
              <li>
                <div>
                  <strong>{plan.cancel_at_period_end ? t.ends : t.renews}</strong>
                  <small>{plan.payment_failed ? t.open : until}</small>
                </div>
              </li>
              {plan.payment_method && (
                <li className="between">
                  <div>
                    <strong>{t.method}</strong>
                    <small>{methodName(plan.payment_method)}</small>
                  </div>
                  <Link className="btn small" href="/konto/zahlungsarten">
                    {t.methodChange}
                  </Link>
                </li>
              )}
            </ul>
          </section>
        )}
        {secured && <Invoices key={plan.plan} />}
      </div>
      {secret && (
        <Dialog title={t.payTitle} onClose={() => !busy.current && setSecret(null)}>
          <p>{t.payText}</p>
          <Payment
            stripeKey={stripeKey!}
            checkout={{ client_secret: secret, total: pro.monthly_price }}
            busy={busy}
            onBack={() => setSecret(null)}
            onPaid={() => {
              setSecret(null);
              setWaiting(true);
            }}
          />
        </Dialog>
      )}
      {asking && (
        <Dialog title={t.askTitle} onClose={() => setAsking(false)}>
          <p>{plan.payment_failed ? t.askNow : t.askText(until ?? '')}</p>
          <p>{t.askKeeps}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" autoFocus onClick={() => setAsking(false)}>
              {area.close}
            </button>
            <button type="button" className="btn danger" aria-disabled={pending !== null} onClick={cancel}>
              {t.cancel}
            </button>
          </div>
        </Dialog>
      )}
    </Shell>
  );
}

/** Rechnungen liegen bei Stripe und laden darum erst nach der Seite. Ohne eine einzige fehlt der Abschnitt. */
function Invoices() {
  const t = useMessages().studio.tariff;
  const day = useDay();
  const [items, setItems] = useState<PlanInvoice[] | 'failed' | null>(null);
  useEffect(() => {
    api<Page<PlanInvoice>>('GET', '/creators/me/plan/invoices').then(
      (page) => setItems(page.items),
      () => setItems('failed'),
    );
  }, []);
  if (!items?.length) return null;
  return (
    <section className="panel" aria-labelledby="plan-invoices">
      <header>
        <h2 id="plan-invoices">{t.invoices}</h2>
      </header>
      {items === 'failed' ? (
        <p className="err inner" role="alert">
          {t.invoicesFailed}
        </p>
      ) : (
        <ul className="rows inner-rows">
          {items.map(({ id, paid_at, total, url }) => (
            <li key={id} className="between">
              <span>
                <strong>{day(paid_at)}</strong>
                <small>{formatPrice(total.amount_minor, total.currency)}</small>
              </span>
              <a className="btn small" href={url} aria-label={t.invoiceLoad(day(paid_at))}>
                <Icon name="download" size={16} />
                PDF
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
