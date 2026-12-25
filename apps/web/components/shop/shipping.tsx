'use client';
import { useState } from 'react';
import { shopConfig, type ShopConfig } from '@aera/core/shop';
import { api } from '@/lib/api';
import { priceHint } from '@/lib/product-errors';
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
// Bei neuen Profilen entscheidet der Verkäufer ausdrücklich, ob der Versand kostenlos ist.
type Profile = Omit<ShopConfig['rates'][number], 'price'> & { price: number | null };
type ShippingForm = Omit<ShopConfig, 'rates'> & { rates: Profile[] };

function Editor({ settings }: { settings: Settings }) {
  const { data } = useArea(),
    currency = data.creator.default_currency,
    t = useText();
  const [cfg, set] = useState<ShippingForm>(settings.config),
    [saved, setSaved] = useState<ShippingForm>(settings.config),
    [submitted, setSubmitted] = useState(false),
    [message, say] = useState(''),
    [pending, wait] = useState(false);
  const update = (patch: Partial<ShippingForm>) => {
    set({ ...cfg, ...patch });
    say('');
  };
  const savedProfiles = saved.rates.length;
  const validation = shopConfig.safeParse({
    ...cfg,
    rates: cfg.rates.map((r) => (r.pickup ? { ...r, price: 0, per_kg: 0, free_from: null } : r)),
    pickup_info: cfg.rates.some((r) => r.pickup) ? cfg.pickup_info : '',
  });
  const errors = new Set(
    submitted && !validation.success
      ? validation.error.issues.map(({ path }) => path.slice(0, 3).join('.'))
      : [],
  );
  const other = t('Kostenlos ab', 'Free from') + ' · ' + currency;
  return (
    <div className="shop-layout">
      <form
        className="shop-form shipping-setup"
        onSubmit={async (e) => {
          e.preventDefault();
          setSubmitted(true);
          if (!cfg.rates.length && !savedProfiles)
            return say(t('Füge zuerst ein Versandprofil hinzu.', 'Add a shipping profile first.'));
          if (!validation.success) {
            const form = e.currentTarget;
            requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
            return say(t('Korrigiere die markierten Angaben.', 'Correct the highlighted fields.'));
          }
          wait(true);
          try {
            await api('PUT', '/shop/settings', validation.data);
            setSaved(cfg);
            setSubmitted(false);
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
              'Du legst Lieferländer, Preise und Lieferzeiten selbst fest und organisierst den Versand. Für eine Abholung gibst du Ort und Zeiten an.',
              'Choose your destinations, rates and delivery times and arrange shipping yourself. For pickup, specify a location and opening hours.',
            )}
          </p>
          {!savedProfiles && !cfg.rates.length && (
            <p>
              {t(
                'Speichere zuerst ein Profil, um physische Produkte anzulegen.',
                'Save a profile first to create physical products.',
              )}
            </p>
          )}
          {cfg.rates.length > 0 && (
            <p className="sub">
              <span className="required-mark" aria-hidden="true">
                *
              </span>{' '}
              {t('Pflichtfeld', 'Required field')}
            </p>
          )}
          {!cfg.rates.length && savedProfiles > 0 && (
            <p className="notice" role="alert">
              {t(
                'Wenn du ohne Profil speicherst, pausiert der Verkauf physischer Produkte. Du kannst dann keine neuen Waren anlegen.',
                'Saving without a profile pauses physical sales and prevents adding new physical products.',
              )}
            </p>
          )}
          {cfg.rates.map((r, i) => {
            const invalid = (key: keyof Profile) => errors.has(`rates.${i}.${key}`);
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
                    error={
                      invalid('name')
                        ? t('Gib dem Profil einen Namen.', 'Name this shipping profile.')
                        : undefined
                    }
                    value={r.name}
                    required
                    set={(name) => patch({ name })}
                  />
                  <label>
                    {t('Versandart', 'Method')}
                    <select
                      value={r.pickup ? 'pickup' : r.express ? 'express' : 'post'}
                      onChange={(e) =>
                        patch({
                          pickup: e.target.value === 'pickup',
                          express: e.target.value === 'express',
                        })
                      }
                    >
                      <option value="post">Standard</option>
                      <option value="express">Express</option>
                      <option value="pickup">{t('Abholung', 'Pickup')}</option>
                    </select>
                  </label>
                  <Field
                    title={t('Ländercodes (CH, DE, AT)', 'Country codes (CH, DE, AT)')}
                    error={
                      invalid('countries')
                        ? t(
                            'Trage zweistellige Ländercodes mit Komma getrennt ein, z. B. CH, DE.',
                            'Enter two-letter country codes separated by commas, e.g. CH, DE.',
                          )
                        : undefined
                    }
                    value={r.countries.join(',')}
                    required
                    max={300}
                    set={(s) => patch({ countries: s.toUpperCase().replaceAll(' ', '').split(',') })}
                  />
                  <Field
                    title={
                      r.pickup
                        ? t('Abholbereit nach', 'Ready for pickup in')
                        : t('Lieferzeit', 'Delivery estimate')
                    }
                    error={
                      invalid('days')
                        ? t('Gib eine Dauer an, z. B. 2 bis 3 Tage.', 'Enter a time frame, e.g. 2 to 3 days.')
                        : undefined
                    }
                    value={r.days}
                    set={(days) => patch({ days })}
                    required
                  />
                  {!r.pickup && (
                    <>
                      <Amount
                        title={t('Grundpreis', 'Flat rate') + ' · ' + currency}
                        required
                        value={r.price}
                        error={
                          invalid('price')
                            ? t(
                                'Gib einen Grundpreis ein. Für Gratisversand trägst du 0 ein.',
                                'Enter the flat rate. Enter 0 for free shipping.',
                              )
                            : undefined
                        }
                        set={(price) => patch({ price })}
                      />
                      <Amount
                        title={t('Pro angebrochenem kg', 'Per started kg') + ' · ' + currency}
                        error={
                          invalid('per_kg')
                            ? t('Prüfe den Zuschlag pro kg.', 'Check the charge per kg.')
                            : undefined
                        }
                        value={r.per_kg}
                        set={(n) => patch({ per_kg: n ?? 0 })}
                      />
                      <Amount
                        title={other}
                        error={invalid('free_from') ? priceHint(currency, t) : undefined}
                        value={r.free_from}
                        set={(free_from) => patch({ free_from })}
                      />
                    </>
                  )}
                </div>
                {!r.pickup && (
                  <p className="sub">
                    {t(
                      'Der Grundpreis gilt pro Bestellung. Für kostenlosen Versand trägst du 0 ein und lässt den Zuschlag pro kg bei 0.',
                      'The flat rate applies per order. For free shipping, enter 0 and leave the charge per kg at 0.',
                    )}
                  </p>
                )}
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
                      countries: [],
                      name: '',
                      days: '',
                      price: null,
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
              error={
                errors.has('pickup_info')
                  ? t('Gib den Abholort und die Zeiten an.', 'Enter the pickup location and hours.')
                  : undefined
              }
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
            title={t(
              'Absender für selbst gedruckte Adressetiketten speichern',
              'Save sender for printing address labels',
            )}
            value={!!cfg.origin}
            set={(on) => update({ origin: on ? blankAddress() : null })}
          />
          {cfg.origin && (
            <>
              <p className="sub">
                {t(
                  'Unter «Bestellungen» kannst du Adressetiketten drucken. Das Porto kaufst du selbst.',
                  'Print address labels under Orders. Purchase postage separately.',
                )}
              </p>
              <AddressFields value={cfg.origin} set={(origin) => update({ origin })} />
              {[...errors].some((key) => key.startsWith('origin.')) && (
                <p tabIndex={-1} aria-invalid="true" className="err">
                  {t(
                    'Prüfe Name, Strasse, PLZ, Ort und den zweistelligen Ländercode des Absenders.',
                    'Check the sender’s name, street, postcode, city and two-letter country code.',
                  )}
                </p>
              )}
            </>
          )}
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
          <h2>{t('Versandstatus', 'Shipping status')}</h2>
          <div className="shop-row" role="status">
            <strong className="shop-badge">
              {savedProfiles ? t('Eingerichtet', 'Ready') : t('Noch nicht eingerichtet', 'Not set up')}
            </strong>
            {saved !== cfg && <small>{t('Ungespeicherte Änderungen', 'Unsaved changes')}</small>}
          </div>
          <p className="sub">
            {savedProfiles
              ? t(
                  'Du kannst physische Produkte anlegen. Käufer wählen beim Bestellen ein passendes Profil für ihr Land.',
                  'You can add physical products. Buyers select a matching profile for their country at checkout.',
                )
              : t(
                  'Speichere mindestens ein Versandprofil oder eine Abholung. Damit schaltest du physische Produkte im Studio frei.',
                  'Save a shipping or pickup profile to enable physical products in Studio.',
                )}
          </p>
          {savedProfiles > 0 && saved === cfg && (
            <a className="btn small" href="/studio/angebote">
              {t('Zu den Angeboten', 'Go to offers')} ↗
            </a>
          )}
        </section>
        {data.products.some((p) => p.goods) && (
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
                        {settings.plan.variantSales &&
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
        )}
      </aside>
    </div>
  );
}
