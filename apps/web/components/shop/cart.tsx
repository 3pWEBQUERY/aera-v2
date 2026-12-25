'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { cartInput, unitPrice, postage, type CartItem, type PublicGoods } from '@aera/core/shop';
import type { ProductView, Price } from '@/lib/types';
import type { BuyItem } from '@/lib/buy-link';
import { mediaPath } from '@/lib/images';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { AddressFields, blankAddress, Toggle, useText } from './fields';

type Entry = {
  line: CartItem;
  currency: string;
  name: string;
  amount: number;
  grams: number;
  limit: number;
  shipping?: Pick<PublicGoods, 'rates' | 'pickup_info' | 'member_free' | 'member'>;
};
const Basket = createContext<{ elsewhere?: string; add: (e: Entry) => void; hasGoods: boolean } | null>(null);
export function BasketProvider({
  creator,
  elsewhere,
  buy,
  children,
}: {
  creator: { id: string; name: string };
  elsewhere?: string;
  buy: (item: BuyItem) => void;
  children: React.ReactNode;
}) {
  const key = 'ovateo-cart-' + creator.id,
    t = useText(),
    dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Entry[]>([]),
    [address, set] = useState(blankAddress),
    [billing, bill] = useState<typeof address | null>(null),
    [note, write] = useState(''),
    [method, choose] = useState(''),
    [error, fail] = useState('');
  const save = (next: Entry[]) => {
    setRows(next);
    fail('');
    try {
      if (next.length) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch {
      fail(t('Nur in diesem Fenster verfügbar.', 'Available in this window only.'));
    }
  };
  useEffect(() => {
    try {
      setRows(JSON.parse(sessionStorage.getItem(key) ?? '[]') as Entry[]);
    } catch {
      setRows([]);
    }
    const clear = () => {
      save([]);
      set(blankAddress());
      bill(null);
      write('');
    };
    window.addEventListener('ovateo-paid', clear);
    return () => window.removeEventListener('ovateo-paid', clear);
  }, [key]);
  const shipping = rows.find((r) => r.shipping)?.shipping;
  const add = (entry: Entry) => {
    if (rows.length >= 30) {
      fail(t('Maximal 30 Positionen', 'Up to 30 items'));
      dialog.current?.showModal();
      return;
    }
    const count = rows.reduce(
      (n, r) =>
        n + (r.line.product === entry.line.product && r.line.variant === entry.line.variant ? r.line.qty : 0),
      0,
    );
    if (count + entry.line.qty > entry.limit)
      fail(t('Bereits im Warenkorb oder Menge zu gross.', 'Already added or quantity too high.'));
    else save([...rows, entry]);
    dialog.current?.showModal();
  };
  const countries = [...new Set(shipping?.rates.flatMap((r) => r.countries) ?? [])];
  const country = countries.includes(address.country) ? address.country : (countries[0] ?? 'CH');
  const methods = shipping?.rates.filter((r) => r.countries.includes(country)) ?? [],
    rate = methods.find((r) => r.id === method) ?? methods[0];
  const currency = rows[0]?.currency ?? 'CHF',
    money = (n: number) => formatPrice(n, currency);
  const subtotal = rows.reduce((n, r) => n + r.line.qty * r.amount, 0),
    grams = rows.reduce((n, r) => n + r.line.qty * r.grams, 0);
  const cost = (r: (typeof methods)[number]) =>
    postage(r, grams, subtotal, !!shipping?.member && shipping.member_free);
  const title = t('Warenkorb', 'Cart');
  return (
    <Basket value={{ elsewhere, add, hasGoods: !!shipping }}>
      {children}
      {rows.length > 0 && (
        <button type="button" className="shop-basket" onClick={() => dialog.current?.showModal()}>
          {title} · {rows.reduce((n, r) => n + r.line.qty, 0)}
        </button>
      )}
      <dialog className="shop-dialog" ref={dialog} aria-label={title}>
        <form
          className="shop-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!rate) return;
            const result = cartInput.safeParse({
              kind: 'cart',
              lines: rows.map((r) => r.line),
              note,
              rate: rate.id,
              address: { ...address, country },
              billing,
            });
            if (!result.success)
              return fail(t('Bitte prüfe Adresse und Mengen.', 'Check address and quantities.'));
            if (new Blob([JSON.stringify(result.data)]).size > 230000)
              return fail(t('Zu viele Fotos für eine Bestellung.', 'Too many photos for one order.'));
            dialog.current?.close();
            buy({ kind: 'cart', currency, currencies: [currency], cart: result.data });
          }}
        >
          <div className="shop-row">
            <div>
              <small>{creator.name}</small>
              <h2>{title}</h2>
            </div>
            <button type="button" className="btn small" onClick={() => dialog.current?.close()}>
              {t('Weiter einkaufen', 'Keep shopping')}
            </button>
          </div>
          {rows.map((r, i) => (
            <div className="shop-row shop-line" key={i}>
              <strong>{r.name}</strong>
              {r.line.variant && (
                <input
                  aria-label={t('Menge', 'Quantity') + ' ' + r.name}
                  type="number"
                  min={1}
                  max={Math.min(99, r.limit)}
                  value={r.line.qty || ''}
                  required
                  onChange={(e) =>
                    save(
                      rows.map((a, j) =>
                        i === j ? { ...a, line: { ...a.line, qty: Number(e.target.value) } } : a,
                      ),
                    )
                  }
                />
              )}
              <span>{money(r.amount * r.line.qty)}</span>
              <button
                type="button"
                className="btn small"
                aria-label={t('Entfernen', 'Remove') + ' ' + r.name}
                onClick={() => {
                  save(rows.filter((_, j) => j !== i));
                  if (rows.length === 1) dialog.current?.close();
                }}
              >
                ×
              </button>
            </div>
          ))}
          {rate ? (
            <>
              <h3>{t('Adresse', 'Address')}</h3>
              <AddressFields value={{ ...address, country }} countries={countries} set={set} />
              <Toggle
                title={t('Abweichende Rechnungsadresse', 'Use separate billing address')}
                value={!!billing}
                set={(v) => bill(v ? blankAddress() : null)}
              />
              {billing && <AddressFields value={billing} set={bill} />}
              <label>
                {t('Lieferung', 'Delivery')}
                <select value={rate.id} onChange={(e) => choose(e.target.value)}>
                  {methods.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} · {r.days} · {money(cost(r))}
                    </option>
                  ))}
                </select>
              </label>
              {rate.pickup && <p>{shipping?.pickup_info}</p>}
              <label>
                {t('Nachricht zur Bestellung', 'Order note')}
                <textarea maxLength={500} value={note} onChange={(e) => write(e.target.value)} />
              </label>
              <div className="shop-row">
                <span>{t('Versand', 'Shipping')}</span>
                {money(cost(rate))}
              </div>
              <div className="shop-row">
                <strong>{t('Gesamt', 'Total')}</strong>
                <strong>{money(subtotal + cost(rate))}</strong>
              </div>
              <button className="btn primary">{t('Zur Kasse', 'Checkout')}</button>
            </>
          ) : (
            <p>
              {t(
                'Füge ein physisches Produkt hinzu. Downloads kannst du auch einzeln kaufen.',
                'Add a physical item or buy your download separately.',
              )}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
      </dialog>
    </Basket>
  );
}

export function AddDownload({ product, price }: { product: ProductView; price: Price }) {
  const cart = useContext(Basket),
    t = useText();
  return cart?.hasGoods ? (
    <button
      className="bbtn"
      onClick={() =>
        cart.add({
          name: product.name,
          currency: price.currency,
          amount: price.amount_minor,
          grams: 0,
          limit: 1,
          line: { product: product.id, variant: null, qty: 1, answers: {} },
        })
      }
    >
      {t('Zum Warenkorb hinzufügen', 'Add to cart')}
    </button>
  ) : null;
}
export function GoodsPrice({ product, currency }: { product: ProductView; currency: string }) {
  const g = product.goods!,
    t = useText(),
    base = product.prices.find((p) => p.currency === currency)?.amount_minor;
  if (!base) return null;
  const amounts = g.variants.map((v) => unitPrice(base, v.price, g.sale, g.member ? g.discount : 0, 0));
  return (
    <span>
      {g.collection && g.collection + ' · '}
      {new Set(amounts).size > 1 && t('ab ', 'from ')}
      {formatPrice(Math.min(...amounts), currency)}
    </span>
  );
}

async function photo(file: File) {
  if (file.size > 12000000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw Error();
  const img = await createImageBitmap(file),
    canvas = document.createElement('canvas'),
    scale = Math.min(1, 900 / Math.max(img.width, img.height));
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  for (const quality of [0.85, 0.65, 0.45, 0.25]) {
    const raw = canvas.toDataURL('image/jpeg', quality);
    if (raw.length < 102400) return raw;
  }
  throw Error();
}
export function GoodsBuy({
  product,
  currency,
  preview,
}: {
  product: ProductView;
  currency: string;
  preview?: boolean;
}) {
  const t = useText(),
    cart = useContext(Basket),
    g = product.goods!,
    base = product.prices.find((p) => p.currency === currency)?.amount_minor ?? 0;
  const [id, pick] = useState(g.variants.find((v) => v.left)?.id ?? g.variants[0]!.id),
    [qty, count] = useState(1),
    [answers, answer] = useState<Record<string, string>>({}),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [watched, watch] = useState(''),
    [remaining, tick] = useState(0);
  const v = g.variants.find((v) => v.id === id) ?? g.variants[0]!;
  const [ready, enable] = useState(false);
  useEffect(() => enable(true), []);
  const [zoom, view] = useState<string>(),
    modal = useRef<HTMLDialogElement>(null);
  const money = (n: number) => formatPrice(n, currency),
    extra = g.options.reduce((s, o) => s + (answers[o.id]?.trim() ? o.extra : 0), 0);
  const price = unitPrice(base, v.price, g.sale, g.member ? g.discount : 0, extra);
  useEffect(() => {
    if (!g.opens) return;
    const update = () => {
      const diff = Date.parse(g.opens!) - Date.now();
      if (diff <= 0) {
        location.reload();
        return;
      }
      tick(Math.ceil(diff / 1000));
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [g.opens]);
  const title = t('In den Warenkorb', 'Add to cart');
  const photos = [...(v.image ? [v.image] : []), ...g.gallery];
  return (
    <div className="shop-form">
      <form
        className="shop-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            !cart ||
            preview ||
            !v.left ||
            g.opens ||
            busy ||
            !g.rates.length ||
            (g.members_only && !g.member)
          )
            return;
          cart.add({
            name: product.name + ' · ' + v.name,
            currency,
            limit: v.left,
            amount: price,
            grams: g.grams,
            shipping: {
              rates: g.rates,
              member: g.member,
              member_free: g.member_free,
              pickup_info: g.pickup_info,
            },
            line: { product: product.id, variant: v.id, qty, answers },
          });
        }}
      >
        <fieldset disabled={!ready} className="shop-form shop-buy">
          <div className="shop-row">
            <strong className="shop-price">{money(price)}</strong>
            {price < (v.price ?? base) + extra && <s>{money((v.price ?? base) + extra)}</s>}
            <span>{g.collection}</span>
          </div>
          {photos.length > 0 && (
            <div className="shop-row">
              {photos.map((photo, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => {
                    view(photo);
                    modal.current?.showModal();
                  }}
                >
                  <img className="shop-thumb" src={mediaPath(photo)} alt={product.name + ' ' + (i + 1)} />
                </button>
              ))}
            </div>
          )}
          <dialog ref={modal} className="shop-dialog shop-photo">
            <button
              type="button"
              aria-label={t('Schliessen', 'Close')}
              onClick={() => modal.current?.close()}
            >
              ×{zoom && <img src={mediaPath(zoom)} alt={product.name} />}
            </button>
          </dialog>
          {g.video && (
            <a href={'https://www.youtube.com/watch?v=' + g.video} target="_blank" rel="noreferrer">
              {t('Produktvideo ansehen', 'Watch video')} ↗
            </a>
          )}
          {[g.materials, g.dimensions, g.care].some(Boolean) && (
            <dl>
              {[g.materials, g.dimensions, g.care].map(
                (x, i) =>
                  x && (
                    <div key={i}>
                      <dt>{[t('Material', 'Material'), t('Masse', 'Dimensions'), t('Pflege', 'Care')][i]}</dt>
                      <dd>{x}</dd>
                    </div>
                  ),
              )}
            </dl>
          )}
          {g.mode !== 'stock' && (
            <strong>
              {g.mode === 'made'
                ? t('Auf Bestellung', 'Made to order')
                : g.mode === 'unique'
                  ? t('Einzelstück', 'One of a kind')
                  : t('Vorbestellung', 'Pre-order')}
            </strong>
          )}
          {g.days > 0 && (
            <p>
              {t('Herstellung', 'Production')} · {g.days} {t('Tage', 'days')}
            </p>
          )}
          {g.discount > 0 && (
            <p>
              {t('Mitgliederrabatt', 'Member discount')} · {g.discount}%
            </p>
          )}
          <label>
            {t('Variante', 'Variant')}
            <select
              value={v.id}
              onChange={(e) => {
                pick(e.target.value);
                count(1);
              }}
            >
              {g.variants.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.left} {t('verfügbar', 'available')}
                </option>
              ))}
            </select>
          </label>
          {g.members_only && !g.member ? (
            <p>{t('Exklusiv für Mitglieder', 'Members only')}</p>
          ) : cart?.elsewhere ? (
            <a className="bbtn" href={cart.elsewhere + '/produkt/' + product.slug}>
              {t('Auf Ovateo bestellen', 'Order on Ovateo')}
            </a>
          ) : !v.left || g.opens ? (
            <>
              <p>
                {g.opens
                  ? t('Verkaufsstart in ', 'Available in ') +
                    Math.floor(remaining / 3600) +
                    'h ' +
                    Math.floor((remaining % 3600) / 60) +
                    'm ' +
                    (remaining % 60) +
                    's'
                  : t('Ausverkauft', 'Sold out')}
              </p>
              <button
                type="button"
                className="bbtn"
                disabled={preview || busy}
                onClick={async () => {
                  wait(true);
                  try {
                    await api('POST', '/shop/watch', {
                      product_id: product.id,
                      variant: v.id,
                      active: watched !== v.id,
                    });
                    watch(watched === v.id ? '' : v.id);
                    fail('');
                  } catch {
                    fail(t('Bitte melde dich zuerst bei Ovateo an.', 'Please sign in to Ovateo first.'));
                  } finally {
                    wait(false);
                  }
                }}
              >
                {watched === v.id
                  ? t('Benachrichtigung ausschalten', 'Cancel notification')
                  : t('Bei Verfügbarkeit benachrichtigen', 'Notify me')}
              </button>
            </>
          ) : !g.rates.length ? (
            <p>{t('Derzeit keine Lieferung möglich', 'Delivery currently unavailable')}</p>
          ) : (
            <>
              {g.options.map((o) => {
                const value = answers[o.id] ?? '',
                  set = (v: string) => answer((prev) => ({ ...prev, [o.id]: v })),
                  label = o.label + (o.extra ? ' + ' + money(o.extra) : '') + (o.required ? ' *' : '');
                return (
                  <label key={o.id} className={o.kind === 'check' ? 'shop-toggle' : ''}>
                    {label}
                    {o.kind === 'check' ? (
                      <input
                        type="checkbox"
                        checked={!!value}
                        required={o.required}
                        onChange={(e) => set(e.target.checked ? 'yes' : '')}
                      />
                    ) : o.kind === 'choice' ? (
                      <select required={o.required} value={value} onChange={(e) => set(e.target.value)}>
                        <option value="">–</option>
                        {o.choices.map((x, i) => (
                          <option key={i}>{x}</option>
                        ))}
                      </select>
                    ) : o.kind === 'image' ? (
                      <input
                        required={o.required}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={busy}
                        onChange={async (e) => {
                          const input = e.target,
                            file = input.files?.[0];
                          set('');
                          if (!file) return;
                          wait(true);
                          try {
                            set(await photo(file));
                            fail('');
                          } catch {
                            input.value = '';
                            fail(t('Bitte wähle ein kleineres Foto.', 'Choose a smaller photo.'));
                          } finally {
                            wait(false);
                          }
                        }}
                      />
                    ) : (
                      <input
                        value={value}
                        required={o.required}
                        maxLength={500}
                        onChange={(e) => set(e.target.value)}
                      />
                    )}
                  </label>
                );
              })}
              {v.left > 1 && (
                <label>
                  {t('Menge', 'Quantity')}
                  <input
                    type="number"
                    min={1}
                    max={Math.min(99, v.left)}
                    required
                    value={qty || ''}
                    onChange={(e) => count(Number(e.target.value))}
                  />
                </label>
              )}
              <button className="bbtn" disabled={!cart || preview || busy}>
                {title} · {money(qty * price)}
              </button>
              <small>{g.rates.map((r) => r.name + ' · ' + r.days).join(' / ')}</small>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </fieldset>
      </form>
      {g.box_name && cart && !cart.elsewhere && !preview && !!v.left && !g.opens && (
        <Box product={product} variant={v.id} />
      )}
    </div>
  );
}
function Box({ product, variant }: { product: ProductView; variant: string }) {
  const g = product.goods!,
    t = useText(),
    [address, set] = useState(blankAddress),
    [busy, wait] = useState(false),
    [feedback, say] = useState('');
  const rates = g.rates.filter((r) => !r.express && !r.pickup);
  const countries = [...new Set(rates.flatMap((r) => r.countries))];
  const country = countries.includes(address.country) ? address.country : countries[0];
  if (!country) return null;
  return (
    <details>
      <summary>
        {t('Monatspaket inklusive bei', 'Monthly box included in')} {g.box_name}
      </summary>
      <form
        className="shop-form"
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            await api('PUT', '/me/boxes', {
              product_id: product.id,
              tier_id: g.box_tier,
              variant,
              rate: rates.find((r) => r.countries.includes(country))!.id,
              destination: { ...address, country },
              confirm: true,
            });
            say(
              t(
                'Aktiviert. Verwalte dein Paket unter Bestellungen.',
                'Enabled. Manage your box under Orders.',
              ),
            );
          } catch {
            say(
              t(
                'Prüfe deine aktive, bezahlte Mitgliedschaft, die Lieferadresse und den Bestand.',
                'Check your active paid membership, shipping address and availability.',
              ),
            );
          } finally {
            wait(false);
          }
        }}
      >
        <p>
          {t(
            'Ein Stück der gewählten Variante pro Monat, solange deine bezahlte Mitgliedschaft läuft und Vorrat verfügbar ist. Versand inklusive. Unter Bestellungen jederzeit abbestellbar.',
            'One selected item per month with your paid membership while supplies last. Includes shipping. Cancel in Orders at any time.',
          )}
        </p>
        <AddressFields value={{ ...address, country }} countries={countries} set={set} />
        <button className="bbtn" disabled={busy}>
          {t('Monatspaket aktivieren', 'Enable monthly box')}
        </button>
        <p role="status">{feedback}</p>
      </form>
    </details>
  );
}
