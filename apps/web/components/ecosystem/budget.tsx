'use client';

import { useEffect, useState } from 'react';
import { type Selection } from '@aera/core/ecosystem';
import { sponsorCopy } from '@/lib/sponsor-copy';
import { useLocale } from '../i18n';
import { CURRENCIES } from '@aera/core/onboarding';
import { planTotals, type SponsoringPackage, type CampaignCurrency } from '@aera/core/ecosystem';
import { formatPrice } from '@/lib/money';
import { budgetKey as key, catalogueLink, restoreBudget, sponsorPrice } from '@/lib/sponsoring';
import { useHydrated } from '../use-hydrated';
import styles from './ecosystem.module.css';
import portal from './sponsoring.module.css';

type Limits = Partial<Record<CampaignCurrency, string>>;

export function Budget({
  items,
  plan,
  origin,
  de,
  share,
  catalogue,
}: {
  items: SponsoringPackage[];
  plan: Selection[];
  origin: string;
  de: boolean;
  share: string;
  catalogue?: string;
}) {
  const ready = useHydrated();
  const locale = useLocale();
  const t = sponsorCopy(locale);
  const [limits, setLimits] = useState<Limits>({});
  const [currency, choose] = useState<CampaignCurrency>(items.at(-1)?.currency ?? 'CHF');
  const [parts, divide] = useState('1');
  const [message, notify] = useState('');
  const [manual, showManual] = useState(false);
  useEffect(() => {
    try {
      const restored = restoreBudget(sessionStorage.getItem(key), items.at(-1)?.currency);
      setLimits(restored.limits);
      choose(restored.currency);
      divide(restored.parts);
    } catch {
      /* Berechnen bleibt ohne Browserspeicher möglich. */
    }
  }, [items]);
  const totals = planTotals(items);
  const cost = totals.find((row) => row.currency === currency)?.amount_minor ?? 0;
  const amount = limits[currency] ?? '';
  const cap = sponsorPrice(amount);
  const balance = (cap ?? 0) - cost;
  const valid = !!cap && /^[1-9]\d?$/.test(parts);
  const allowance = valid && balance > 0 ? Math.floor(balance / Number(parts)) : 0;
  const invalid = CURRENCIES.some((c) => limits[c] && !sponsorPrice(limits[c]!));
  const store = (clear: boolean) => {
    try {
      if (clear) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify({ ...limits, currency, parts }));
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
    if (clear) {
      setLimits({});
      divide('1');
      choose(items.at(-1)?.currency ?? 'CHF');
    }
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
            maxLength={16}
            aria-invalid={!!amount && !cap}
            aria-describedby="budget-result"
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
          aria-invalid={!/^[1-9]\d?$/.test(parts)}
          aria-describedby="budget-result"
          onChange={(e) => {
            divide(e.target.value);
            notify('');
          }}
        />
      </label>
      <div id="budget-result" className={portal.balance} aria-live="polite">
        {amount && !cap ? (
          <span>
            {de
              ? 'Gib einen positiven Betrag ein, zum Beispiel 1’500.50.'
              : 'Enter a positive amount, for example 1500.50.'}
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
                  {formatPrice(allowance, currency)}{' '}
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
      {catalogue && !!allowance && !invalid && (
        <small>
          {de
            ? 'Beim Öffnen der Suche bleiben Budget und Aufteilung in diesem Tab gespeichert.'
            : 'Opening search keeps your budget and split in this tab.'}
        </small>
      )}
      {catalogue && (
        <a
          className="btn primary"
          href={catalogueLink(catalogue, currency, allowance)}
          onClick={() => {
            if (allowance && !invalid) store(false);
          }}
        >
          {allowance
            ? de
              ? 'Pakete bis ' + formatPrice(allowance, currency) + ' anzeigen'
              : 'Packages up to ' + formatPrice(allowance, currency)
            : de
              ? '+ Pakete auswählen'
              : '+ Choose packages'}{' '}
          →
        </a>
      )}
      <div className={styles.actions}>
        <button
          className="btn"
          disabled={invalid || !/^[1-9]\d?$/.test(parts) || !Object.values(limits).some(Boolean)}
          onClick={() => store(false)}
        >
          {de ? 'Budgets im Tab speichern' : 'Save budgets in tab'}
        </button>
        <button className={portal.flat} onClick={() => store(true)}>
          {de ? 'Budgets löschen' : 'Clear budgets'}
        </button>
      </div>
      <form className={styles.stack} action={origin + '/kooperationen/planung'} method="post">
        <small>{t('privacy')}</small>
        <input type="hidden" name="lang" value={locale} />
        <input
          type="hidden"
          name="plan"
          value={JSON.stringify({
            currency,
            parts: Number(parts),
            packages: plan,
            limits: Object.fromEntries(
              CURRENCIES.flatMap((c) => (limits[c] ? [[c, sponsorPrice(limits[c])]] : [])),
            ),
          })}
        />
        <div className={styles.actions}>
          <button
            type="submit"
            className="btn"
            disabled={
              !ready ||
              invalid ||
              !/^[1-9]\d?$/.test(parts) ||
              (!plan.length && !Object.values(limits).some(Boolean))
            }
          >
            {t('transfer')} →
          </button>
          <a href={origin + '/kooperationen?planung=1&sprache=' + locale}>{t('plan')} ↗</a>
        </div>
      </form>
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
