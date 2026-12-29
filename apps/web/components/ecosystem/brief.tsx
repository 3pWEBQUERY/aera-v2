'use client';
import { DesktopTransfer } from './desktop-transfer';

import { useEffect, useState, useRef } from 'react';
import { CREATOR_TYPES } from '@aera/core/onboarding';
import { sponsoringUrl } from '@aera/core/page';
import { findMatches } from '@/app/sponsoring/matches';
import {
  fields,
  type Draft,
  readDraft,
  type rankMatches,
  rankCatalogue,
  campaignInputs,
  importLimit,
  budgetKey,
  restoreBudget,
} from '@/lib/sponsoring';
import { formatPrice } from '@/lib/money';
import { useHydrated } from '../use-hydrated';
import { useLocale } from '../i18n';
import { sponsorCopy } from '@/lib/sponsor-copy';
import styles from './ecosystem.module.css';
import portal from './sponsoring.module.css';

const storageKey = 'ovateo.sponsoring.brief.v1';
export function Brief({ de, origin, types }: { de: boolean; origin: string; types: Record<string, string> }) {
  const [matches, setMatches] = useState<ReturnType<typeof rankMatches> | null>(null);
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const active = useRef<AbortController | null>(null);
  const [count, setCount] = useState(0);
  useEffect(() => () => active.current?.abort(), []);
  const [consent, confirm] = useState(false);
  const ready = useHydrated();
  const t = sponsorCopy(useLocale());
  const [draft, setDraft] = useState<Draft>({});
  const [notice, setNotice] = useState('');
  const [stored, setStored] = useState(false);
  const [fallback, setFallback] = useState(false);
  const labels = de
    ? [
        'Marke oder Produkt',
        'Ziel der Kampagne',
        'Zielgruppe',
        'Formate und Inhalte',
        'Zeitraum',
        'Budget mit Währung',
        'Nutzungsrechte und Freigabe',
        'Branche für Vorschläge',
      ]
    : [
        'Brand or product',
        'Campaign goal',
        'Audience',
        'Formats and deliverables',
        'Timing',
        'Budget and currency',
        'Usage rights and approval',
        'Category for suggestions',
      ];
  const hints = de
    ? [
        'Name der Marke',
        'Was soll die Kampagne erreichen?',
        'Wen möchtest du erreichen?',
        'Zum Beispiel ein Livestream und zwei Kurzvideos',
        'Veröffentlichung und Abgabetermin',
        'Zum Beispiel 1 500 CHF',
        'Wo und wie lange möchtest du die Inhalte nutzen?',
      ]
    : [
        'Brand name',
        'What should this campaign achieve?',
        'Who would you like to reach?',
        'For example, one live stream and two short videos',
        'Publishing date and deadline',
        'For example, CHF 1500',
        'Where and for how long will you use the content?',
      ];
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      setDraft(readDraft(parsed));
      setStored(true);
    } catch {
      /* Auch ohne Browserspeicher nutzbar. */
    }
  }, []);
  const lines = fields.flatMap((key, i) =>
    draft[key]?.trim()
      ? [labels[i] + '\n' + (key === 'field' ? types[draft[key]!] : draft[key]!.trim())]
      : [],
  );
  const text = [de ? 'Kampagnenbriefing' : 'Campaign brief', ...lines].join('\n\n');
  const values = campaignInputs(draft);
  const invalidBudget = !!draft.budget?.trim() && !values.budget;
  const size = new TextEncoder().encode(JSON.stringify(draft)).length;
  const tooLong =
    values.brand.length > 80 ||
    values.brief.length > 1600 ||
    values.deliverables.length > 650 ||
    values.rights.length > 450 ||
    size > importLimit;
  function edit(next: Draft) {
    active.current?.abort();
    sequence.current++;
    setMatches(null);
    setLoading(false);
    confirm(false);
    setDraft(next);
    setNotice(stored ? (de ? 'Ungespeicherte Änderungen' : 'Unsaved changes') : '');
    setFallback(false);
  }
  async function search() {
    active.current?.abort();
    const task = new AbortController();
    active.current = task;
    const id = ++sequence.current;
    setCount(0);
    setMatches(null);
    setLoading(true);
    setNotice('');
    try {
      const ranked = await rankCatalogue(
        draft,
        (page) => findMatches(values.field ?? '', values.currency, values.budget, page, task.signal),
        (n) => {
          if (id === sequence.current) setCount(n);
        },
      );
      if (id === sequence.current) setMatches(ranked);
    } catch {
      if (id === sequence.current)
        setNotice(de ? 'Suche fehlgeschlagen. Bitte erneut versuchen.' : 'Search unavailable. Try again.');
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }
  function save(clear: boolean) {
    try {
      if (clear) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify(draft));
      setStored(!clear);
      setNotice(
        clear
          ? de
            ? 'Entwurf gelöscht.'
            : 'Draft deleted.'
          : de
            ? 'In diesem Tab gespeichert.'
            : 'Saved in this tab.',
      );
    } catch {
      setNotice(de ? 'Der Browserspeicher ist nicht verfügbar.' : 'Browser storage is unavailable.');
    }
    if (clear) {
      active.current?.abort();
      sequence.current++;
      setMatches(null);
      setLoading(false);
      confirm(false);
      setDraft({});
      setFallback(false);
    }
  }
  return (
    <details className={portal.brief} id="briefing">
      <summary>
        <span>{de ? 'Briefing vorbereiten' : 'Prepare a brief'}</span>
        <span className={portal.note}>
          {stored ? (de ? 'Entwurf in diesem Tab' : 'Draft in this tab') : de ? 'Für Marken' : 'For brands'}
        </span>
      </summary>
      <div className={styles.stack}>
        <p>
          {de
            ? 'Entwirf dein Briefing ohne Konto. Speichere es in diesem Tab oder übernimm es nach deiner Bestätigung ins Kampagnenformular. Du entscheidest später, ob du es veröffentlichst.'
            : 'Prepare your brief without an account. Save it in this tab or confirm to transfer it to your campaign form. You decide when to publish.'}
        </p>
        <div className={portal.form}>
          {fields.map((key, i) => {
            if (key === 'field')
              return (
                <label key={key} className={styles.field}>
                  {labels[i]}
                  <select
                    disabled={!ready}
                    value={draft.field ?? ''}
                    onChange={(e) => edit({ ...draft, field: e.target.value })}
                  >
                    <option value="">{de ? 'Alle Branchen' : 'All categories'}</option>
                    {CREATOR_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {types[type]}
                      </option>
                    ))}
                  </select>
                </label>
              );
            const props = {
              disabled: !ready,
              value: draft[key] ?? '',
              placeholder: hints[i],
              maxLength: 1200,
              autoComplete: 'off',
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                edit({ ...draft, [key]: e.target.value });
              },
            };
            return (
              <label className={styles.field} key={key}>
                {labels[i]}
                {['deliverables', 'rights'].includes(key) ? (
                  <textarea {...props} rows={3} />
                ) : (
                  <input {...props} />
                )}
              </label>
            );
          })}
        </div>
        <div className={styles.actions}>
          <button
            className="btn"
            disabled={!ready}
            onClick={() => {
              try {
                const { currency, limits } = restoreBudget(sessionStorage.getItem(budgetKey));
                if (limits[currency]) {
                  edit({ ...draft, budget: limits[currency] + ' ' + currency });
                  return;
                }
                setNotice(
                  de
                    ? 'Speichere zuerst dein Budget im Kampagnenplan.'
                    : 'Save your budget in the campaign plan first.',
                );
              } catch {
                setNotice(de ? 'Speicher nicht verfügbar.' : 'Storage unavailable.');
              }
            }}
          >
            {de ? 'Gespeichertes Budget übernehmen' : 'Use saved budget'}
          </button>
          <button
            className="btn primary"
            disabled={loading || !lines.length || invalidBudget}
            onClick={search}
          >
            {loading ? '… ' + count : de ? 'Passende Creator finden' : 'Find matching creators'}
          </button>
        </div>
        <small>
          {de
            ? 'Die Suche nutzt nur Branche, Währung und Budget. Stichwörter werden in diesem Tab abgeglichen. Ohne Währung gilt CHF.'
            : 'Search sends only category, currency and budget. Keywords are matched in this tab. Currency defaults to CHF.'}
        </small>
        {invalidBudget && (
          <p role="alert">
            {de ? 'Gib das Budget z. B. als 1’500 CHF ein.' : 'Enter a budget such as CHF 1500.'}
          </p>
        )}
        {matches && (
          <section className={styles.stack} aria-live="polite">
            <h3>{de ? 'Passende Pakete' : 'Matching packages'}</h3>
            <small>
              {count} {t('searched')}
            </small>
            {!matches.length && (
              <p>
                {de
                  ? 'Keine passenden Pakete. Du kannst deine Kampagne unten ausschreiben.'
                  : 'No matching packages. You can still post your campaign below.'}
              </p>
            )}
            {matches.map(({ item, terms }) => (
              <div key={item.id} className={styles.row}>
                <a href={sponsoringUrl(origin, item.handle)}>
                  {item.name} · {item.title} ↗
                </a>
                <strong>{formatPrice(item.amount_minor, item.currency)}</strong>
                <small>
                  {[
                    values.field && types[values.field],
                    ...terms.slice(0, 3),
                    item.delivery_days + (de ? ' Tage' : ' days'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
            ))}
          </section>
        )}
        <form className={styles.stack} action={origin + '/kooperationen/briefing'} method="post">
          <input type="hidden" name="brief" value={JSON.stringify(draft)} />
          <input type="hidden" name="lang" value={de ? 'de' : 'en'} />
          {tooLong && (
            <p role="alert">
              {size > importLimit && (
                <>
                  {de ? 'Gesamtgrösse' : 'Total size'} · {size} / {importLimit} Bytes.{' '}
                </>
              )}
              {de
                ? 'Bitte kürze den Text für den Import. Marke bis 80, Ziel und Zielgruppe zusammen bis 1600, Inhalte und Termine zusammen bis 650, Rechte bis 450 Zeichen. Alternativ den Text kopieren.'
                : 'Shorten the brief to import it. Brand up to 80, goal and audience together up to 1600, deliverables and dates up to 650, rights up to 450 characters. Or copy the text.'}
            </p>
          )}
          <label className={styles.check}>
            <input
              type="checkbox"
              name="consent"
              value="yes"
              checked={consent}
              required
              disabled={!lines.length}
              onChange={(e) => confirm(e.target.checked)}
            />
            {de
              ? 'Briefing an ovateo.com übergeben und für die Anmeldung 15 Minuten in diesem Browser vorhalten. Es wird noch nichts veröffentlicht.'
              : 'Transfer my brief to ovateo.com and keep it in this browser for 15 minutes for sign-in. Nothing will be published yet.'}
          </label>
          <div>
            <button className="btn primary" disabled={!consent || !lines.length || invalidBudget || tooLong}>
              {de ? 'Als Kampagnenentwurf übernehmen' : 'Use as campaign draft'} ↗
            </button>
          </div>
        </form>
        <DesktopTransfer de={de} draft={draft} edit={edit} />
        <div className={styles.actions}>
          <button
            className="btn"
            disabled={!lines.length}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setNotice(de ? 'Briefing kopiert.' : 'Brief copied.');
              } catch {
                setFallback(true);
                setNotice(de ? 'Bitte Text manuell kopieren.' : 'Please copy the text below.');
              }
            }}
          >
            {de ? 'Briefing kopieren' : 'Copy brief'}
          </button>
          <button className="btn" disabled={!lines.length} onClick={() => save(false)}>
            {de ? 'Im Tab speichern' : 'Save in tab'}
          </button>
          <button
            className="btn"
            disabled={!lines.length}
            onClick={() => {
              const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = 'Ovateo-Briefing.txt';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            {de ? 'Als Text laden' : 'Download text'} ↓
          </button>
          <button
            className="btn"
            disabled={!stored && !lines.length}
            onClick={() => {
              if (window.confirm(de ? 'Entwurf aus diesem Tab löschen?' : 'Delete the draft from this tab?'))
                save(true);
            }}
          >
            {de ? 'Löschen' : 'Delete'}
          </button>
        </div>
        <span role="status">{notice}</span>
        {fallback && (
          <textarea aria-label="Briefing" readOnly value={text} rows={8} onFocus={(e) => e.target.select()} />
        )}
      </div>
    </details>
  );
}
