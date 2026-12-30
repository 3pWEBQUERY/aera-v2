'use client';
import type { AiReport, AiSettings } from '@aera/core/ai';
import { standardPrices } from '@aera/core/ai-pricing';
import { formatLocale } from '@aera/core/translation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { AI_PERIODS, costFormat, currencies, summarizeAi, tokens } from '@/lib/admin-ai';
import { api, ApiError } from '@/lib/api';
import { postDate } from '@/lib/post-time';
import type { User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { BarChart } from '../studio/chart';
import { useNumbers } from '../studio/stats';
import { useAction } from '../use-action';
import { AdminShell } from './shell';
import styles from './ai.module.css';

export function AiAdmin({ user, report }: { user: User; report: AiReport }) {
  const {
    admin: { aiText: t },
  } = useMessages();
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const summary = summarizeAi(report);
  return (
    <AdminShell
      user={user}
      view="ai"
      action={
        <button
          className="btn small"
          type="button"
          aria-disabled={refreshing}
          onClick={() => !refreshing && startRefresh(() => router.refresh())}
        >
          <Icon name="repeat" />
          {refreshing ? t.loading : t.refresh}
        </button>
      }
    >
      {!report.keyConfigured || !report.catalogAvailable ? (
        <p className="notice" role="status">
          {report.keyConfigured ? t.errors.ai_catalog_unavailable : t.errors.ai_disabled}
        </p>
      ) : null}
      <div className={styles.features}>
        {report.settings.map((setting) => (
          <Settings
            key={setting.feature}
            setting={setting}
            report={report}
            count={summary.todayRequests[setting.feature]}
          />
        ))}
      </div>
      <Usage report={report} summary={summary} />
    </AdminShell>
  );
}

function Settings({ setting, report, count }: { setting: AiSettings; report: AiReport; count: number }) {
  const {
    admin: { aiText: t, active, cancel },
  } = useMessages();
  const router = useRouter();
  const { number } = useNumbers();
  const { run, pending, error, setError } = useAction();
  const [saved, setSaved] = useState<AiSettings>();
  const [draft, setDraft] = useState<AiSettings>();
  const current = saved && saved.revision > setting.revision ? saved : setting;
  const { model, enabled, dailyLimit, revision, feature } = draft ?? current;
  const prices = standardPrices(model);
  const id = 'ai-' + feature;
  const switched = model !== current.model;
  const dirty = switched || enabled !== current.enabled || dailyLimit !== current.dailyLimit;
  const stale = draft && revision !== current.revision;
  const unavailable = !report.keyConfigured || !report.catalogAvailable;
  const blocked =
    !!pending || !dirty || stale || (unavailable && switched) || (!report.keyConfigured && enabled);
  const full = current.dailyLimit !== null && count >= current.dailyLimit;
  const edit = (change: Partial<AiSettings>) => {
    setDraft({ ...(draft ?? current), ...change });
    setError('');
  };
  const save = () =>
    run('save', async () => {
      try {
        const result = await api<AiSettings>('PUT', '/admin/ai/' + feature, {
          revision,
          model,
          enabled,
          dailyLimit,
        });
        setSaved(result);
        setDraft(undefined);
      } catch (err) {
        if (!(err instanceof ApiError) || !Object.hasOwn(t.errors, err.code)) throw err;
        setError(t.errors[err.code as keyof typeof t.errors]);
      } finally {
        // Auch ein fehlgeschlagener Modelltest kann bereits Tokens verbraucht haben.
        router.refresh();
      }
    });
  return (
    <form
      id={id}
      className="panel"
      aria-labelledby={id + '-title'}
      aria-busy={!!pending}
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) void save();
      }}
    >
      <header className="between">
        <h2 className={styles.title} id={id + '-title'}>
          <Icon name={feature === 'highlights' ? 'film' : 'writing'} />
          {t[feature]}
        </h2>
        <label className={styles.toggle}>
          {active}
          <input
            id={id + '-enabled'}
            className="switch"
            type="checkbox"
            role="switch"
            checked={enabled}
            disabled={!!pending || (!report.keyConfigured && !enabled)}
            onChange={(e) => edit({ enabled: e.target.checked })}
          />
        </label>
      </header>
      <div className="inner">
        <div className="field">
          <label htmlFor={id + '-model'}>{t.model}</label>
          <select
            id={id + '-model'}
            value={model}
            disabled={!!pending || unavailable}
            required
            aria-describedby={id + '-prices'}
            onChange={(e) => edit({ model: e.target.value })}
          >
            {[...new Set([current.model, ...report.models])].map((value) => (
              <option value={value} key={value}>
                {value || '–'}
              </option>
            ))}
          </select>
          <small id={id + '-prices'} aria-live="polite">
            {prices ? t.tariff(number(prices.input), number(prices.output)) : model ? t.priceMissing : ''}
          </small>
          {switched && <small>{t.test(current.model)}</small>}
        </div>
        <div className="field">
          <label htmlFor={id + '-limit'}>{t.limit}</label>
          <input
            type="number"
            min={1}
            max={1000000}
            step={1}
            inputMode="numeric"
            placeholder={t.unlimited}
            disabled={!!pending}
            id={id + '-limit'}
            value={dailyLimit ?? ''}
            aria-describedby={id + '-quota'}
            onChange={(e) => edit({ dailyLimit: e.target.value ? Number(e.target.value) : null })}
          />
          <small id={id + '-quota'} className={full ? 'err' : undefined}>
            {t.today} (UTC) · {number(count)} /{' '}
            {current.dailyLimit === null ? t.unlimited : number(current.dailyLimit)}
            {full && ' · ' + t.reached}
          </small>
        </div>
        <p role="alert" className="err">
          {stale ? t.errors.ai_conflict : error}
        </p>
        <div className={styles.actions}>
          <span role="status">
            {pending
              ? switched
                ? t.testing
                : t.saving
              : !draft && saved?.revision === current.revision
                ? t.saved
                : ''}
          </span>
          {(dirty || stale) && (
            <button
              className="btn quiet"
              type="button"
              disabled={!!pending}
              onClick={() => {
                setDraft(undefined);
                setError('');
              }}
            >
              {cancel}
            </button>
          )}
          <button className="btn primary" type="submit" disabled={blocked}>
            {t.save}
          </button>
        </div>
      </div>
    </form>
  );
}

type Currency = (typeof currencies)[number];
type Metric = 'requests' | 'tokens' | Currency;

function Usage({ report, summary }: { report: AiReport; summary: ReturnType<typeof summarizeAi> }) {
  const {
    admin: { aiText: t },
    stats,
  } = useMessages();
  const { number } = useNumbers();
  const locale = useLocale();
  const { total, rows, byDay } = summary;
  const money = costFormat(locale);
  const rate = new Intl.NumberFormat(formatLocale(locale), { maximumFractionDigits: 8 });
  const amount = (row: typeof total, currency: Currency) => {
    const { covered, nano } = row[currency];
    if (row.requests && !covered) {
      return currency === 'CHF' && row.USD.covered ? t.rateMissing : t.priceMissing;
    }
    return (
      <>
        {money(nano)}
        {covered < row.requests && <small>{t.covered(number(covered), number(row.requests))}</small>}
      </>
    );
  };
  // Bei fehlenden Preisen/Kursen wäre ein Nullbalken irreführend. Die Tagesliste zeigt Teilsummen.
  const metrics: Metric[] = ['requests'];
  if (total.measured === total.requests) metrics.push('tokens');
  for (const currency of currencies) {
    if (total[currency].covered === total.requests) metrics.push(currency);
  }
  const label = (key: Metric) => (key === 'USD' || key === 'CHF' ? key : t[key]);
  const [metric, setMetric] = useState<Metric>('CHF');
  const selected = metrics.includes(metric) ? metric : 'requests';
  const currencyChart = selected === 'USD' || selected === 'CHF';
  const measured = (n: number) => (total.requests && !total.measured ? '–' : number(n));
  const dates = [...byDay.keys()].map((day) => postDate(day, 'UTC', locale));
  const facts = [
    [
      t.requests,
      number(total.requests),
      number(total.succeeded) + ' ' + t.succeeded + ' · ' + number(total.failed) + ' ' + t.failed,
    ],
    [t.tokens, measured(tokens(total)), t.measured(number(total.measured), number(total.requests))],
    [t.input, measured(total.input), t.cached(measured(total.cached))],
    [t.output, measured(total.output), t.reasoning(measured(total.reasoning))],
  ];
  return (
    <section id="ai-usage" className={styles.usage} aria-labelledby="ai-usage-title">
      <div className="heading">
        <div>
          <h2 id="ai-usage-title">{t.usage}</h2>
          <small>
            {dates[0]}
            {report.days > 1 && ' – ' + dates.at(-1)} · UTC
          </small>
        </div>
        <nav className={`segments ${styles.period}`} aria-label={stats.period}>
          {AI_PERIODS.map((days) => (
            <Link
              key={days}
              prefetch={false}
              scroll={false}
              href={days === 30 ? '/admin/ki' : '/admin/ki?tage=' + days}
              aria-current={report.days === days ? 'page' : undefined}
            >
              {days === 1 ? t.today : stats.periods[days]}
            </Link>
          ))}
        </nav>
      </div>
      <section className="panel" id="ai-costs" aria-labelledby="ai-costs-title">
        <header>
          <h3 id="ai-costs-title">{t.costs}</h3>
        </header>
        <dl className={`figures ${styles.costs}`}>
          {currencies.map((currency) => (
            <div key={currency}>
              <dt>{currency}</dt>
              <dd>{amount(total, currency)}</dd>
            </div>
          ))}
        </dl>
        <p className={`sub ${styles.basis}`}>{t.basis}</p>
        {!!rows.length && (
          <details className={styles.rates}>
            <summary>{t.rates}</summary>
            <div className={`table-box ${styles.table}`} tabIndex={0} role="region" aria-label={t.rates}>
              <table aria-label={t.rates}>
                <thead>
                  <tr>
                    {[t.usageDay, ...currencies, 'CHF / USD', t.rateDate].map((name) => (
                      <th key={name} scope="col">
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...byDay].reverse().map(
                    ([day, row]) =>
                      row.requests > 0 && (
                        <tr key={day}>
                          <th scope="row">{postDate(day, 'UTC', locale)}</th>
                          {currencies.map((currency) => (
                            <td key={currency}>{amount(row, currency)}</td>
                          ))}
                          <td>{row.chfPerUsd === null ? '–' : rate.format(row.chfPerUsd)}</td>
                          <td>{row.fxDay === null ? '–' : postDate(row.fxDay, 'UTC', locale)}</td>
                        </tr>
                      ),
                  )}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>
      <div className="panel">
        <dl className={`figures thirds ${styles.facts}`}>
          {facts.map(([label, value, note]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {value}
                <small>{note}</small>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {!rows.length ? (
        <p className="sub">{t.empty}</p>
      ) : (
        <>
          {report.days > 1 && (
            <section className="panel" aria-label={t.trend}>
              <div className="topline">
                <h3>
                  {label(selected)} {stats.perDay}
                </h3>
                {metrics.length > 1 && (
                  <div className={`segments ${styles.metrics}`} role="group" aria-label={t.trend}>
                    {metrics.map((key) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={key === selected}
                        onClick={() => setMetric(key)}
                      >
                        {label(key)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <BarChart
                key={selected + report.days}
                bars={[...byDay].map(([day, row]) => ({
                  day,
                  value: currencyChart
                    ? Number(row[selected].nano)
                    : selected === 'tokens'
                      ? tokens(row)
                      : row.requests,
                }))}
                weekly={false}
                label={label(selected)}
                unit={1}
                format={currencyChart ? money : number}
              />
            </section>
          )}
          <section className="panel" aria-labelledby="ai-models">
            <header>
              <h3 id="ai-models">{t.breakdown}</h3>
            </header>
            <div className={`table-box ${styles.table}`} tabIndex={0} role="region" aria-label={t.breakdown}>
              <table id="ai-breakdown" aria-labelledby="ai-models">
                <thead>
                  <tr>
                    {[t.model, ...currencies, t.requests, t.failures, t.input, t.output, t.tokens].map(
                      (name) => (
                        <th key={name} scope="col">
                          {name}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.feature + '/' + row.model}>
                      <th scope="row">
                        {row.model}
                        <small>{t[row.feature]}</small>
                      </th>
                      {currencies.map((currency) => (
                        <td key={currency}>{amount(row, currency)}</td>
                      ))}
                      <td>{number(row.requests)}</td>
                      <td>{number(row.failed)}</td>
                      <td>{row.measured ? number(row.input) : '–'}</td>
                      <td>{row.measured ? number(row.output) : '–'}</td>
                      <td>
                        {row.measured ? number(tokens(row)) : '–'}
                        {row.measured < row.requests && (
                          <small>{t.measured(number(row.measured), number(row.requests))}</small>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      <p className="sub">{t.scope}</p>
    </section>
  );
}
