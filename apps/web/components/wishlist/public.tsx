'use client';
import { useState } from 'react';
import { WISH_MIN, wishFee, wishFits, wishTotal } from '@aera/core/goals';
import type { ContentLayout } from '@aera/core/website';
import { api, ApiError } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import type { Wish, Wishlist } from '@/lib/types';
import { useCheckout } from '../checkout/context';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { ContentList } from '../website/content';
import s from './wishlist.module.css';

export function WishImage({ wish }: { wish: Wish }) {
  return (
    <div className={s.image}>
      {wish.image ? (
        <img loading="lazy" alt={wish.image.alt ?? ''} src={imagePath(wish.image)} />
      ) : (
        <Icon name="gift" size={42} />
      )}
    </div>
  );
}
export function ShareWish({ url, title }: { url: string; title: string }) {
  const { wishes: t } = useMessages();
  const [status, set] = useState<'ready' | 'ok' | 'fallback'>('ready');
  return (
    <>
      <button
        className={s.share}
        type="button"
        aria-label={t.copy + ' · ' + title}
        title={t.copy}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            set('ok');
            setTimeout(() => set('ready'), 2400);
          } catch {
            set('fallback');
          }
        }}
      >
        <Icon name={status === 'ok' ? 'ok' : 'link'} size={18} />
        <span className="vh" role="status">
          {status === 'ok' ? t.copied : ''}
        </span>
      </button>
      {status === 'fallback' && (
        <input aria-label={t.copy} value={url} onFocus={(e) => e.target.select()} readOnly />
      )}
    </>
  );
}
const wishAnchor = (id: string, prefix: string) => prefix + 'wunsch-' + id;
export const linkToWish = (url: string, id?: string, anchorPrefix = '') =>
  url.split('#')[0] + '#' + (id ? wishAnchor(id, anchorPrefix) : 'abschnitt-wishlist');
export const birthdayLabel = (day: string | null) => (day ? day.split('-').reverse().join('.') + '.' : '');

function Suggest({ creatorId, close }: { creatorId: string; close: () => void }) {
  const { wishes: t, area } = useMessages();
  const [state, set] = useState('');
  return (
    <Dialog title={t.suggest} onClose={close}>
      {state === 'ok' ? (
        <>
          <p role="status">{t.sent}</p>
          <button className="btn" type="button" onClick={close}>
            {area.close}
          </button>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            set('busy');
            try {
              await api('POST', '/wishlist/suggest', {
                creator_id: creatorId,
                title: data.get('title'),
                url: data.get('url') || null,
              });
              set('ok');
            } catch (error) {
              set(error instanceof ApiError && error.status === 401 ? t.login : t.error);
            }
          }}
        >
          <label className="field">
            {t.product}
            <input name="title" required maxLength={80} />
          </label>
          <label className="field">
            {t.url}
            <input type="url" pattern="https://.*" name="url" placeholder="https://" maxLength={1600} />
          </label>
          {state && state !== 'busy' && <p role="alert">{state}</p>}
          <div className="actions">
            <button className="btn" type="button" onClick={close}>
              {area.cancel}
            </button>
            <button disabled={state === 'busy'} className="btn primary">
              {t.suggest}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function Fund({ wish, close }: { wish: Wish; close: () => void }) {
  const buy = useCheckout();
  const { wishes: t, area } = useMessages();
  const rest = wish.target_minor - wish.raised_minor - wish.reserved_minor;
  const [input, set] = useState(priceText(rest));
  const amount = parsePrice(input) ?? 0;
  const valid = wishFits(amount, rest, wish.collective);
  const price = (n: number) => formatPrice(n, wish.currency);
  return (
    <Dialog title={wish.title} onClose={close}>
      <small>{t.test}</small>
      <p>{t.info}</p>
      <div className="between">
        <span>{t.left}</span>
        <strong>{price(rest)}</strong>
      </div>
      {wish.collective && rest >= WISH_MIN * 2 && (
        <>
          <label className="field">
            {t.part} ({wish.currency})
            <input inputMode="decimal" value={input} onChange={(e) => set(e.target.value)} maxLength={8} />
          </label>
          <div className={s.row}>
            {[...new Set([1000, 2500, 5000, rest])]
              .filter((n) => wishFits(n, rest, true))
              .map((n) => (
                <button className="btn small" key={n} type="button" onClick={() => set(priceText(n))}>
                  {price(n)}
                </button>
              ))}
          </div>
          <small>{t.min}</small>
        </>
      )}
      {valid && (
        <>
          <div className="between">
            <span>{t.amount}</span>
            <b>{price(amount)}</b>
          </div>
          <div className="between">
            <span>{t.fee}</span>
            <b>{price(wishTotal(amount) - amount)}</b>
          </div>
        </>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={close}>
          {area.cancel}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!valid || !buy}
          onClick={() => {
            close();
            buy?.({ kind: 'wish', id: wish.id, currency: wish.currency, amount_minor: amount });
          }}
        >
          {t.fund}
          {valid ? ' · ' + price(wishTotal(amount)) : ''}
        </button>
      </div>
    </Dialog>
  );
}

export function PublicWishlist({
  list,
  creatorId,
  url,
  preview,
  layout,
  limit,
  anchorPrefix = '',
  label,
}: {
  list: Wishlist;
  creatorId: string;
  url: string;
  preview?: boolean;
  layout?: ContentLayout;
  limit?: number;
  anchorPrefix?: string;
  label?: string;
}) {
  const { wishes: t, goals } = useMessages();
  const [birthday, setBirthday] = useState(false);
  const [active, setActive] = useState<Wish | 'suggest' | null>(null);
  const buy = useCheckout();
  if (!list.enabled) return null;
  // Der Filter arbeitet innerhalb der Auswahl, damit alle geteilten Wünsche direkt erreichbar bleiben.
  const items = list.items.slice(0, limit);
  const hasBirthday = items.some((w) => w.birthday);
  const onlyBirthdays = hasBirthday && birthday;
  const canFund = buy && !preview && list.mode === 'test';
  const suggest = list.suggestions && !preview && (
    <>
      <button type="button" className="bbtn line" onClick={() => setActive('suggest')}>
        <Icon name="plus" size={16} />
        {t.suggest}
      </button>
      {active === 'suggest' && <Suggest creatorId={creatorId} close={() => setActive(null)} />}
    </>
  );
  if (!items.length) {
    if (preview) return <p className={s.empty}>{t.empty}</p>;
    return suggest ? <div className={s.public}>{suggest}</div> : null;
  }
  return (
    <div className={s.public}>
      <div className={s.heading}>
        <p>{t.info}</p>
        {suggest}
      </div>
      <div className={s.heading}>
        {hasBirthday && (
          <div className={s.filters}>
            <button type="button" aria-pressed={!birthday} onClick={() => setBirthday(false)}>
              {t.all}
            </button>
            <button type="button" aria-pressed={birthday} onClick={() => setBirthday(true)}>
              {t.birthday} {birthdayLabel(list.birthday)}
            </button>
          </div>
        )}
        <small>{list.mode === 'test' ? t.test : t.off}</small>
      </div>
      <ContentList
        className={s.cards}
        label={label || t.title}
        layout={layout}
        key={layout?.view === 'slider' && onlyBirthdays ? 'birthday' : 'all'}
      >
        {items
          .filter((w) => !onlyBirthdays || w.birthday)
          .map((w) => {
            const rest = w.target_minor - w.raised_minor - w.reserved_minor;
            const price = (n: number) => formatPrice(n, w.currency);
            const done = w.raised_minor >= w.target_minor;
            return (
              <article key={w.id} id={wishAnchor(w.id, anchorPrefix)} className={s.card}>
                <WishImage wish={w} />
                <div className={s.body}>
                  <div className={s.heading}>
                    <h3>{w.title}</h3>
                    <ShareWish url={linkToWish(url, w.id, anchorPrefix)} title={w.title} />
                  </div>
                  {w.description && <p>{w.description}</p>}
                  {w.url && (
                    <a className={s.external} href={w.url} rel="nofollow noopener noreferrer" target="_blank">
                      {t.shop} ↗
                    </a>
                  )}
                  <div className={s.progress}>
                    {(w.collective || w.raised_minor > 0) && (
                      <>
                        <progress
                          value={Math.min(w.raised_minor, w.target_minor)}
                          max={w.target_minor}
                          aria-label={w.title}
                        />
                        <small>
                          {price(w.raised_minor)} {goals.of(price(w.target_minor))} ·{' '}
                          {goals.people(w.contributors)}
                        </small>
                      </>
                    )}
                    {w.reserved_minor > 0 && (
                      <small>
                        {t.pending} · {price(w.reserved_minor)}
                      </small>
                    )}
                    {rest > 0 && rest < WISH_MIN && <small>{t.min}</small>}
                    {!done && rest >= WISH_MIN && (
                      <>
                        <b>{price(wishTotal(rest))}</b>
                        <small>
                          {w.raised_minor || w.reserved_minor ? t.left : t.amount} {price(rest)} +{' '}
                          {price(wishFee(rest))} {t.fee}
                        </small>
                      </>
                    )}
                  </div>
                  {done ? (
                    <strong className={s.success}>
                      <Icon name="ok" size={17} />
                      {t.raised}
                    </strong>
                  ) : (
                    rest >= WISH_MIN &&
                    canFund && (
                      <button type="button" className="bbtn" onClick={() => setActive(w)}>
                        {w.collective ? t.part : t.fund}
                      </button>
                    )
                  )}
                </div>
              </article>
            );
          })}
      </ContentList>
      {active && active !== 'suggest' && canFund && <Fund wish={active} close={() => setActive(null)} />}
    </div>
  );
}
