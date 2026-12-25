'use client';
import { useState } from 'react';
import type { Goods } from '@aera/core/shop';
import { api } from '@/lib/api';
import type { ProductErrors } from '@/lib/product-errors';
import { mediaPath } from '@/lib/images';
import { useArea } from '../area/area';
import type { useUpload } from '../use-upload';
import { Amount, Count, Field, Toggle, useSettings, useText } from './fields';
type Variant = Goods['variants'][number];
const variant = (): Variant => ({
  id: crypto.randomUUID(),
  name: 'Standard',
  price: null,
  image: null,
  capacity: 1,
  warehouse: '',
  sku: '',
});
export const newGoods = (): Goods => ({
  mode: 'stock',
  materials: '',
  care: '',
  dimensions: '',
  grams: 100,
  days: 0,
  gallery: [],
  video: '',
  variants: [variant()],
  options: [],
  release: null,
  members_only: false,
  discount: 0,
  early_hours: 0,
  sale: null,
  collection: '',
  posts: [],
});
type Import = {
  currency: string;
  items: {
    title: string;
    sku: string | null;
    inventoryQuantity: number | null;
    price: string;
    product: { title: string };
  }[];
};
export function GoodsEditor({
  g,
  errors,
  change,
  picture,
  available,
  onImport,
}: {
  g: Goods;
  errors: ProductErrors;
  change: (v: Goods) => void;
  picture: ReturnType<typeof useUpload>;
  available?: number[];
  onImport: (name: string, price: string) => void;
}) {
  const t = useText(),
    { data } = useArea(),
    currency = data.creator.default_currency,
    { value } = useSettings();
  const [catalog, setCatalog] = useState<Import>(),
    [error, fail] = useState(false);
  const set = (patch: Partial<Goods>) => change({ ...g, ...patch });
  const issue = (path: string) => errors['goods.' + path];
  const remove = t('Entfernen', 'Remove');
  const image = (id: string) => <img className="shop-thumb" src={mediaPath(id)} alt="" />;
  const selectImage = (done: (id: string) => void) => (
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      disabled={picture.busy}
      onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file && picture.valid(file)) {
          const m = await picture.upload(file);
          if (m) done(m.id);
        }
      }}
    />
  );
  return (
    <div className="shop-form">
      <a className="sub" href="/studio/versand" target="_blank" rel="noreferrer">
        {value?.config.rates.length
          ? t('Versand bearbeiten', 'Edit shipping')
          : t(
              'Vor dem Verkauf Versand oder Abholung einrichten',
              'Set up shipping or collection before selling',
            )}{' '}
        ↗
      </a>
      {value?.providers.shopify && (
        <>
          <button
            type="button"
            className="btn"
            onClick={() => api<Import>('GET', '/shop/import').then(setCatalog, () => fail(true))}
          >
            {t('Variante von Shopify übernehmen', 'Import Shopify variant')}
          </button>
          {error && <p role="alert">Shopify · {t('Verbindung prüfen', 'Check connection')}</p>}
          {catalog &&
            (catalog.currency !== currency ? (
              <p>{t('Währung weicht ab', 'Currency mismatch')}</p>
            ) : (
              <select
                aria-label="Shopify"
                defaultValue=""
                onChange={(e) => {
                  const i = catalog.items[Number(e.target.value)]!;
                  onImport(i.product.title.slice(0, 60), i.price);
                  set({
                    variants: [
                      {
                        ...variant(),
                        name: i.title,
                        capacity: Math.max(0, i.inventoryQuantity ?? 0),
                        sku: i.sku ?? '',
                      },
                    ],
                  });
                }}
              >
                <option disabled value="">
                  Shopify
                </option>
                {catalog.items.map((i, k) => (
                  <option key={k} value={k}>
                    {i.product.title} · {i.title}
                  </option>
                ))}
              </select>
            ))}
        </>
      )}
      <div className="shop-grid">
        <label>
          <span className="product-required">{t('Angebotsart', 'Availability')}</span>
          <select
            value={g.mode}
            required
            aria-invalid={!!issue('mode')}
            aria-describedby={issue('mode') ? 'goods-mode-error' : undefined}
            onChange={(e) => {
              const mode = e.target.value as Goods['mode'];
              set(mode === 'unique' ? { mode, variants: [{ ...g.variants[0]!, capacity: 1 }] } : { mode });
            }}
          >
            {(['stock', 'unique', 'preorder', 'made'] as const).map((m, i) => (
              <option key={m} value={m} disabled={m === 'unique' && g.variants.length > 1}>
                {
                  [
                    t('Auf Lager', 'In stock'),
                    t('Einzelstück', 'One of a kind'),
                    t('Vorbestellung', 'Pre-order'),
                    t('Auf Bestellung', 'Made to order'),
                  ][i]
                }
              </option>
            ))}
          </select>
          {issue('mode') && (
            <span className="err" id="goods-mode-error">
              {issue('mode')}
            </span>
          )}
        </label>
        <Count
          title={t('Herstellungszeit (Tage)', 'Production days')}
          max={365}
          error={issue('days')}
          value={g.days}
          set={(days) => set({ days })}
        />
        <Count
          title={t('Gewicht (g)', 'Weight (g)')}
          min={1}
          required
          error={issue('grams')}
          value={g.grams}
          set={(grams) => set({ grams })}
        />
        <Field
          title={t('Masse', 'Dimensions')}
          max={120}
          error={issue('dimensions')}
          value={g.dimensions}
          set={(dimensions) => set({ dimensions })}
        />
        <Field
          title={t('Materialien', 'Materials')}
          max={800}
          error={issue('materials')}
          value={g.materials}
          set={(materials) => set({ materials })}
        />
        <Field
          title={t('Pflegehinweise', 'Care instructions')}
          max={800}
          error={issue('care')}
          value={g.care}
          set={(care) => set({ care })}
        />
      </div>
      <details>
        <summary>{t('Galerie und Video', 'Gallery and video')}</summary>
        <div className="shop-row">
          {g.gallery.map((id) => (
            <button
              type="button"
              key={id}
              aria-label={remove}
              onClick={() => set({ gallery: g.gallery.filter((x) => x !== id) })}
            >
              {image(id)} ×
            </button>
          ))}
        </div>
        {g.gallery.length < 8 && (
          <label>
            {t('Foto hinzufügen', 'Add photo')}
            {selectImage((id) => set({ gallery: [...g.gallery, id] }))}
          </label>
        )}
        {issue('gallery') && (
          <p tabIndex={-1} aria-invalid="true" className="err">
            {issue('gallery')}
          </p>
        )}
        <Field
          error={issue('video')}
          title="YouTube Video ID"
          max={11}
          value={g.video}
          set={(video) => set({ video })}
        />
      </details>
      <strong>{t('Varianten und Bestand', 'Variants and stock')}</strong>
      <p className="sub">
        {g.mode === 'made'
          ? t(
              'Gib an, wie viele Stücke du gleichzeitig herstellen kannst.',
              'Set how many pieces you can make at a time.',
            )
          : t(
              'Die Gesamtmenge umfasst bereits verkaufte Stücke. Reservierungen zieht Ovateo automatisch ab.',
              'Total supply includes sold pieces. Reservations are deducted automatically.',
            )}
      </p>
      {g.variants.map((v, i) => {
        const patch = (p: Partial<Variant>) =>
          set({ variants: g.variants.map((a) => (v.id === a.id ? { ...v, ...p } : a)) });
        return (
          <div key={v.id} className="shop-box">
            {g.variants.length > 1 && (
              <strong>
                {t('Variante', 'Variant')} {i + 1}
              </strong>
            )}
            <div className="shop-grid">
              <Field
                title={t('Farbe / Grösse', 'Colour / size')}
                required
                error={issue(`variants.${i}.name`)}
                value={v.name}
                set={(name) => patch({ name })}
              />
              <Field
                title="SKU"
                max={60}
                error={issue(`variants.${i}.sku`)}
                value={v.sku}
                set={(sku) => patch({ sku })}
              />
              <Count
                title={
                  (g.mode === 'made'
                    ? t('Offene Plätze', 'Concurrent orders')
                    : t('Gesamtmenge', 'Total supply')) +
                  (available?.[i] !== undefined ? ' · ' + available[i] + t(' frei', ' left') : '')
                }
                max={g.mode === 'unique' ? 1 : 100000}
                required
                error={issue(`variants.${i}.capacity`)}
                value={v.capacity}
                set={(capacity) => patch({ capacity })}
              />
              <Amount
                title={t('Eigener Preis', 'Override price') + ' · ' + currency}
                error={issue(`variants.${i}.price`)}
                value={v.price}
                set={(price) => patch({ price })}
              />
              {value?.plan.warehouses && (
                <Field
                  title={t('Lagerort', 'Warehouse')}
                  max={60}
                  error={issue(`variants.${i}.warehouse`)}
                  value={v.warehouse}
                  set={(warehouse) => patch({ warehouse })}
                />
              )}
            </div>
            {v.image ? (
              <button className="shop-row" type="button" onClick={() => patch({ image: null })}>
                {image(v.image)} {remove}
              </button>
            ) : (
              <label>
                {t('Variantenbild', 'Variant image')}
                {selectImage((image) => patch({ image }))}
              </label>
            )}
            {issue(`variants.${i}.image`) && (
              <p tabIndex={-1} aria-invalid="true" className="err">
                {issue(`variants.${i}.image`)}
              </p>
            )}
            {g.variants.length > 1 && (
              <button
                type="button"
                className="btn small"
                onClick={() => set({ variants: g.variants.filter((a) => a.id !== v.id) })}
              >
                {remove}
              </button>
            )}
          </div>
        );
      })}
      {g.mode !== 'unique' && g.variants.length < 80 && (
        <button
          type="button"
          className="btn small"
          onClick={() => set({ variants: [...g.variants, { ...variant(), name: '' }] })}
        >
          + {t('Variante', 'Variant')}
        </button>
      )}
      <details open={g.options.length > 0 || undefined}>
        <summary>{t('Personalisierung', 'Personalisation')}</summary>
        {g.options.map((o, i) => {
          const patch = (p: Partial<typeof o>) =>
            set({ options: g.options.map((a) => (a.id === o.id ? { ...a, ...p } : a)) });
          return (
            <div className="shop-box" key={o.id}>
              <Field
                required
                error={issue(`options.${i}.label`)}
                title={t('Frage', 'Question')}
                value={o.label}
                set={(label) => patch({ label })}
              />
              <select
                aria-label={t('Feldtyp', 'Field type')}
                value={o.kind}
                onChange={(e) => patch({ kind: e.target.value as typeof o.kind })}
              >
                {['text', 'choice', 'check', 'image'].map((k, i) => (
                  <option key={k} value={k}>
                    {['Text', t('Auswahl', 'Choice'), t('Checkbox', 'Checkbox'), t('Bild', 'Image')][i]}
                  </option>
                ))}
              </select>
              {o.kind === 'choice' && (
                <Field
                  required
                  error={issue(`options.${i}.choices`)}
                  max={2429}
                  title={t('Optionen mit Komma trennen', 'Comma-separated options')}
                  value={o.choices.join(',')}
                  set={(s) => patch({ choices: s.split(',') })}
                />
              )}
              <Amount
                title={t('Aufpreis', 'Extra charge') + ' · ' + currency}
                error={issue(`options.${i}.extra`)}
                value={o.extra}
                set={(n) => patch({ extra: n ?? 0 })}
              />
              <Toggle
                title={t('Pflichtfeld', 'Required')}
                value={o.required}
                set={(required) => patch({ required })}
              />
              <button
                type="button"
                className="btn small"
                onClick={() => set({ options: g.options.filter((a) => a.id !== o.id) })}
              >
                {remove}
              </button>
            </div>
          );
        })}
        {g.options.length < 12 && (
          <button
            type="button"
            className="btn small"
            onClick={() =>
              set({
                options: [
                  ...g.options,
                  {
                    id: crypto.randomUUID(),
                    label: '',
                    kind: 'text',
                    required: false,
                    choices: [],
                    extra: 0,
                  },
                ],
              })
            }
          >
            + {t('Feld', 'Field')}
          </button>
        )}
      </details>
      <details>
        <summary>
          {t('Kollektion, Aktion und Mitgliedervorteile', 'Collection, sale and member benefits')}
        </summary>
        <div className="shop-grid">
          <Field
            title={t('Kollektion', 'Collection')}
            max={60}
            error={issue('collection')}
            value={g.collection}
            set={(collection) => set({ collection })}
          />
          <Amount
            title={t('Aktionspreis', 'Sale price') + ' · ' + currency}
            error={issue('sale')}
            value={g.sale}
            set={(sale) => set({ sale })}
          />
          <Field
            error={issue('release')}
            type="datetime-local"
            title={t('Verkaufsstart', 'Launch date')}
            value={
              g.release
                ? new Date(Date.parse(g.release) - new Date(g.release).getTimezoneOffset() * 60000)
                    .toISOString()
                    .slice(0, 16)
                : ''
            }
            set={(s) => set({ release: s ? new Date(s).toISOString() : null })}
          />
          <Count
            title={t('Vorabzugang (Stunden)', 'Early access (hours)')}
            error={issue('early_hours')}
            value={g.early_hours}
            max={720}
            set={(early_hours) => set({ early_hours })}
          />
          <Count
            title={t('Mitgliederrabatt (%)', 'Member discount (%)')}
            error={issue('discount')}
            value={g.discount}
            max={90}
            set={(discount) => set({ discount })}
          />
        </div>
        <Toggle
          title={t('Nur für Mitglieder', 'Members only')}
          value={g.members_only}
          set={(members_only) => set({ members_only })}
        />
        <label>
          {t('Monatspaket inklusive Versand für', 'Monthly box with shipping included for')}
          <select
            aria-invalid={!!issue('box_tier')}
            aria-describedby={issue('box_tier') ? 'goods-box-error' : undefined}
            value={g.box_tier ?? ''}
            onChange={(e) => set({ box_tier: e.target.value || null })}
          >
            <option value="">{t('Keine Stufe', 'No tier')}</option>
            {data.tiers
              .filter((x) => x.status === 'published')
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
        {issue('box_tier') && (
          <p id="goods-box-error" className="err">
            {issue('box_tier')}
          </p>
        )}
        {g.box_tier && !issue('box_tier') && (
          <p className="sub">
            {t(
              'Zahlende Mitglieder erhalten nach Anmeldung monatlich ein Stück auf deine Kosten. Nur für Produkte ohne Personalisierung und ohne Einzelstücke.',
              'Paying members who opt in get one piece every month at your expense. Excludes personalisation and unique items.',
            )}
          </p>
        )}
      </details>
      {(data.posts.length > 0 || issue('posts')) && (
        <details>
          <summary>{t('Unter Beiträgen und Videos zeigen', 'Show under posts and videos')}</summary>
          {issue('posts') && (
            <>
              <p tabIndex={-1} aria-invalid="true" className="err">
                {issue('posts')}
              </p>
              <button type="button" className="btn small" onClick={() => set({ posts: [] })}>
                {t('Beitragsauswahl aufheben', 'Clear post selection')}
              </button>
            </>
          )}
          {data.posts.map((p) => (
            <Toggle
              key={p.id}
              title={p.title}
              value={g.posts.includes(p.id)}
              set={(on) => set({ posts: on ? [...g.posts, p.id] : g.posts.filter((id) => id !== p.id) })}
            />
          ))}
        </details>
      )}
    </div>
  );
}
