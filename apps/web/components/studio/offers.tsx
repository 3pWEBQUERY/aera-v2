'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { Tier } from '@/lib/types';
import { CatalogMore, CatalogSearch, useCatalog } from '../area/catalog';
import { useArea } from '../area/area';
import { byPrice, monthlyPrice } from '../area/offers';
import { Blank } from '../area/sections';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { TierCard } from '../tier-card';
import { Benefits, TipAmounts } from '../page-parts';
import { useAction } from '../use-action';
import { Bundles } from './bundles';
import { DiscountFields, readDiscount } from './discount-fields';
import { OfferRow } from './offer-row';
import { OfferTestsLink } from './offer-tests';
import { Passes } from './passes';
import { Shell } from './shell';

/** Bis hierhin steht «Stufe anlegen» als Feld neben den Stufen, danach oben als Knopf. */
const TILE_UNTIL = 3;
/** So viele Spalten, dass keine Stufe allein in der letzten Reihe steht. */
const columnsFor = (cells: number) =>
  cells <= 4 ? Math.max(2, cells) : cells % 3 === 0 || cells === 5 ? 3 : 4;

function Tiers() {
  const { area: t, studio } = useMessages();
  const { data, open } = useArea();
  const list = useCatalog('/tiers', { items: data.tiers, next_cursor: data.tiersCursor });
  const tiers = [...list.items].sort(byPrice(data.creator.default_currency));
  const tile = !list.input && tiers.length <= TILE_UNTIL;
  const add = () => open({ kind: 'tier' });
  const label = (
    <>
      <Icon name="plus" size={tile ? 20 : 16} />
      {t.empty.tier[2]}
    </>
  );
  return (
    <section className="group" aria-labelledby="offers-tiers">
      <div className="between">
        <h2 id="offers-tiers">{studio.memberships}</h2>
        {!tile && (
          <button type="button" className="btn small" onClick={add}>
            {label}
          </button>
        )}
      </div>
      <CatalogSearch list={list} label={studio.memberships} />
      {tiers.length ? (
        <div className="tiers" data-columns={columnsFor(tiers.length + (tile ? 1 : 0))}>
          {tiers.map((tier) => (
            <StudioTier key={tier.id} tier={tier} />
          ))}
          {tile && (
            <button type="button" className="tier-add" onClick={add}>
              {label}
            </button>
          )}
        </div>
      ) : (
        !data.tiers.length && <Blank text={t.empty.tier} onClick={add} />
      )}
      <CatalogMore list={list} />
    </section>
  );
}

/** Die ganze Karte öffnet den Editor. */
function StudioTier({ tier }: { tier: Tier }) {
  const { area: t, page, studio } = useMessages();
  const { data, open } = useArea();
  const price = monthlyPrice(tier, data.creator.default_currency);
  const action = tier.benefits.length ? t.tierEdit : t.benefitsAdd;
  const facts = [
    tier.trial_days && studio.trialDays(tier.trial_days),
    tier.member_limit && studio.places(tier.member_limit),
  ].filter(Boolean);
  return (
    <TierCard className="tier opens-all" tier={tier}>
      <div className="tier-name">
        <h3>{tier.name}</h3>
        {tier.status === 'draft' && <span className="tag warn">{t.isDraft}</span>}
      </div>
      {price && (
        <p className="price-line">
          {formatPrice(price.amount_minor, price.currency)} <small>{page.month}</small>
        </p>
      )}
      {tier.benefits.length ? <Benefits list={tier.benefits} /> : <p className="todo">{t.benefitsMissing}</p>}
      {facts.length > 0 && <p className="sub">{facts.join(' · ')}</p>}
      <button
        type="button"
        className="opener"
        aria-label={`${tier.name}: ${action}`}
        onClick={() => open({ kind: 'tier', id: tier.id, tier })}
      >
        <Icon name="edit" size={16} />
        {action}
      </button>
    </TierCard>
  );
}

function Products() {
  const { area: t, studio } = useMessages();
  const { data, open } = useArea();
  const list = useCatalog('/products', { items: data.products, next_cursor: data.productsCursor });
  const add = () => open({ kind: 'product' });
  return (
    <section className="group" aria-labelledby="offers-products">
      <div className="between">
        <h2 id="offers-products">{studio.products}</h2>
        {data.products.length > 0 && (
          <button type="button" className="btn small" onClick={add}>
            <Icon name="plus" size={16} />
            {t.empty.product[2]}
          </button>
        )}
      </div>
      <CatalogSearch list={list} label={studio.products} />
      {list.items.length ? (
        <ul className="panel">
          {list.items.map((product) => {
            const { license_keys_left: keys, files, status } = product;
            const stock = product.available
              ? t.stock(product.available.reduce((a, b) => a + b, 0))
              : keys !== null
                ? t.keysLeft(keys)
                : files.length
                  ? t.files(files.length)
                  : t.noFiles;
            return (
              <OfferRow
                key={product.id}
                item={product}
                icon={product.goods ? 'shop' : keys === null ? 'file' : 'key'}
                action={t.productEdit}
                tag={status === 'published' ? null : status === 'blocked' ? t.suspended : t.isDraft}
                onClick={() => open({ kind: 'product', id: product.id, product })}
              >
                <small className={keys === 0 ? 'todo' : undefined}>{stock}</small>
              </OfferRow>
            );
          })}
        </ul>
      ) : (
        !data.products.length && <Blank text={t.empty.product} onClick={add} />
      )}
      <CatalogMore list={list} />
    </section>
  );
}

/** Trinkgeld gilt sofort, darum ein Schalter statt eines Formulars. */
function Tips({ first }: { first: boolean }) {
  const { area: t } = useMessages();
  const { say, refresh } = useArea();
  const { run, error } = useAction();
  const [on, setOn] = useState(first);
  const change = (enabled: boolean) =>
    run('tips', async () => {
      setOn(enabled);
      try {
        await api('PATCH', '/creators/me/features/tips', { enabled });
      } catch (err) {
        setOn(!enabled);
        throw err;
      }
      say(enabled ? t.tipsOnDone : t.tipsOffDone, enabled ? undefined : () => void change(true));
      refresh();
    });
  const [title, text] = t.tips;
  return (
    <section className="panel" aria-labelledby="offers-tips">
      <header className="tips-head">
        <span>
          <h2 id="offers-tips">{title}</h2>
          <p className="sub">{text}</p>
        </span>
        <input
          className="switch"
          type="checkbox"
          role="switch"
          aria-labelledby="offers-tips"
          checked={on}
          onChange={({ target }) => void change(target.checked)}
        />
      </header>
      {(on || error) && (
        <div className="inner">
          {on && <TipAmounts />}
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Rabatt für Mitglieder, denen es zu teuer wird (B-2). */
function RetentionDiscount() {
  const t = useMessages().studio.retention;
  const { data, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const saved = data.creator.retention_discount;
  return (
    <section className="panel" aria-labelledby="retention">
      <header>
        <h2 id="retention">{t.title}</h2>
        <p className="sub">{t.text}</p>
      </header>
      <form
        className="inner stack"
        onSubmit={(event) => {
          event.preventDefault();
          const retention_discount = readDiscount(new FormData(event.currentTarget));
          void run('save', async () => {
            await api('PATCH', '/creators/me', { retention_discount });
            say(retention_discount ? t.saved : t.off);
            refresh();
          });
        }}
      >
        <DiscountFields percent={saved?.percent ?? 0} months={saved?.months ?? 3} texts={t} />
        <p className="sub">{t.note}</p>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="btn" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </section>
  );
}

/** Oben die Stufen, darunter links alles zum Kaufen und rechts, was sich nur einstellen lässt. */
export function Offers() {
  const { studio: t } = useMessages();
  const { data, open } = useArea();
  const on = (key: string) => data.features.some((f) => f.key === key && f.enabled);
  const [memberships, shop, tips, courses] = ['memberships', 'shop', 'tips', 'courses'].map(on);
  const bundles = (shop && data.products.length > 0) || (courses && data.courses.length > 0);
  return (
    <Shell view="offers" actions={<OfferTestsLink />}>
      {!memberships && !shop && !tips && !courses && (
        <Blank text={t.offersOff} onClick={() => open({ kind: 'features' })} />
      )}
      <div className="offer-page">
        {memberships && <Tiers />}
        <div className="offer-split">
          {(shop || bundles) && (
            <div className="offer-lists">
              {shop && <Products />}
              {bundles && <Bundles />}
            </div>
          )}
          <div className="offer-side">
            <Tips first={Boolean(tips)} />
            {on('posts') && <Passes />}
            {memberships && data.tiers.length > 0 && <RetentionDiscount />}
          </div>
        </div>
      </div>
    </Shell>
  );
}
