'use client';

import { useState, useTransition } from 'react';
import { planText, planTotals, type SponsoringPackage } from '@aera/core/ecosystem';
import { sponsorPlan, type PlanSnapshot, type SponsorPlan } from '@aera/core/market';
import { CURRENCIES } from '@aera/core/onboarding';
import { api, ApiError } from '@/lib/api';
import { priceText, formatPrice } from '@/lib/money';
import { sponsorCopy } from '@/lib/sponsor-copy';
import { sponsorPrice } from '@/lib/sponsoring';
import { useLocale } from '../i18n';
import { useHydrated } from '../use-hydrated';
import s from './ecosystem.module.css';
import m from './market.module.css';
import c from './sponsor-center.module.css';

export function SponsorPlanEditor({
  snapshot,
  incoming,
  expired,
  items,
  catalogueUrl,
  de,
}: {
  snapshot: PlanSnapshot;
  incoming: SponsorPlan | null;
  expired: boolean;
  items: SponsoringPackage[];
  catalogueUrl: string;
  de: boolean;
}) {
  const locale = useLocale();
  const t = sponsorCopy(locale);
  const ready = useHydrated();
  const [current, setCurrent] = useState(snapshot);
  const [review, setReview] = useState(!!incoming || expired);
  const [pending, start] = useTransition();
  const [status, notify] = useState('');
  const [error, fail] = useState('');
  const initial = incoming ?? snapshot.plan;
  const [packages, setPackages] = useState(initial?.packages ?? []);
  const [parts, divide] = useState(
    String(
      incoming && !Object.keys(incoming.limits).length && snapshot.plan
        ? snapshot.plan.parts
        : (initial?.parts ?? 1),
    ),
  );
  const [currency, choose] = useState(initial?.currency ?? 'CHF');
  const [limits, setLimits] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries({ ...snapshot.plan?.limits, ...incoming?.limits }).map(([key, value]) => [
        key,
        priceText(value),
      ]),
    ),
  );
  const totals = planTotals(items.filter((i) => packages.some((p) => p.id === i.id)));
  const selection = new URL(catalogueUrl);
  selection.searchParams.set('waehrung', currency);
  selection.searchParams.set('sprache', locale);
  if (packages.length) selection.searchParams.set('plan', planText(packages));
  const limitsMinor = Object.fromEntries(
    CURRENCIES.flatMap((key) => (limits[key] ? [[key, sponsorPrice(limits[key]!)]] : [])),
  );
  const result = sponsorPlan.safeParse({ currency, parts: Number(parts), packages, limits: limitsMinor });
  function save(value: SponsorPlan | null) {
    if (pending || !ready) return;
    fail('');
    notify('');
    start(async () => {
      try {
        const saved = await api<PlanSnapshot>('POST', '/me/partnerships/plan', {
          revision: current.revision,
          plan: value,
        });
        setCurrent(saved);
        if (review) {
          history.replaceState(history.state, '', '/kooperationen?planung=1&sprache=' + locale);
          setReview(false);
        }
        if (!value) {
          setPackages([]);
          setLimits({});
          divide('1');
          choose('CHF');
        }
        notify(t(value ? 'saved' : 'deleted'));
      } catch (err) {
        fail(t(err instanceof ApiError && err.status === 409 ? 'stale' : 'failed'));
      }
    });
  }
  return (
    <section className={s.stack + ' ' + m.work}>
      <div className={s.row}>
        <a href="/kooperationen">← {de ? 'Meine Kampagnen' : 'My campaigns'}</a>
        <small>{t('private')}</small>
      </div>
      <div className={s.box}>
        <h2>{t('plan')}</h2>
        {review && expired && <p role="alert">{t('expired')}</p>}
        {review && incoming && <p>{t('review')}</p>}
        <form
          className={s.stack}
          onChange={() => notify('')}
          onSubmit={(e) => {
            e.preventDefault();
            if (result.success) save(result.data);
          }}
        >
          <div className={c.currencies}>
            {CURRENCIES.map((code) => {
              const cost = totals.find((x) => x.currency === code)?.amount_minor ?? 0;
              const limit = sponsorPrice(limits[code] ?? '');
              const balance = (limit ?? 0) - cost;
              return (
                <div className={c.money} key={code}>
                  <label className={s.field}>
                    {t('total')} · {code}
                    <input
                      disabled={pending}
                      autoComplete="off"
                      maxLength={16}
                      inputMode="decimal"
                      placeholder="0.00"
                      value={limits[code] ?? ''}
                      aria-invalid={!!limits[code] && !limit}
                      onChange={(e) => setLimits({ ...limits, [code]: e.target.value })}
                    />
                  </label>
                  <strong>{formatPrice(cost, code)}</strong>
                  {!!limit && (
                    <>
                      <progress
                        max={limit}
                        value={Math.min(limit, cost)}
                        aria-label={code + ' · ' + t('total')}
                      />
                      <small>
                        {t('balance')} · {formatPrice(balance, code)}
                      </small>
                      {balance > 0 && /^[1-9]\d?$/.test(parts) && (
                        <small>
                          {t('each')} · {formatPrice(Math.floor(balance / Number(parts)), code)}
                        </small>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <div className={s.actions}>
            <label className={s.field}>
              {t('currency')}
              <select
                disabled={pending}
                value={currency}
                onChange={(e) => choose(e.target.value as SponsorPlan['currency'])}
              >
                {CURRENCIES.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
            </label>
            <label className={s.field}>
              {t('parts')}
              <input
                required
                disabled={pending}
                type="number"
                min={1}
                max={99}
                value={parts}
                onChange={(e) => divide(e.target.value)}
              />
            </label>
          </div>
          {packages.map(({ id, currency }) => {
            const item = items.find((i) => i.id === id);
            return (
              <div key={id} className={s.row}>
                <span>
                  {item
                    ? '@' +
                      item.handle +
                      ' · ' +
                      item.title +
                      ' · ' +
                      formatPrice(item.amount_minor, currency)
                    : t('missing') + ' · ' + currency}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={pending}
                  onClick={() => {
                    notify('');
                    setPackages(packages.filter((p) => p.id !== id));
                  }}
                >
                  {t('remove')}
                </button>
              </div>
            );
          })}
          <div className={s.actions}>
            <button className="btn primary" disabled={!ready || !result.success || pending}>
              {t('save')}
            </button>
            <a className="btn" href={selection.href}>
              {t('packages')} ↗
            </a>
            {current.plan && (
              <button
                type="button"
                className="btn"
                disabled={!ready || pending}
                onClick={() => {
                  if (confirm(t('discard') + '?')) save(null);
                }}
              >
                {t('discard')}
              </button>
            )}
          </div>
          {error && (
            <p role="alert">
              {error} <a href="/kooperationen?planung=1">{t('reload')}</a>
            </p>
          )}
          <span role="status">{status}</span>
        </form>
      </div>
    </section>
  );
}
