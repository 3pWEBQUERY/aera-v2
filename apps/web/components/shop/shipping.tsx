'use client';
import { useState } from 'react';
import { shopConfig, type ShopConfig } from '@aera/core/shop';
import { api } from '@/lib/api';
import { useArea } from '../area/area';
import {
  AddressFields,
  Amount,
  Field,
  Toggle,
  blankAddress,
  useSettings,
  useText,
  type Settings,
} from './fields';
export function Shipping() {
  const { value, error } = useSettings(),
    t = useText();
  return value ? (
    <Editor settings={value} />
  ) : (
    <p role="status">{error ? t('Laden fehlgeschlagen', 'Could not load') : '…'}</p>
  );
}
function Editor({ settings }: { settings: Settings }) {
  const { data } = useArea(),
    currency = data.creator.default_currency,
    t = useText();
  const [cfg, set] = useState(settings.config),
    [message, say] = useState(''),
    [pending, wait] = useState(false);
  const update = (patch: Partial<ShopConfig>) => {
    set({ ...cfg, ...patch });
    say('');
  };
  const other = t('Kostenlos ab', 'Free from') + ' · ' + currency;
  return (
    <div className="shop-layout">
      <form
        className="shop-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const result = shopConfig.safeParse(cfg);
          if (!result.success)
            return say(
              t(
                'Prüfe Länder, Preise und die Angaben zur Abholung.',
                'Check countries, prices and pickup details.',
              ),
            );
          wait(true);
          try {
            await api('PUT', '/shop/settings', result.data);
            say(t('Versand gespeichert', 'Shipping saved'));
          } catch {
            say(t('Speichern fehlgeschlagen', 'Could not save'));
          } finally {
            wait(false);
          }
        }}
      >
        <section className="shop-box">
          <h2>{t('Lieferung und Abholung', 'Delivery and pickup')}</h2>
          <p className="sub">
            {t(
              'Nur gelistete Länder können bestellen. Ohne Versandprofil bleibt der Verkauf pausiert. Prüfe vor dem Start Steuern, Rückgabe und Versandbedingungen für jedes Lieferland.',
              'Only listed countries can order. Without a profile, sales stay paused. Review taxes, returns and shipping terms for each destination before selling.',
            )}
          </p>
          {cfg.rates.map((r, i) => {
            const patch = (v: Partial<typeof r>) =>
              update({ rates: cfg.rates.map((a) => (a.id === r.id ? { ...a, ...v } : a)) });
            return (
              <div key={r.id} className="shop-box">
                <div className="shop-row">
                  <h3>
                    {r.name || t('Versandprofil', 'Shipping profile')} · {i + 1}
                  </h3>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => update({ rates: cfg.rates.filter((a) => a.id !== r.id) })}
                  >
                    {t('Entfernen', 'Remove')}
                  </button>
                </div>
                <div className="shop-grid">
                  <Field
                    title={t('Bezeichnung', 'Name')}
                    value={r.name}
                    required
                    set={(name) => patch({ name })}
                  />
                  <label>
                    {t('Versandart', 'Method')}
                    <select
                      value={r.pickup ? 'pickup' : r.express ? 'express' : 'post'}
                      onChange={(e) =>
                        patch({ pickup: e.target.value === 'pickup', express: e.target.value === 'express' })
                      }
                    >
                      <option value="post">Standard</option>
                      <option value="express">Express</option>
                      <option value="pickup">{t('Abholung', 'Pickup')}</option>
                    </select>
                  </label>
                  <Field
                    title={t('Ländercodes (CH, DE, AT)', 'Country codes (CH, DE, AT)')}
                    value={r.countries.join(',')}
                    required
                    max={300}
                    set={(s) => patch({ countries: s.toUpperCase().replaceAll(' ', '').split(',') })}
                  />
                  <Field
                    title={t('Lieferzeit', 'Delivery estimate')}
                    value={r.days}
                    set={(days) => patch({ days })}
                    required
                  />
                  {!r.pickup && (
                    <>
                      <Amount
                        title={t('Grundpreis', 'Flat rate') + ' · ' + currency}
                        value={r.price}
                        set={(n) => patch({ price: n ?? 0 })}
                      />
                      <Amount
                        title={t('Pro angebrochenem kg', 'Per started kg') + ' · ' + currency}
                        value={r.per_kg}
                        set={(n) => patch({ per_kg: n ?? 0 })}
                      />
                      <Amount title={other} value={r.free_from} set={(free_from) => patch({ free_from })} />
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {cfg.rates.length < 24 && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                update({
                  rates: [
                    ...cfg.rates,
                    {
                      id: crypto.randomUUID(),
                      countries: ['CH'],
                      name: 'Standard',
                      days: '',
                      price: 0,
                      per_kg: 0,
                      free_from: null,
                      pickup: false,
                      express: false,
                    },
                  ],
                })
              }
            >
              + {t('Versandprofil', 'Shipping profile')}
            </button>
          )}
          {cfg.rates.some((r) => r.pickup) && (
            <Field
              required
              title={t('Öffentlicher Abholort und Zeiten', 'Public pickup location and hours')}
              value={cfg.pickup_info}
              max={300}
              set={(pickup_info) => update({ pickup_info })}
            />
          )}
          <Toggle
            title={t('Gratisversand für Mitglieder', 'Free shipping for members')}
            value={cfg.member_free}
            set={(member_free) => update({ member_free })}
          />
        </section>
        <section className="shop-box">
          <h2>{t('Absender und Rückgabe', 'Sender and returns')}</h2>
          <Toggle
            title={t('Absender für Versandetiketten hinterlegen', 'Set sender for shipping labels')}
            value={!!cfg.origin}
            set={(on) => update({ origin: on ? blankAddress() : null })}
          />
          {cfg.origin && <AddressFields value={cfg.origin} set={(origin) => update({ origin })} />}
          <label>
            {t('Rücksendeadresse und Hinweise für Käufer', 'Return address and instructions')}
            <textarea
              rows={3}
              maxLength={400}
              value={cfg.returns}
              onChange={(e) => update({ returns: e.target.value })}
            />
          </label>
        </section>
        <div className="shop-row">
          <button className="btn primary" disabled={pending}>
            {t('Versand speichern', 'Save shipping')}
          </button>
          <p role="status">{message}</p>
        </div>
      </form>
      <aside className="shop-form">
        <section className="shop-box">
          <h2>{t('Verbindungen', 'Connections')}</h2>
          {Object.entries(settings.providers).map(([k, on]) => (
            <div className="shop-row" key={k}>
              <strong>{k === 'shippo' ? 'Shippo' : k === 'shopify' ? 'Shopify' : 'Printful'}</strong>
              <small>
                {on
                  ? t('Verbunden', 'Connected')
                  : k === 'shippo' && !settings.plan.labels
                    ? 'Pro'
                    : k === 'shopify' && !settings.plan.external
                      ? 'Business'
                      : t('Nicht verbunden', 'Not connected')}
              </small>
            </div>
          ))}
          <p className="sub">
            {t('Für eine Verbindung wende dich an den Support.', 'Contact support to set up a connection.')}
          </p>
        </section>
        <section className="shop-box">
          <h2>{t('Bestand', 'Inventory')}</h2>
          {data.products
            .filter((p) => p.goods)
            .map((p) => (
              <div key={p.id}>
                <strong>{p.name}</strong>
                {p.goods?.variants.map((v, i) => (
                  <div key={v.id} className="shop-row">
                    <span>{[v.sku, v.name, v.warehouse].filter(Boolean).join(' · ')}</span>
                    <small>
                      {p.available?.[i]} {t('frei', 'left')}
                      {settings.plan.labels &&
                        ' · ' +
                          (settings.sold.find((s) => s.product === p.id && s.variant === v.id)?.qty ?? 0) +
                          ' ' +
                          t('verkauft', 'sold')}
                    </small>
                  </div>
                ))}
              </div>
            ))}
          <a href="/studio/angebote">{t('Produkte bearbeiten', 'Manage products')} ↗</a>
        </section>
      </aside>
    </div>
  );
}
