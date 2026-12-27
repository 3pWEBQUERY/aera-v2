'use client';

import { useEffect, useState } from 'react';
import { CURRENCIES } from '@aera/core/onboarding';
import { planTotals, type SponsoringPackage, type CampaignCurrency } from '@aera/core/ecosystem';
import { formatPrice, parsePrice } from '@/lib/money';
import { useHydrated } from '../use-hydrated';
import styles from './ecosystem.module.css';
import portal from './sponsoring.module.css';

const key = 'ovateo.sponsoring.budget.v1';
type Limits = Partial<Record<CampaignCurrency, string>>;

export function Budget({ items, de, share }: { items: SponsoringPackage[]; de: boolean; share: string }) {
  const ready = useHydrated();
  const [limits, setLimits] = useState<Limits>({});
  const [currency, choose] = useState<CampaignCurrency>(items.at(-1)?.currency ?? 'CHF');
  const [parts, divide] = useState('1');
  const [message, notify] = useState('');
  const [manual, showManual] = useState(false);
  useEffect(() => {
    try {
      const prior = sessionStorage.getItem(key);
      if (!prior) return;
      const stored = JSON.parse(prior);
      const restored: Limits = {};
      for (const c of CURRENCIES)
        if (typeof stored?.[c] === 'string' && parsePrice(stored[c])) restored[c] = stored[c];
      setLimits(restored);
      if (!items.length) choose(CURRENCIES.find((c) => restored[c]) ?? 'CHF');
    } catch {
      /* Berechnen bleibt ohne Browserspeicher möglich. */
    }
  }, [items]);
  const totals = planTotals(items);
  const cost = totals.find((row) => row.currency === currency)?.amount_minor ?? 0;
  const amount = limits[currency] ?? '';
  const cap = parsePrice(amount);
  const balance = (cap ?? 0) - cost;
  const valid = !!cap && /^[1-9]\d?$/.test(parts);
  const invalid = CURRENCIES.some((c) => limits[c] && !parsePrice(limits[c]!));
  const store = (clear: boolean) => {
    try {
      if (clear) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(limits));
      notify(
        clear
          ? de
            ? 'Budgets gelöscht.'
            : 'Budgets deleted.'
          : de
            ? 'Budgets in diesem Tab gespeichert.'
            : 'Budgets saved in this tab.',
      );
    } catch {
      notify(de ? 'Browserspeicher nicht verfügbar.' : 'Browser storage unavailable.');
    }
    if (clear) setLimits({});
  };
  const download = () => {
    const content = [
      'Ovateo · ' + (de ? 'Kampagnenplan' : 'Campaign plan') + ' · ' + new Date().toISOString().slice(0, 10),
      ...items.map((p) =>
        [
          p.name + ' (@' + p.handle + ')',
          p.title,
          formatPrice(p.amount_minor, p.currency),
          p.delivery_days + (de ? ' Tage' : ' days'),
        ].join(' · '),
      ),
      (de ? 'Summe je Währung' : 'Total by currency') +
        '\n' +
        totals.map((t) => formatPrice(t.amount_minor, t.currency)).join('\n'),
      de
        ? 'Unverbindliche Planung. Preise und Verfügbarkeit können sich ändern.'
        : 'Planning estimate. Prices and availability may change.',
      share,
    ].join('\n\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Ovateo-' + (de ? 'Kampagnenplan' : 'Campaign-plan') + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <aside className={styles.box + ' ' + portal.budget}>
      <h2>{de ? 'Budgetrechner' : 'Budget calculator'}</h2>
      {totals.length > 0 && (
        <div className={portal.totals}>
          <span>{de ? 'Summe je Währung' : 'Total by currency'}</span>
          {totals.map((row) => (
            <strong key={row.currency}>{formatPrice(row.amount_minor, row.currency)}</strong>
          ))}
        </div>
      )}
      <div className={portal.split}>
        <label className={styles.field}>
          {de ? 'Währung' : 'Currency'}
          <select
            disabled={!ready}
            value={currency}
            onChange={(e) => {
              choose(e.target.value as CampaignCurrency);
              notify('');
            }}
          >
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          {de ? 'Gesamtbudget' : 'Total budget'}
          <input
            disabled={!ready}
            value={amount}
            inputMode="decimal"
            autoComplete="off"
            maxLength={9}
            placeholder="0.00"
            onChange={(e) => {
              setLimits({ ...limits, [currency]: e.target.value });
              notify('');
            }}
          />
        </label>
      </div>
      <label className={styles.field}>
        {de ? 'Weitere Platzierungen' : 'Additional placements'}
        <input
          disabled={!ready}
          type="number"
          min={1}
          max={99}
          value={parts}
          onChange={(e) => divide(e.target.value)}
        />
      </label>
      <div className={portal.balance} aria-live="polite">
        {amount && !cap ? (
          <span>
            {de
              ? 'Bitte positiven Betrag mit höchstens zwei Nachkommastellen eingeben.'
              : 'Enter a positive amount with up to two decimals.'}
          </span>
        ) : cap ? (
          <>
            <progress
              aria-label={de ? 'Budget belegt' : 'Budget used'}
              max={cap}
              value={Math.min(cost, cap)}
            />
            <strong>
              {formatPrice(Math.abs(balance), currency)}{' '}
              {balance < 0 ? (de ? 'über Budget' : 'over budget') : de ? 'übrig' : 'remaining'}
            </strong>
            {balance > 0 &&
              (valid ? (
                <span>
                  {formatPrice(Math.floor(balance / Number(parts)), currency)}{' '}
                  {de ? 'pro weiterer Platzierung' : 'per additional placement'}
                </span>
              ) : (
                <span>{de ? 'Wähle 1 bis 99 Platzierungen.' : 'Choose 1 to 99 placements.'}</span>
              ))}
          </>
        ) : (
          <span>
            {de
              ? 'Teile dein Restbudget auf weitere Platzierungen auf.'
              : 'Split your remaining budget across more placements.'}
          </span>
        )}
      </div>
      <div className={styles.actions}>
        <button
          className="btn"
          disabled={invalid || !Object.values(limits).some(Boolean)}
          onClick={() => store(false)}
        >
          {de ? 'Budgets im Tab speichern' : 'Save budgets in tab'}
        </button>
        <button className={portal.flat} onClick={() => store(true)}>
          {de ? 'Budgets löschen' : 'Clear budgets'}
        </button>
      </div>
      {!!items.length && (
        <>
          <div className={styles.actions}>
            <button
              className="btn primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(share);
                  notify(de ? 'Plan-Link kopiert.' : 'Plan link copied.');
                } catch {
                  showManual(true);
                  notify(de ? 'Bitte Link manuell kopieren.' : 'Please copy the link manually.');
                }
              }}
            >
              {de ? 'Plan-Link kopieren' : 'Copy plan link'}
            </button>
            <button className="btn" onClick={download}>
              {de ? 'Plan laden' : 'Download plan'} ↓
            </button>
          </div>
          {manual && (
            <input
              aria-label={de ? 'Plan-Link' : 'Plan link'}
              readOnly
              value={share}
              onFocus={(e) => e.target.select()}
            />
          )}
          <small>
            {de
              ? 'Link und Download enthalten nur die Paketauswahl und öffentliche Angaben. Deine Budgetgrenzen und dein Briefing bleiben privat.'
              : 'The link and download only include selected packages and public details. Your budget limits and brief stay private.'}
          </small>
        </>
      )}
      <span role="status">{message}</span>
    </aside>
  );
}
