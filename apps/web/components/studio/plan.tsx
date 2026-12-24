'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { CreatorPlan, Money, Page, PlanInvoice, PlanOffer } from '@/lib/types';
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
/** Trägt «Empfohlen», entschieden von der Plattform. */
const RECOMMENDED: PlanOffer['code'] = 'pro';

const change = (plan: PlanOffer['code']) =>
  api<{ client_secret: string | null }>(
    'POST',
    '/creators/me/plan',
    { plan },
    { 'idempotency-key': crypto.randomUUID() },
  );

const feeOf = (offer: PlanOffer, kind = 'subscription') =>
  offer.fees.find((fee) => fee.item_kind === kind)?.fee_bps ?? 0;

/** Ab welchem Umsatz im Monat ein Tarif samt Gebühr am wenigsten kostet. Wer nie der günstigste ist, fehlt. */
function worthFrom(offers: PlanOffer[]) {
  const even = (small: PlanOffer, big: PlanOffer) => {
    const saved = feeOf(small) - feeOf(big);
    const more = big.monthly_price.amount_minor - small.monthly_price.amount_minor;
    return saved > 0 ? Math.ceil((more * 10_000) / saved) : Infinity;
  };
  return offers.slice(1).flatMap((offer, i) => {
    const from = Math.max(...offers.slice(0, i + 1).map((small) => even(small, offer)));
    const until = Math.min(Infinity, ...offers.slice(i + 2).map((big) => even(offer, big)));
    return from < until ? { offer, from } : [];
  });
}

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
  const [paying, setPaying] = useState<{ secret: string; offer: PlanOffer } | null>(null);
  /** Tarif, zu dem ein laufender wechseln soll. */
  const [target, setTarget] = useState<PlanOffer | null>(null);
  const [asking, setAsking] = useState(false);
  /** Bezahlt, die Bestätigung von Stripe steht noch aus. */
  const [waiting, setWaiting] = useState(false);
  const busy = useRef(false);
  const secured = data.user.mfa_verified;
  const running = plan.plan !== 'standard';
  const name = t.names[plan.plan];
  const own = offers.find((offer) => offer.code === plan.plan)!;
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
      if (now && now.plan !== 'standard') {
        setWaiting(false);
        say(t.switched(t.names[now.plan]));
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

  const start = (offer: PlanOffer) =>
    run(offer.code, async () => {
      const { client_secret } = await change(offer.code);
      if (client_secret) setPaying({ secret: client_secret, offer });
      else refresh();
    });
  const keep = () =>
    run('keep', async () => {
      await change(plan.plan);
      say(t.kept(name));
      refresh();
    });
  const cancel = () =>
    run('cancel', async () => {
      await change('standard');
      setAsking(false);
      say(plan.payment_failed ? t.endedNow : t.canceledDone(name, until ?? ''));
      refresh();
    });

  const freeTips = offers.every((offer) => !feeOf(offer, 'tip'));
  /** Zahlen, die jeder Tarif anders festlegt. */
  const amounts = (offer: PlanOffer) => [
    ...(freeTips ? [] : [t.tip(String(feeOf(offer, 'tip') / 100))]),
    t.storage(offer.video_storage_minutes / 60),
    t.free(offer.free_video_minutes_per_month),
    t.linkPages(offer.link_pages),
    ...(offer.highlight_minutes_per_month
      ? [t.highlights(String(offer.highlight_minutes_per_month / 60))]
      : []),
  ];
  const extras = (offer: PlanOffer) => [
    offer.can_hide_badge ? t.badge : t.badgeShown,
    ...(offer.team_roles ? [t.team] : []),
    ...(offer.priority_video ? [t.priority] : []),
    ...(offer.own_email_brand ? [t.ownEmail] : []),
  ];
  const buttons = (offer: PlanOffer) => {
    const label = t.choose(t.names[offer.code]);
    if (!running) {
      if (offer.code === 'standard' || !secured || !stripeKey) return null;
      return (
        <button
          type="button"
          className={offer.code === RECOMMENDED ? 'btn primary' : 'btn'}
          aria-disabled={pending !== null || waiting}
          onClick={() => !waiting && start(offer)}
        >
          {label}
        </button>
      );
    }
    if (offer.code !== plan.plan) {
      // Zu Standard führt die Kündigung. Solange eine Abbuchung offen ist, geht kein anderer Wechsel.
      if (offer.code === 'standard' || offer.code === plan.pending_plan || plan.payment_failed || !secured)
        return null;
      return (
        <button type="button" className="btn" onClick={() => setTarget(offer)}>
          {label}
        </button>
      );
    }
    return null;
  };
  const manage = (
    <>
      {(plan.cancel_at_period_end || plan.pending_plan) && (
        <button type="button" className="btn primary" aria-disabled={pending !== null} onClick={keep}>
          {t.keep(name)}
        </button>
      )}
      {!plan.cancel_at_period_end && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setError('');
            setAsking(true);
          }}
        >
          {t.cancel(name)}
        </button>
      )}
    </>
  );
  const worth = worthFrom(offers);

  return (
    <Shell view="tariff" title={t.title}>
      <div className="settings tariff">
        {plan.payment_failed && (
          <div className="blank" role="status">
            <span>
              <strong>{t.failed(name)}</strong>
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
        {waiting && (
          <p role="status" className="plan-waiting">
            {t.waiting}
          </p>
        )}
        {running && (
          <section className="panel plan-own" aria-labelledby="plan-own">
            <header>
              <div>
                <h2 id="plan-own">{t.current}</h2>
                <p className="price-line">
                  {name}{' '}
                  <small>
                    {formatPrice(own.monthly_price.amount_minor, own.monthly_price.currency)} {t.month}
                  </small>
                </p>
              </div>
              {!plan.payment_failed && <ActiveTag>{t.active}</ActiveTag>}
            </header>
            <dl className="plan-facts">
              <div>
                <dt>{plan.cancel_at_period_end ? t.ends(name) : t.renews}</dt>
                <dd>{plan.payment_failed ? t.open : until}</dd>
              </div>
              {plan.payment_method && (
                <div>
                  <dt>{t.method}</dt>
                  <dd>
                    {methodName(plan.payment_method)}{' '}
                    <Link href="/konto/zahlungsarten" aria-label={t.methodChangeLabel}>
                      {t.methodChange}
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
            <div className="plan-buttons">{manage}</div>
          </section>
        )}
        <div className="plans">
          {offers.map((offer, i) => {
            const current = offer.code === plan.plan;
            const recommended = offer.code === RECOMMENDED;
            const { amount_minor, currency } = offer.monthly_price;
            const below = offers[i - 1];
            const known = below ? extras(below) : [];
            const added = extras(offer).filter((line) => !known.includes(line));
            const planned = offer.code === plan.pending_plan && !plan.cancel_at_period_end && until;
            return (
              <section
                className={['plan-card', recommended && 'advised', current && 'current']
                  .filter(Boolean)
                  .join(' ')}
                key={offer.code}
                aria-labelledby={`plan-${offer.code}`}
              >
                <div className="plan-name">
                  <h2 id={`plan-${offer.code}`}>{t.names[offer.code]}</h2>
                  {current && <ActiveTag>{t.active}</ActiveTag>}
                  {planned && <span className="tag">{t.from(planned)}</span>}
                  {recommended && <span className="tag plan-recommended">{t.recommended}</span>}
                </div>
                <p className="plan-for">{t.for[offer.code]}</p>
                <p className="price-line">
                  {formatPrice(amount_minor, currency)} <small>{t.month}</small>
                </p>
                <p className="plan-fee">{t.fee(String(feeOf(offer) / 100))}</p>
                <div className="plan-buttons">
                  {current ? (
                    <p className="plan-here">
                      <Icon name="ok" size={16} />
                      {t.here}
                    </p>
                  ) : (
                    buttons(offer)
                  )}
                </div>
                <Lines items={below ? amounts(offer) : [...amounts(offer), ...added]} />
                {below && <p className="plan-all">{t.allFrom(t.names[below.code], added.length > 0)}</p>}
                {below && added.length > 0 && <Lines items={added} />}
              </section>
            );
          })}
        </div>
        {freeTips && <p className="sub">{t.freeTips}</p>}
        {worth.length > 0 && (
          <p className="sub">
            {t.worth(
              worth.map(({ offer, from }) => [
                t.names[offer.code],
                formatPrice(from, offer.monthly_price.currency),
              ]),
            )}
          </p>
        )}
        {!secured && (
          <div className="blank">
            <span>{t.secureText}</span>
            <Link className="btn primary" href="/konto/sicherheit">
              {t.secure}
            </Link>
          </div>
        )}
        {!running && secured && !stripeKey && <p className="note">{t.unavailable}</p>}
        {secured && <Invoices key={plan.plan} />}
      </div>
      {paying && (
        <Dialog title={t.choose(t.names[paying.offer.code])} onClose={() => !busy.current && setPaying(null)}>
          <p>{t.payText(t.names[paying.offer.code])}</p>
          <Payment
            stripeKey={stripeKey!}
            checkout={{ client_secret: paying.secret, total: paying.offer.monthly_price }}
            busy={busy}
            onBack={() => setPaying(null)}
            onPaid={() => {
              setPaying(null);
              setWaiting(true);
            }}
          />
        </Dialog>
      )}
      {target && (
        <Switch
          plan={plan}
          own={own}
          target={target}
          onClose={() => setTarget(null)}
          onDone={(message) => {
            setTarget(null);
            say(message);
            refresh();
          }}
        />
      )}
      {asking && (
        <Dialog title={t.askTitle(name)} onClose={() => setAsking(false)}>
          <p>{plan.payment_failed ? t.askNow : t.askText(name, until ?? '')}</p>
          <p>{t.askKeeps}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" autoFocus onClick={() => setAsking(false)}>
              {area.close}
            </button>
            <button type="button" className="btn danger" aria-disabled={pending !== null} onClick={cancel}>
              {t.cancel(name)}
            </button>
          </div>
        </Dialog>
      )}
    </Shell>
  );
}

const ActiveTag = ({ children }: { children: string }) => (
  <span className="tag plan-active">
    <Icon name="ok" size={14} />
    {children}
  </span>
);

const Lines = ({ items }: { items: string[] }) => (
  <ul className="plan-lines">
    {items.map((line) => (
      <li key={line}>
        <Icon name="ok" size={16} />
        {line}
      </li>
    ))}
  </ul>
);

/** Wechsel zwischen zwei bezahlten Tarifen. Was er kostet, steht vor der Bestätigung da. */
function Switch({
  plan,
  own,
  target,
  onClose,
  onDone,
}: {
  plan: CreatorPlan;
  own: PlanOffer;
  target: PlanOffer;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { area, studio } = useMessages();
  const t = studio.tariff;
  const day = useDay();
  const methodName = useMethodName();
  const { run, pending, error } = useAction();
  const [due, setDue] = useState<{ due_now: Money; effective_at: string } | null>(null);
  const name = t.names[target.code];
  const up = target.monthly_price.amount_minor > own.monthly_price.amount_minor;
  const price = ({ amount_minor, currency }: Money) => formatPrice(amount_minor, currency);
  useEffect(() => {
    void run('preview', async () =>
      setDue(await api('POST', '/creators/me/plan/preview', { plan: target.code })),
    );
  }, []);
  const confirm = () =>
    run('switch', async () => {
      await change(target.code);
      onDone(up ? t.switched(name) : t.planned(name, day(due!.effective_at)));
    });
  const fees = [feeOf(target), feeOf(own)].map((bps) => String(bps / 100));
  return (
    <Dialog title={t.choose(name)} onClose={onClose}>
      {due ? (
        <>
          <p>
            {up
              ? t.switchUp(name, price(due.due_now), price(target.monthly_price))
              : t.switchDown(name, day(due.effective_at), price(target.monthly_price), t.names[own.code])}
          </p>
          <p>{t.switchFee(fees[0]!, fees[1]!)}</p>
          {up && plan.payment_method && <p>{t.switchPays(methodName(plan.payment_method))}</p>}
        </>
      ) : (
        !error && <p role="status">{t.switchLoading}</p>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" autoFocus onClick={onClose}>
          {area.close}
        </button>
        {due && (
          <button type="button" className="btn primary" aria-disabled={pending !== null} onClick={confirm}>
            {up ? t.pay(price(due.due_now)) : t.choose(name)}
          </button>
        )}
      </div>
    </Dialog>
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
