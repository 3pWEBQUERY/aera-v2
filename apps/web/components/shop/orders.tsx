'use client';
import { formatLocale } from '@aera/core/translation';
import { useLocale, useMessages } from '../i18n';
import { useState, useEffect } from 'react';
import { statuses, transitions, type Shipment, type Stage, type Parcel } from '@aera/core/shop';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { Amount, Field, useSettings } from './fields';
type Page = { items: Shipment[]; next: string | null };
function printDocument(id: string) {
  const element = document.getElementById(id)!;
  element.classList.add('shop-print');
  try {
    window.print();
  } finally {
    element.classList.remove('shop-print');
  }
}

function Boxes() {
  const locale = formatLocale(useLocale());
  const [items, set] = useState<{ id: string; creator: string; name: string; next: string }[]>([]),
    [error, fail] = useState(false),
    t = useMessages().shop;
  useEffect(() => {
    void api<{ items: typeof items }>('GET', '/me/boxes').then(
      (data) => set(data.items),
      () => fail(true),
    );
  }, []);
  return (
    <>
      {items.map((box) => (
        <div className="shop-box" key={box.id}>
          <div className="shop-row">
            <strong>
              {t.monthlyBox} · {box.creator} · {box.name}
            </strong>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                if (!confirm(t.cancelFutureBoxesYourMembership)) return;
                try {
                  await api('DELETE', '/me/boxes/' + box.id);
                  set(items.filter((b) => b.id !== box.id));
                } catch {
                  fail(true);
                }
              }}
            >
              {t.cancelBox}
            </button>
          </div>
          <span>
            {t.nextDate} · {new Date(box.next).toLocaleDateString(locale)}
          </span>
        </div>
      ))}
      {error && <p role="alert">{t.couldNotUpdateMonthlyBoxes}</p>}
    </>
  );
}
function useStage() {
  const t = useMessages().shop;
  const label: Record<Stage, string> = {
    new: t.new,
    making: t.inProduction,
    ready: t.ready,
    sent: t.dispatched,
    done: t.completed,
    return_requested: t.returnRequested,
    return_approved: t.returnApproved,
    returned: t.returned,
    review: t.reviewNeeded,
  };
  return (stage: Stage) => label[stage];
}
export function Orders({ seller }: { seller: boolean }) {
  const t = useMessages().shop,
    stage = useStage(),
    { value } = useSettings(seller);
  const [list, show] = useState<Page>(),
    [cursor, set] = useState<string[]>([]),
    [filter, select] = useState(''),
    [failed, fail] = useState(false),
    [refresh, again] = useState(0);
  useEffect(() => {
    let active = true;
    fail(false);
    void api<Page>(
      'GET',
      (seller ? '/shop/orders' : '/me/shipments') + (cursor.length ? '?before=' + cursor.at(-1) : ''),
    ).then(
      (page) => {
        if (!active) return;
        show(page);
        if (location.hash)
          requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, [cursor, refresh, seller]);
  if (failed)
    return (
      <button className="btn" onClick={() => again((n) => n + 1)}>
        {t.retry}
      </button>
    );
  if (!list) return <p role="status">…</p>;
  const rows = list.items.filter((s) => !filter || s.status === filter);
  return (
    <div className="shop-form">
      {!seller && <Boxes />}
      <div className="shop-row">
        <select aria-label={t.status} value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">{t.allOrders}</option>
          {statuses.map((k) => (
            <option key={k} value={k}>
              {stage(k)} ({list.items.filter((s) => s.status === k).length})
            </option>
          ))}
        </select>
        {seller && (
          <a className="btn small" href="/studio/versand">
            {t.setUpShipping}
          </a>
        )}
      </div>
      {!rows.length && (
        <section className="shop-box">
          <h2>{filter ? t.noMatchingOrdersOnThis : t.noOrdersYet}</h2>
          <p className="sub">{t.ordersAppearHereOncePaid}</p>
        </section>
      )}
      {rows.map((o) => (
        <Order
          key={o.id + refresh}
          order={o}
          seller={seller}
          sender={value?.config.origin}
          reload={() => again((n) => n + 1)}
        />
      ))}
      <div className="shop-row">
        {cursor.length > 0 && (
          <button className="btn" onClick={() => set(cursor.slice(0, -1))}>
            {t.back}
          </button>
        )}
        {list.next && (
          <button className="btn" onClick={() => set([...cursor, list.next!])}>
            {t.next}
          </button>
        )}
      </div>
    </div>
  );
}
const addr = (a: Parcel['address']) => (
  <address>
    {a.name}
    <br />
    {a.street}
    <br />
    {a.zip} {a.city} · {a.country}
  </address>
);
function Order({
  order: o,
  seller,
  sender,
  reload,
}: {
  order: Shipment;
  seller: boolean;
  sender?: Parcel['address'] | null;
  reload: () => void;
}) {
  const locale = formatLocale(useLocale());
  const t = useMessages().shop,
    stage = useStage(),
    d = o.details,
    money = (n: number) => formatPrice(n, o.currency),
    path = '/shop/orders/' + o.id;
  const [tracking, track] = useState(o.tracking ?? ''),
    [url, link] = useState(o.tracking_url ?? ''),
    [next, select] = useState(o.status),
    [note, write] = useState(''),
    [refund, set] = useState<number | null>(null);
  const [busy, wait] = useState(false),
    [error, say] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const run = async (action: () => Promise<unknown>) => {
    wait(true);
    say('');
    try {
      await action();
      reload();
    } catch (e) {
      say(
        e instanceof ApiError && e.code === 'mfa_required'
          ? t.verifyYourSecondFactorFirst
          : t.actionFailedCheckTheDetails,
      );
    } finally {
      wait(false);
    }
  };
  const active = ['paid', 'partially_refunded'].includes(o.payment_status);
  const payment = d.included
    ? t.membership
    : {
        paid: t.paid,
        refunded: t.refunded,
        partially_refunded: t.partiallyRefunded,
        disputed: t.disputed,
      }[o.payment_status];
  return (
    <article className="shop-box" id={o.id}>
      {seller && !d.pickup && sender && (
        <div className="shop-address-label" id={'address-' + o.id}>
          <small>{t.sender}</small>
          {addr(sender)}
          <strong>{t.recipient}</strong>
          {addr(d.address)}
        </div>
      )}
      <header className="shop-row">
        <div>
          <small>
            {new Date(o.created).toLocaleDateString(locale)} · #{o.id.slice(-8)}
          </small>
          <h2>{seller ? d.address.name : o.creator}</h2>
        </div>
        <strong className="shop-badge">
          {d.pickup && o.status === 'ready' ? t.readyForPickup : stage(o.status)}
        </strong>
        <span>{payment}</span>
      </header>
      <div className="shop-grid">
        <section>
          {d.lines.map((l, i) => (
            <div key={i} className="shop-line">
              <div className="shop-row">
                <strong>
                  {l.qty} × {l.name} {l.label}
                </strong>
                {money(l.amount)}
              </div>
              <small>
                {[
                  l.sku,
                  l.warehouse,
                  l.days ? l.days + t.productionDaysItem : '',
                  !l.variant ? 'Download' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              {l.answers.map((a, j) => (
                <p key={j}>
                  {a.label} ·{' '}
                  {a.image ? (
                    <a href={a.value} download="foto.jpg">
                      {t.downloadPhoto}
                    </a>
                  ) : (
                    a.value
                  )}
                </p>
              ))}
            </div>
          ))}
          <p className="shop-row">
            {d.rate} · {d.delivery}
            <span>{money(d.postage)}</span>
          </p>
          {d.discount > 0 && (
            <small>
              {t.includesMemberDiscount} · {money(d.discount)}
            </small>
          )}
          <p className="shop-row">
            <strong>{t.total}</strong>
            <strong>{money(o.total)}</strong>
          </p>
          {d.note && <p>{d.note}</p>}
        </section>
        <div>
          <strong>{d.pickup ? t.pickup : t.shippingAddress}</strong>
          {addr(d.address)}
          {d.billing && (
            <>
              <strong>{t.billingAddress}</strong>
              {addr(d.billing)}
            </>
          )}
          {!seller && (
            <p>
              <a href={'/nachricht/' + o.handle}>{t.contactCreator}</a>
            </p>
          )}
          {!seller && d.lines.some((l) => !l.variant) && (
            <p>
              <a href="/bibliothek">{t.accessDownloads}</a>
            </p>
          )}
          {o.email && <a href={'mailto:' + o.email}>{o.email}</a>}
          {!!o.tracking && (
            <p>
              {t.trackingNumber} · {o.tracking}
            </p>
          )}
          {o.tracking_url && (
            <a href={o.tracking_url} target="_blank" rel="noreferrer">
              {t.trackParcel} ↗
            </a>
          )}
          {o.return_note && (
            <p>
              {t.return} · {o.return_note}
            </p>
          )}
          {d.returns && <p>{d.returns}</p>}
        </div>
      </div>
      {seller ? (
        <div className="shop-form shop-hide-print">
          <div className="shop-row">
            <button type="button" className="btn small" onClick={() => printDocument(o.id)}>
              {t.packingSlipPDF}
            </button>
            {!d.pickup && sender && (
              <button type="button" className="btn small" onClick={() => printDocument('address-' + o.id)}>
                {t.printAddressLabel}
              </button>
            )}
          </div>
          {(active || o.status.startsWith('return_')) && (
            <form
              className="shop-grid"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() =>
                  api('PATCH', path, { status: next, tracking: tracking || null, tracking_url: url || null }),
                );
              }}
            >
              <label>
                {t.status}
                <select value={next} onChange={(e) => select(e.target.value as Stage)}>
                  {[o.status, ...transitions[o.status]]
                    .filter((k) => (d.pickup ? k !== 'sent' : o.status !== 'ready' || k !== 'done'))
                    .map((k) => (
                      <option key={k} value={k}>
                        {stage(k)}
                      </option>
                    ))}
                </select>
              </label>
              {!d.pickup && (
                <>
                  <Field title={t.trackingNumber} max={100} value={tracking} set={track} />
                  <Field type="url" title={t.trackingURLHTTPS} value={url} set={link} max={800} />
                </>
              )}
              <button className="btn primary" disabled={busy}>
                {t.update}
              </button>
            </form>
          )}
          {active && o.payment && (
            <details>
              <summary>{t.refund}</summary>
              <Amount title={t.partialAmountOrBlankFor + ' · ' + o.currency} value={refund} set={set} />
              <button
                className="btn"
                disabled={busy || refund === 0}
                onClick={() => {
                  if (confirm(t.confirmRefund + (refund ? money(refund) : t.entireRemainingBalance)))
                    void run(() =>
                      api(
                        'POST',
                        '/payments/' + o.payment + '/refund',
                        { reason: 'requested', amount_minor: refund ?? undefined },
                        { 'idempotency-key': key },
                      ),
                    );
                }}
              >
                {t.refundItem}
              </button>
            </details>
          )}
        </div>
      ) : (
        active &&
        ['sent', 'done'].includes(o.status) && (
          <details>
            <summary>{t.requestReturn}</summary>
            <Field title={t.reason} value={note} max={500} set={write} />
            <button
              disabled={!note.trim() || busy}
              className="btn"
              onClick={() => run(() => api('POST', '/me/shipments/' + o.id + '/return', { note }))}
            >
              {t.sendRequest}
            </button>
          </details>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
