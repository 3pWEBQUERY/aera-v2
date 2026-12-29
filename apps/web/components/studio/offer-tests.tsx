'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { OfferOption, OfferTest, OfferTestsData, Side } from '@/lib/offer-tests';
import { postTime } from '@/lib/post-time';
import type { Price } from '@/lib/types';
import type { Messages } from '@/messages';
import { offerTests } from '@/messages/offer-tests';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';
import styles from './offer-tests.module.css';

export function OfferTestsLink() {
  const { data } = useArea();
  const t = offerTests[useLocale()];
  if (data.user.team) return null;
  return (
    <Link className="btn small" href="/studio/angebote/tests">
      <Icon name="target" size={16} />
      {t.title}
    </Link>
  );
}

const sides = ['a', 'b'] as const;
function label(
  m: Messages,
  {
    billing_interval: period,
    amount_minor,
    currency,
  }: Pick<Price, 'amount_minor' | 'currency' | 'billing_interval'>,
) {
  return (
    formatPrice(amount_minor, currency) +
    ' ' +
    (period === 'once' ? m.site.once : period === 'year' ? m.checkout.per.year : m.page.month)
  );
}

function CreateTest({
  options,
  done,
  cancel,
}: {
  options: OfferOption[];
  done: () => void;
  cancel: () => void;
}) {
  const m = useMessages();
  const t = offerTests[useLocale()];
  const { error, pending, run } = useAction();
  const [first, setFirst] = useState(options[0]!);
  const [second, setSecond] = useState(options[0]!);
  const [duplicate, setDuplicate] = useState(false);
  const compatible = (x: OfferOption, y: OfferOption) =>
    x.kind === y.kind && x.price.currency === y.price.currency;
  return (
    <form
      className={'panel ' + styles.panel}
      onChange={() => setDuplicate(false)}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const value = (key: string) => String(form.get(key) ?? '').trim();
        const variant = (side: Side) => ({
          price_id: value(side + '-price'),
          title: value(side + '-title'),
          text: value(side + '-text'),
        });
        const a = variant('a'),
          b = variant('b');
        if (a.title === b.title && a.text === b.text && a.price_id === b.price_id) return setDuplicate(true);
        void run('start', async () => {
          await api('POST', '/offer-tests', { name: value('name'), a, b });
          done();
        });
      }}
    >
      <div className="field">
        <label htmlFor="test-name">{t.name}</label>
        <input id="test-name" name="name" maxLength={80} autoComplete="off" required pattern=".*\S.*" />
      </div>
      <div className={styles.pair}>
        {sides.map((side) => (
          <fieldset key={side} className={styles.side}>
            <legend>{side.toUpperCase()}</legend>
            <div className="field">
              <label htmlFor={side + '-price'}>{t.option}</label>
              <select
                id={side + '-price'}
                name={side + '-price'}
                value={(side === 'a' ? first : second).price.id}
                onChange={(event) => {
                  const choice = options.find((o) => o.price.id === event.target.value)!;
                  if (side === 'b') return setSecond(choice);
                  setFirst(choice);
                  if (!compatible(choice, second)) setSecond(choice);
                }}
              >
                {options
                  .filter((o) => side === 'a' || compatible(o, first))
                  .map((o) => (
                    <option key={o.price.id} value={o.price.id}>
                      {o.name} · {label(m, o.price)}
                    </option>
                  ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={side + '-title'}>{t.headline}</label>
              <input id={side + '-title'} name={side + '-title'} required maxLength={120} pattern=".*\S.*" />
            </div>
            <div className="field">
              <label htmlFor={side + '-text'}>{t.body}</label>
              <textarea id={side + '-text'} name={side + '-text'} rows={4} maxLength={1200} />
            </div>
          </fieldset>
        ))}
      </div>
      <p className={duplicate ? 'err' : 'sub'} role={duplicate ? 'alert' : undefined}>
        {t.distinct}
      </p>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className="btn primary" disabled={!!pending}>
          {t.start}
        </button>
        <button type="button" className="btn" disabled={!!pending} onClick={cancel}>
          {m.area.cancel}
        </button>
      </div>
    </form>
  );
}

function Result({ item, refresh }: { item: OfferTest; refresh: () => void }) {
  const m = useMessages();
  const locale = useLocale();
  const t = offerTests[locale];
  const { data, say } = useArea();
  const { pending, error, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  const enabled = !item.ended_at || !!item.winner;
  const available = item.winner ? item[item.winner].available : item.a.available && item.b.available;
  const status = enabled && !available ? t.unavailable : item.ended_at ? t.stopped : t.running;
  const end = (winner: Side | null) =>
    void run('end', async () => {
      await api('PATCH', '/offer-tests/' + item.id, { winner });
      setConfirm(false);
      refresh();
    });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  return (
    <section className={'panel ' + styles.panel} aria-labelledby={'test-' + item.id}>
      <header className={styles.row}>
        <div>
          <h2 id={'test-' + item.id}>{item.name}</h2>
          <small>
            {[item.created_at, item.ended_at]
              .map((at) => at && postTime(at, data.user.time_zone, locale))
              .filter(Boolean)
              .join(' – ')}
          </small>
        </div>
        <span className="tag">{status}</span>
      </header>
      <div className={styles.pair}>
        {sides.map((side) => {
          const result = item[side];
          const rate = result.visits ? result.buyers / result.visits : 0;
          return (
            <article key={side} className={styles.side} data-chosen={item.winner === side || undefined}>
              <div className={styles.row}>
                <strong>{side.toUpperCase()}</strong>
                {item.winner === side && result.available && <span className="tag">{t.chosen}</span>}
              </div>
              <div>
                <h3>{result.title}</h3>
                {result.text && <p className={styles.copy}>{result.text}</p>}
              </div>
              <p className="sub">
                {result.name} · {label(m, result)}
              </p>
              {!result.available && <small className="warn-text">{t.unavailable}</small>}
              <dl className={styles.numbers}>
                <div>
                  <dt>{t.visits}</dt>
                  <dd>{result.visits}</dd>
                </div>
                <div>
                  <dt>{t.buyers}</dt>
                  <dd>{result.buyers}</dd>
                </div>
                <div>
                  <dt>{t.rate}</dt>
                  <dd>{result.visits ? percent.format(rate) : '–'}</dd>
                </div>
                <div>
                  <dt>{t.revenue}</dt>
                  <dd>{formatPrice(result.revenue_minor, result.currency)}</dd>
                </div>
              </dl>
              <div className={styles.track} aria-hidden="true">
                <span style={{ width: rate * 100 + '%' }} />
              </div>
            </article>
          );
        })}
      </div>
      {enabled && (
        <div className={styles.row}>
          {available && (
            <a className={styles.address} href={item.url} rel="noopener noreferrer" target="_blank">
              {item.url}
            </a>
          )}
          <div className={styles.actions}>
            {available && (
              <button
                className="btn small"
                type="button"
                onClick={() =>
                  navigator.clipboard.writeText(item.url).then(
                    () => say(m.area.copied),
                    () => say(m.area.copyFailed(item.url)),
                  )
                }
              >
                <Icon name="copy" size={16} />
                {m.area.copy}
              </button>
            )}
            {!confirm && (
              <button type="button" className="btn small" onClick={() => setConfirm(true)}>
                {item.ended_at ? t.disable : t.finish}
              </button>
            )}
          </div>
        </div>
      )}
      {confirm && (
        <div className={styles.side}>
          <p>{item.ended_at ? t.disable + '?' : t.confirm}</p>
          <div className={styles.actions}>
            {!item.ended_at &&
              sides.map(
                (side) =>
                  item[side].available && (
                    <button
                      className="btn small"
                      key={side}
                      type="button"
                      disabled={!!pending}
                      onClick={() => end(side)}
                    >
                      {t.keep} · {side.toUpperCase()}
                    </button>
                  ),
              )}
            <button type="button" className="btn small" disabled={!!pending} onClick={() => end(null)}>
              {t.disable}
            </button>
            <button
              type="button"
              className="btn small"
              disabled={!!pending}
              onClick={() => setConfirm(false)}
            >
              {m.area.cancel}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function OfferTests({ first }: { first: OfferTestsData }) {
  const m = useMessages();
  const t = offerTests[useLocale()];
  const [{ items, options, live }, setData] = useState(first);
  const [create, setCreate] = useState(!first.items.length);
  const { error, pending, run } = useAction();
  const refresh = () =>
    void run('refresh', async () => setData(await api<OfferTestsData>('GET', '/offer-tests')));
  return (
    <Shell view="offers" title={t.title} back={{ href: '/studio/angebote', label: m.studio.offers }}>
      <div className={styles.tests}>
        <div className={styles.row}>
          <div className={styles.intro}>
            {!live && <span className="tag warn">{t.practice}</span>}
            <p>{t.intro}</p>
          </div>
          <div className={styles.actions}>
            <button type="button" className="btn small" disabled={!!pending} onClick={refresh}>
              {t.reload}
            </button>
            {!create && options.length > 0 && (
              <button type="button" className="btn primary" onClick={() => setCreate(true)}>
                <Icon name="plus" size={16} />
                {t.start}
              </button>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="err">
            {error}
          </p>
        )}
        {!options.length && (
          <div className={'panel ' + styles.panel}>
            <p>{t.empty}</p>
            <Link className="btn" href="/studio/angebote">
              {m.studio.offers}
            </Link>
          </div>
        )}
        {create && options.length > 0 && (
          <CreateTest
            key={options.map((o) => o.price.id).join()}
            options={options}
            cancel={() => setCreate(false)}
            done={() => {
              setCreate(false);
              refresh();
            }}
          />
        )}
        {!!items.length && <p className="sub">{t.note}</p>}
        {items.map((item) => (
          <Result key={item.id} item={item} refresh={refresh} />
        ))}
      </div>
    </Shell>
  );
}
