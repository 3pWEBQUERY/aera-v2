'use client';
import { useState, useEffect } from 'react';
import { statuses, transitions, type Shipment, type Stage, type Parcel } from '@aera/core/shop';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { Amount, Count, Field, useSettings, useText, type Settings } from './fields';
type Page = { items: Shipment[]; next: string | null };
type Rate = {
  provider: string;
  servicelevel: { name: string };
  amount: string;
  currency: string;
  object_id: string;
};
function Boxes() {
  const [items, set] = useState<{ id: string; creator: string; name: string; next: string }[]>([]),
    [error, fail] = useState(false),
    t = useText();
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
              {t('Monatspaket', 'Monthly box')} · {box.creator} · {box.name}
            </strong>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                if (
                  !confirm(
                    t(
                      'Künftige Pakete abbestellen? Die Mitgliedschaft bleibt bestehen.',
                      'Cancel future boxes? Your membership stays active.',
                    ),
                  )
                )
                  return;
                try {
                  await api('DELETE', '/me/boxes/' + box.id);
                  set(items.filter((b) => b.id !== box.id));
                } catch {
                  fail(true);
                }
              }}
            >
              {t('Abbestellen', 'Cancel box')}
            </button>
          </div>
          <span>
            {t('Nächster Termin', 'Next date')} · {new Date(box.next).toLocaleDateString(t('de-CH', 'en-GB'))}
          </span>
        </div>
      ))}
      {error && (
        <p role="alert">
          {t('Monatspakete konnten nicht aktualisiert werden.', 'Could not update monthly boxes.')}
        </p>
      )}
    </>
  );
}
function useStage() {
  const t = useText();
  const label: Record<Stage, string> = {
    new: t('Neu', 'New'),
    making: t('In Herstellung', 'In production'),
    ready: t('Versandbereit', 'Ready'),
    sent: t('Versendet', 'Dispatched'),
    done: t('Abgeschlossen', 'Completed'),
    return_requested: t('Rückgabe angefragt', 'Return requested'),
    return_approved: t('Rückgabe genehmigt', 'Return approved'),
    returned: t('Zurückerhalten', 'Returned'),
    review: t('Prüfung nötig', 'Review needed'),
  };
  return (stage: Stage) => label[stage];
}
export function Orders({ seller }: { seller: boolean }) {
  const t = useText(),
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
        {t('Erneut laden', 'Retry')}
      </button>
    );
  if (!list) return <p role="status">…</p>;
  const rows = list.items.filter((s) => !filter || s.status === filter);
  return (
    <div className="shop-form">
      {!seller && <Boxes />}
      <div className="shop-row">
        <select aria-label="Status" value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">{t('Alle Bestellungen', 'All orders')}</option>
          {statuses.map((k) => (
            <option key={k} value={k}>
              {stage(k)} ({list.items.filter((s) => s.status === k).length})
            </option>
          ))}
        </select>
        {seller && (
          <a className="btn small" href="/studio/versand">
            {t('Versand einrichten', 'Set up shipping')}
          </a>
        )}
      </div>
      {!rows.length && (
        <section className="shop-box">
          <h2>
            {filter
              ? t('Keine passenden Bestellungen auf dieser Seite', 'No matching orders on this page')
              : t('Noch keine Bestellungen', 'No orders yet')}
          </h2>
          <p className="sub">
            {t('Sobald eine Ware bezahlt ist, erscheint sie hier.', 'Orders appear here once paid.')}
          </p>
        </section>
      )}
      {rows.map((o) => (
        <Order
          key={o.id + refresh}
          order={o}
          seller={seller}
          providers={value?.providers}
          reload={() => again((n) => n + 1)}
        />
      ))}
      <div className="shop-row">
        {cursor.length > 0 && (
          <button className="btn" onClick={() => set(cursor.slice(0, -1))}>
            {t('Zurück', 'Back')}
          </button>
        )}
        {list.next && (
          <button className="btn" onClick={() => set([...cursor, list.next!])}>
            {t('Weitere', 'Next')}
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
  providers,
  reload,
}: {
  order: Shipment;
  seller: boolean;
  providers?: Settings['providers'];
  reload: () => void;
}) {
  const t = useText(),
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
    [error, say] = useState(''),
    [rates, offer] = useState<Rate[]>(),
    [size, resize] = useState({
      length: 30,
      width: 20,
      height: 10,
      weight: d.lines.reduce((n, l) => n + l.grams * l.qty, 0),
    });
  const [key] = useState(() => crypto.randomUUID());
  const run = async (action: () => Promise<unknown>, refresh = true) => {
    wait(true);
    say('');
    try {
      await action();
      if (refresh) reload();
    } catch (e) {
      say(
        e instanceof ApiError && e.code === 'mfa_required'
          ? t('Zuerst mit zweitem Faktor anmelden.', 'Verify your second factor first.')
          : t(
              'Aktion fehlgeschlagen. Prüfe die Angaben und den aktuellen Auftragsstatus.',
              'Action failed. Check the details and order status.',
            ),
      );
    } finally {
      wait(false);
    }
  };
  const fulfill = (r?: Rate) => {
    if (
      confirm(
        r
          ? t('Etikett kostenpflichtig kaufen? ', 'Buy label? ') + r.amount + ' ' + r.currency
          : t(
              'Lieferdaten an Printful übermitteln und Entwurf anlegen?',
              'Send shipping details to Printful and create a draft?',
            ),
      )
    )
      void run(() => api('POST', path + '/fulfill', { rate: r?.object_id ?? null, confirm: true }));
  };
  const active = ['paid', 'partially_refunded'].includes(o.payment_status),
    physical = d.lines.filter((l) => l.variant);
  const payment = d.included
    ? t('Mitgliedschaft', 'Membership')
    : {
        paid: t('Bezahlt', 'Paid'),
        refunded: t('Erstattet', 'Refunded'),
        partially_refunded: t('Teilweise erstattet', 'Partially refunded'),
        disputed: t('Beanstandet', 'Disputed'),
      }[o.payment_status];
  return (
    <article className="shop-box" id={o.id}>
      <header className="shop-row">
        <div>
          <small>
            {new Date(o.created).toLocaleDateString(t('de-CH', 'en-GB'))} · #{o.id.slice(-8)}
          </small>
          <h2>{seller ? d.address.name : o.creator}</h2>
        </div>
        <strong className="shop-badge">
          {d.pickup && o.status === 'ready' ? t('Abholbereit', 'Ready for pickup') : stage(o.status)}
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
                  l.days ? l.days + t(' Tage Herstellung', ' production days') : '',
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
                      {t('Foto herunterladen', 'Download photo')}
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
              {t('Mitgliederrabatt enthalten', 'Includes member discount')} · {money(d.discount)}
            </small>
          )}
          <p className="shop-row">
            <strong>{t('Gesamt', 'Total')}</strong>
            <strong>{money(o.total)}</strong>
          </p>
          {d.note && <p>{d.note}</p>}
        </section>
        <div>
          <strong>{d.pickup ? t('Abholung', 'Pickup') : t('Lieferadresse', 'Shipping address')}</strong>
          {addr(d.address)}
          {d.billing && (
            <>
              <strong>{t('Rechnungsadresse', 'Billing address')}</strong>
              {addr(d.billing)}
            </>
          )}
          {!seller && (
            <p>
              <a href={'/nachricht/' + o.handle}>{t('Creator kontaktieren', 'Contact creator')}</a>
            </p>
          )}
          {!seller && d.lines.some((l) => !l.variant) && (
            <p>
              <a href="/bibliothek">{t('Downloads öffnen', 'Access downloads')}</a>
            </p>
          )}
          {o.email && <a href={'mailto:' + o.email}>{o.email}</a>}
          {!!o.tracking && (
            <p>
              {t('Sendungsnummer', 'Tracking number')} · {o.tracking}
            </p>
          )}
          {o.tracking_url && (
            <a href={o.tracking_url} target="_blank" rel="noreferrer">
              {t('Paket verfolgen', 'Track parcel')} ↗
            </a>
          )}
          {o.return_note && (
            <p>
              {t('Rückgabe', 'Return')} · {o.return_note}
            </p>
          )}
          {d.returns && <p>{d.returns}</p>}
        </div>
      </div>
      {seller ? (
        <div className="shop-form shop-hide-print">
          <div className="shop-row">
            <button
              className="btn small"
              onClick={() => {
                const el = document.getElementById(o.id)!;
                el.classList.add('shop-print');
                try {
                  window.print();
                } finally {
                  el.classList.remove('shop-print');
                }
              }}
            >
              {t('Lieferschein drucken / PDF', 'Packing slip / PDF')}
            </button>
            {o.label_url && (
              <a className="btn small" href={o.label_url} target="_blank" rel="noreferrer">
                {t('Versandetikett', 'Shipping label')} ↗
              </a>
            )}
            {o.fulfillment && (
              <small>
                {o.fulfillment === 'pending'
                  ? t('Auftrag beim Anbieter überprüfen', 'Check order with provider')
                  : o.fulfillment}
              </small>
            )}
          </div>
          {active && !d.pickup && !o.fulfillment && ['new', 'making', 'ready'].includes(o.status) && (
            <>
              {providers?.shippo && (
                <details>
                  <summary>Shippo · {t('Versandetikett', 'Shipping label')}</summary>
                  <div className="shop-grid">
                    {(['length', 'width', 'height', 'weight'] as const).map((k, i) => (
                      <Count
                        key={k}
                        title={
                          [
                            t('Länge', 'Length'),
                            t('Breite', 'Width'),
                            t('Höhe', 'Height'),
                            t('Gewicht', 'Weight'),
                          ][i] + (k === 'weight' ? ' (g)' : ' (cm)')
                        }
                        min={1}
                        value={size[k]}
                        set={(n) => {
                          resize({ ...size, [k]: n });
                          offer(undefined);
                        }}
                      />
                    ))}
                  </div>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      run(
                        async () =>
                          offer((await api<{ rates: Rate[] }>('POST', path + '/rates', size)).rates),
                        false,
                      )
                    }
                  >
                    {t('Inlandspreise bei Shippo abfragen', 'Get domestic rates from Shippo')}
                  </button>
                  {rates?.map((r) => (
                    <button key={r.object_id} className="btn" disabled={busy} onClick={() => fulfill(r)}>
                      {t('Kaufen', 'Buy')} · {r.provider} {r.servicelevel.name} · {r.amount} {r.currency}
                    </button>
                  ))}
                  {rates?.length === 0 && <p>{t('Kein Angebot', 'No rates')}</p>}
                </details>
              )}
              {providers?.printful && physical.every((l) => l.printful) && (
                <button className="btn" disabled={busy} onClick={() => fulfill()}>
                  {t('Printful-Entwurf erstellen', 'Create Printful draft')}
                </button>
              )}
            </>
          )}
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
                Status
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
                  <Field
                    title={t('Sendungsnummer', 'Tracking number')}
                    max={100}
                    value={tracking}
                    set={track}
                  />
                  <Field
                    type="url"
                    title={t('Sendungslink (HTTPS)', 'Tracking URL (HTTPS)')}
                    value={url}
                    set={link}
                    max={800}
                  />
                </>
              )}
              <button className="btn primary" disabled={busy}>
                {t('Aktualisieren', 'Update')}
              </button>
            </form>
          )}
          {active && o.payment && (
            <details>
              <summary>{t('Erstattung', 'Refund')}</summary>
              <Amount
                title={
                  t('Teilbetrag oder leer für Restbetrag', 'Partial amount or blank for remaining balance') +
                  ' · ' +
                  o.currency
                }
                value={refund}
                set={set}
              />
              <button
                className="btn"
                disabled={busy || refund === 0}
                onClick={() => {
                  if (
                    confirm(
                      t('Wirklich erstatten? ', 'Confirm refund? ') +
                        (refund ? money(refund) : t('Gesamter Restbetrag', 'Entire remaining balance')),
                    )
                  )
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
                {t('Erstatten', 'Refund')}
              </button>
            </details>
          )}
        </div>
      ) : (
        active &&
        ['sent', 'done'].includes(o.status) && (
          <details>
            <summary>{t('Rückgabe anfragen', 'Request return')}</summary>
            <Field title={t('Rückgabegrund', 'Reason')} value={note} max={500} set={write} />
            <button
              disabled={!note.trim() || busy}
              className="btn"
              onClick={() => run(() => api('POST', '/me/shipments/' + o.id + '/return', { note }))}
            >
              {t('Anfrage senden', 'Send request')}
            </button>
          </details>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
