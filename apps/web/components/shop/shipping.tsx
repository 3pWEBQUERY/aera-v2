'use client';
import { useMessages } from '../i18n';
import { useState } from 'react';
import { shopConfig, type ShopConfig } from '@aera/core/shop';
import { api } from '@/lib/api';
import { priceHint } from '@/lib/product-errors';
import { useArea } from '../area/area';
import { AddressFields, Amount, Field, Toggle, blankAddress, useSettings, type Settings } from './fields';
export function Shipping() {
  const { value, error } = useSettings(),
    t = useMessages().shop;
  return value ? <Editor settings={value} /> : <p role="status">{error ? t.couldNotLoad : '…'}</p>;
}
// Bei neuen Profilen entscheidet der Verkäufer ausdrücklich, ob der Versand kostenlos ist.
type Profile = Omit<ShopConfig['rates'][number], 'price'> & { price: number | null };
type ShippingForm = Omit<ShopConfig, 'rates'> & { rates: Profile[] };

function Editor({ settings }: { settings: Settings }) {
  const { data } = useArea(),
    currency = data.creator.default_currency,
    t = useMessages().shop;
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
  const other = t.freeFrom + ' · ' + currency;
  return (
    <div className="shop-layout">
      <form
        className="shop-form shipping-setup"
        onSubmit={async (e) => {
          e.preventDefault();
          setSubmitted(true);
          if (!cfg.rates.length && !savedProfiles) return say(t.addAShippingProfileFirst);
          if (!validation.success) {
            const form = e.currentTarget;
            requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
            return say(t.correctTheHighlightedFields);
          }
          wait(true);
          try {
            await api('PUT', '/shop/settings', validation.data);
            setSaved(cfg);
            setSubmitted(false);
            say(t.shippingSaved);
          } catch {
            say(t.couldNotSave);
          } finally {
            wait(false);
          }
        }}
      >
        <section className="shop-box">
          <h2>{t.deliveryAndPickup}</h2>
          <p className="sub">{t.chooseYourDestinationsRatesAnd}</p>
          {!savedProfiles && !cfg.rates.length && <p>{t.saveAProfileFirstTo}</p>}
          {cfg.rates.length > 0 && (
            <p className="sub">
              <span className="required-mark" aria-hidden="true">
                *
              </span>{' '}
              {t.requiredField}
            </p>
          )}
          {!cfg.rates.length && savedProfiles > 0 && (
            <p className="notice" role="alert">
              {t.savingWithoutAProfilePauses}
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
                    {r.name || t.shippingProfile} · {i + 1}
                  </h3>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => update({ rates: cfg.rates.filter((a) => a.id !== r.id) })}
                  >
                    {t.remove}
                  </button>
                </div>
                <div className="shop-grid">
                  <Field
                    title={t.name}
                    error={invalid('name') ? t.nameThisShippingProfile : undefined}
                    value={r.name}
                    required
                    set={(name) => patch({ name })}
                  />
                  <label>
                    {t.method}
                    <select
                      value={r.pickup ? 'pickup' : r.express ? 'express' : 'post'}
                      onChange={(e) =>
                        patch({
                          pickup: e.target.value === 'pickup',
                          express: e.target.value === 'express',
                        })
                      }
                    >
                      <option value="post">{t.standard}</option>
                      <option value="express">{t.express}</option>
                      <option value="pickup">{t.pickup}</option>
                    </select>
                  </label>
                  <Field
                    title={t.countryCodesCHDEAT}
                    error={invalid('countries') ? t.enterTwoLetterCountryCodes : undefined}
                    value={r.countries.join(',')}
                    required
                    max={300}
                    set={(s) => patch({ countries: s.toUpperCase().replaceAll(' ', '').split(',') })}
                  />
                  <Field
                    title={r.pickup ? t.readyForPickupIn : t.deliveryEstimate}
                    error={invalid('days') ? t.enterATimeFrameE : undefined}
                    value={r.days}
                    set={(days) => patch({ days })}
                    required
                  />
                  {!r.pickup && (
                    <>
                      <Amount
                        title={t.flatRate + ' · ' + currency}
                        required
                        value={r.price}
                        error={invalid('price') ? t.enterTheFlatRateEnter : undefined}
                        set={(price) => patch({ price })}
                      />
                      <Amount
                        title={t.perStartedKg + ' · ' + currency}
                        error={invalid('per_kg') ? t.checkTheChargePerKg : undefined}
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
                {!r.pickup && <p className="sub">{t.theFlatRateAppliesPer}</p>}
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
              + {t.shippingProfile}
            </button>
          )}
          {cfg.rates.some((r) => r.pickup) && (
            <Field
              required
              title={t.publicPickupLocationAndHours}
              error={errors.has('pickup_info') ? t.enterThePickupLocationAnd : undefined}
              value={cfg.pickup_info}
              max={300}
              set={(pickup_info) => update({ pickup_info })}
            />
          )}
          <Toggle
            title={t.freeShippingForMembers}
            value={cfg.member_free}
            set={(member_free) => update({ member_free })}
          />
        </section>
        <section className="shop-box">
          <h2>{t.senderAndReturns}</h2>
          <Toggle
            title={t.saveSenderForPrintingAddress}
            value={!!cfg.origin}
            set={(on) => update({ origin: on ? blankAddress() : null })}
          />
          {cfg.origin && (
            <>
              <p className="sub">{t.printAddressLabelsUnderOrders}</p>
              <AddressFields value={cfg.origin} set={(origin) => update({ origin })} />
              {[...errors].some((key) => key.startsWith('origin.')) && (
                <p tabIndex={-1} aria-invalid="true" className="err">
                  {t.checkTheSenderSName}
                </p>
              )}
            </>
          )}
          <label>
            {t.returnAddressAndInstructions}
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
            {t.saveShipping}
          </button>
          <p role="status">{message}</p>
        </div>
      </form>
      <aside className="shop-form">
        <section className="shop-box">
          <h2>{t.shippingStatus}</h2>
          <div className="shop-row" role="status">
            <strong className="shop-badge">{savedProfiles ? t.readyItem : t.notSetUp}</strong>
            {saved !== cfg && <small>{t.unsavedChanges}</small>}
          </div>
          <p className="sub">{savedProfiles ? t.youCanAddPhysicalProducts : t.saveAShippingOrPickup}</p>
          {savedProfiles > 0 && saved === cfg && (
            <a className="btn small" href="/studio/angebote">
              {t.goToOffers} ↗
            </a>
          )}
        </section>
        {data.products.some((p) => p.goods) && (
          <section className="shop-box">
            <h2>{t.inventory}</h2>
            {data.products
              .filter((p) => p.goods)
              .map((p) => (
                <div key={p.id}>
                  <strong>{p.name}</strong>
                  {p.goods?.variants.map((v, i) => (
                    <div key={v.id} className="shop-row">
                      <span>{[v.sku, v.name, v.warehouse].filter(Boolean).join(' · ')}</span>
                      <small>
                        {p.available?.[i]} {t.leftItem}
                        {settings.plan.variantSales &&
                          ' · ' +
                            (settings.sold.find((s) => s.product === p.id && s.variant === v.id)?.qty ?? 0) +
                            ' ' +
                            t.sold}
                      </small>
                    </div>
                  ))}
                </div>
              ))}
            <a href="/studio/angebote">{t.manageProducts} ↗</a>
          </section>
        )}
      </aside>
    </div>
  );
}
