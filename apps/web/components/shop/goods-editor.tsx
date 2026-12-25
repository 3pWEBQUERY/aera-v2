'use client';
import { useMessages } from '../i18n';
import type { Goods } from '@aera/core/shop';
import type { ProductErrors } from '@/lib/product-errors';
import { mediaPath } from '@/lib/images';
import { useArea } from '../area/area';
import type { useUpload } from '../use-upload';
import { Amount, Count, Field, Toggle } from './fields';
type Variant = Goods['variants'][number];
const variant = (name: string): Variant => ({
  id: crypto.randomUUID(),
  name,
  price: null,
  image: null,
  capacity: 1,
  warehouse: '',
  sku: '',
});
export const newGoods = (standard: string): Goods => ({
  mode: 'stock',
  materials: '',
  care: '',
  dimensions: '',
  grams: 100,
  days: 0,
  gallery: [],
  video: '',
  variants: [variant(standard)],
  options: [],
  release: null,
  members_only: false,
  discount: 0,
  early_hours: 0,
  sale: null,
  collection: '',
  posts: [],
});
export function GoodsEditor({
  g,
  errors,
  change,
  picture,
  available,
  warehouses,
}: {
  g: Goods;
  errors: ProductErrors;
  change: (v: Goods) => void;
  picture: ReturnType<typeof useUpload>;
  available?: number[];
  warehouses: boolean;
}) {
  const t = useMessages().shop,
    { data } = useArea(),
    currency = data.creator.default_currency;
  const set = (patch: Partial<Goods>) => change({ ...g, ...patch });
  const issue = (path: string) => errors['goods.' + path];
  const remove = t.remove;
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
      <div className="shop-grid">
        <label>
          <span className="product-required">{t.availability}</span>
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
                {[t.inStock, t.oneOfAKind, t.preOrder, t.madeToOrder][i]}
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
          title={t.productionDays}
          max={365}
          error={issue('days')}
          value={g.days}
          set={(days) => set({ days })}
        />
        <Count
          title={t.weightG}
          min={1}
          required
          error={issue('grams')}
          value={g.grams}
          set={(grams) => set({ grams })}
        />
        <Field
          title={t.dimensions}
          max={120}
          error={issue('dimensions')}
          value={g.dimensions}
          set={(dimensions) => set({ dimensions })}
        />
        <Field
          title={t.materials}
          max={800}
          error={issue('materials')}
          value={g.materials}
          set={(materials) => set({ materials })}
        />
        <Field
          title={t.careInstructions}
          max={800}
          error={issue('care')}
          value={g.care}
          set={(care) => set({ care })}
        />
      </div>
      <details>
        <summary>{t.galleryAndVideo}</summary>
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
            {t.addPhoto}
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
          title={t.youtubeVideoId}
          max={11}
          value={g.video}
          set={(video) => set({ video })}
        />
      </details>
      <strong>{t.variantsAndStock}</strong>
      <p className="sub">{g.mode === 'made' ? t.setHowManyPiecesYou : t.totalSupplyIncludesSoldPieces}</p>
      {g.variants.map((v, i) => {
        const patch = (p: Partial<Variant>) =>
          set({ variants: g.variants.map((a) => (v.id === a.id ? { ...v, ...p } : a)) });
        return (
          <div key={v.id} className="shop-box">
            {g.variants.length > 1 && (
              <strong>
                {t.variant} {i + 1}
              </strong>
            )}
            <div className="shop-grid">
              <Field
                title={t.colourSize}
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
                  (g.mode === 'made' ? t.concurrentOrders : t.totalSupply) +
                  (available?.[i] !== undefined ? ' · ' + available[i] + t.left : '')
                }
                max={g.mode === 'unique' ? 1 : 100000}
                required
                error={issue(`variants.${i}.capacity`)}
                value={v.capacity}
                set={(capacity) => patch({ capacity })}
              />
              <Amount
                title={t.overridePrice + ' · ' + currency}
                error={issue(`variants.${i}.price`)}
                value={v.price}
                set={(price) => patch({ price })}
              />
              {warehouses && (
                <Field
                  title={t.warehouse}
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
                {t.variantImage}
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
          onClick={() => set({ variants: [...g.variants, variant('')] })}
        >
          + {t.variant}
        </button>
      )}
      <details open={g.options.length > 0 || undefined}>
        <summary>{t.personalisation}</summary>
        {g.options.map((o, i) => {
          const patch = (p: Partial<typeof o>) =>
            set({ options: g.options.map((a) => (a.id === o.id ? { ...a, ...p } : a)) });
          return (
            <div className="shop-box" key={o.id}>
              <Field
                required
                error={issue(`options.${i}.label`)}
                title={t.question}
                value={o.label}
                set={(label) => patch({ label })}
              />
              <select
                aria-label={t.fieldType}
                value={o.kind}
                onChange={(e) => patch({ kind: e.target.value as typeof o.kind })}
              >
                {['text', 'choice', 'check', 'image'].map((k, i) => (
                  <option key={k} value={k}>
                    {['Text', t.choice, t.checkbox, t.image][i]}
                  </option>
                ))}
              </select>
              {o.kind === 'choice' && (
                <Field
                  required
                  error={issue(`options.${i}.choices`)}
                  max={2429}
                  title={t.commaSeparatedOptions}
                  value={o.choices.join(',')}
                  set={(s) => patch({ choices: s.split(',') })}
                />
              )}
              <Amount
                title={t.extraCharge + ' · ' + currency}
                error={issue(`options.${i}.extra`)}
                value={o.extra}
                set={(n) => patch({ extra: n ?? 0 })}
              />
              <Toggle title={t.required} value={o.required} set={(required) => patch({ required })} />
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
            + {t.field}
          </button>
        )}
      </details>
      <details>
        <summary>{t.collectionSaleAndMemberBenefits}</summary>
        <div className="shop-grid">
          <Field
            title={t.collection}
            max={60}
            error={issue('collection')}
            value={g.collection}
            set={(collection) => set({ collection })}
          />
          <Amount
            title={t.salePrice + ' · ' + currency}
            error={issue('sale')}
            value={g.sale}
            set={(sale) => set({ sale })}
          />
          <Field
            error={issue('release')}
            type="datetime-local"
            title={t.launchDate}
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
            title={t.earlyAccessHours}
            error={issue('early_hours')}
            value={g.early_hours}
            max={720}
            set={(early_hours) => set({ early_hours })}
          />
          <Count
            title={t.memberDiscountItem}
            error={issue('discount')}
            value={g.discount}
            max={90}
            set={(discount) => set({ discount })}
          />
        </div>
        <Toggle
          title={t.membersOnlyItem}
          value={g.members_only}
          set={(members_only) => set({ members_only })}
        />
        <label>
          {t.monthlyBoxWithShippingIncluded}
          <select
            aria-invalid={!!issue('box_tier')}
            aria-describedby={issue('box_tier') ? 'goods-box-error' : undefined}
            value={g.box_tier ?? ''}
            onChange={(e) => set({ box_tier: e.target.value || null })}
          >
            <option value="">{t.noTier}</option>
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
        {g.box_tier && !issue('box_tier') && <p className="sub">{t.payingMembersWhoOptIn}</p>}
      </details>
      {(data.posts.length > 0 || issue('posts')) && (
        <details>
          <summary>{t.showUnderPostsAndVideos}</summary>
          {issue('posts') && (
            <>
              <p tabIndex={-1} aria-invalid="true" className="err">
                {issue('posts')}
              </p>
              <button type="button" className="btn small" onClick={() => set({ posts: [] })}>
                {t.clearPostSelection}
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
