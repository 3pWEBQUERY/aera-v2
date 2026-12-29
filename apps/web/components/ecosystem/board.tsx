import { notFound } from 'next/navigation';
import { CURRENCIES, CREATOR_TYPES } from '@aera/core/onboarding';
import type { MarketList } from '@aera/core/market';
import type { Selection } from '@aera/core/ecosystem';
import { serverApi } from '@/lib/server';
import { webOrigin } from '@/lib/config';
import { formatPrice } from '@/lib/money';
import { inLanguage, sponsorPrice } from '@/lib/sponsoring';
import type { SearchParams } from '@/lib/paths';
import { OpenSection } from './favourites';
import { marketLink } from './campaign';
import { BriefDetails, desk, Facts, openDesk, when } from './market-shared';
import s from './ecosystem.module.css';
import m from './market.module.css';

export async function MarketBoard({
  params,
  de,
  types,
  plan,
  compared,
}: {
  params: Awaited<SearchParams>;
  de: boolean;
  types: Record<string, string>;
  plan: Selection[];
  compared: string[];
}) {
  const base = marketLink('kampagnen', plan, compared);
  const home = (path: string) => inLanguage(webOrigin() + path, de);
  const term = (key: string) =>
    typeof params[key] === 'string' ? params[key].replaceAll('\0', '').trim() : '';
  const details = term('id');
  if (params.id !== undefined) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(details))
      notFound();
    const item = (await serverApi<MarketList>('/sponsoring/campaigns?id=' + details))?.items[0];
    if (!item) notFound();
    const url = home(openDesk(item.id));
    return (
      <>
        <div className={s.row}>
          <a href={base.href}>← {de ? 'Alle Kampagnen' : 'All campaigns'}</a>
          <a href={home(desk)}>{de ? 'Meine Kooperationen' : 'My partnerships'} ↗</a>
        </div>
        <div className={m.detail}>
          <article className={s.box}>
            <span className={m.kicker}>
              {item.brand} · {types[item.field]}
            </span>
            <h1>{item.title}</h1>
            <Facts row={item} de={de} />
            <BriefDetails row={item} de={de} />
          </article>
          <aside className={s.box}>
            <h2>{de ? 'Deine Bewerbung' : 'Your application'}</h2>
            <p>
              {de
                ? 'Wähle ein buchbares Paket aus deinem öffentlichen Media-Kit und beschreibe deine Idee. Nur die Marke sieht deine Bewerbung.'
                : 'Choose a bookable package from your public media kit and share your idea. Only the brand sees your application.'}
            </p>
            {item.available > 0 ? (
              <a className="btn primary" href={url}>
                {de ? 'Jetzt bewerben' : 'Apply now'} →
              </a>
            ) : (
              <strong>{de ? 'Budget vergeben' : 'Budget allocated'}</strong>
            )}
            <a href={home('/studio/erweiterungen?bereich=sponsoring')}>
              {de ? 'Media-Kit einrichten' : 'Set up media kit'} ↗
            </a>
            <small>
              {de
                ? 'Zahle keine Bewerbungsgebühren. Aufträge laufen über die Ovateo-Kasse.'
                : 'Never pay to apply. Use Ovateo checkout for bookings.'}
            </small>
            <a className={m.subtle} href={url + '#melden'}>
              {de ? 'Kampagne melden' : 'Report campaign'}
            </a>
          </aside>
        </div>
      </>
    );
  }
  const q = term('q').slice(0, 80);
  const field = CREATOR_TYPES.find((x) => x === params.branche);
  const currency = CURRENCIES.find((x) => x === params.waehrung);
  const raw = term('minimum'),
    minimum = sponsorPrice(raw);
  const page = /^(?:[1-9]\d{0,3}|10000)$/.test(term('seite')) ? Number(params.seite) : 1;
  const sort = params.sortierung === 'budget' || params.sortierung === 'new' ? params.sortierung : 'deadline';
  const filtered = !!(field || currency || q || raw || page > 1);
  const invalid = !!raw && (!currency || !minimum);
  const query = new URLSearchParams({ q, sort, page: String(page) });
  if (currency) query.set('currency', currency);
  if (field) query.set('field', field);
  if (minimum) query.set('minimum', String(minimum));
  const data = invalid ? null : await serverApi<MarketList>('/sponsoring/campaigns?' + query);
  const more = (n: number) => {
    const u = new URL(base);
    for (const [k, v] of Object.entries({
      q,
      branche: field,
      waehrung: currency,
      minimum: raw,
      sortierung: sort,
      seite: String(n),
    }))
      if (v) u.searchParams.set(k, v);
    return u.href;
  };
  return (
    <>
      <div className={m.hero}>
        <svg viewBox="0 0 380 270" focusable="false" aria-hidden="true" fill="none">
          <g transform="translate(185 138) rotate(-30)">
            {Array.from({ length: 17 }, (_, i) => (
              <ellipse
                key={i}
                cx={(i - 8) * 7}
                rx="103"
                ry="68"
                transform={'rotate(' + (i * 5 - 40) + ')'}
                stroke={i < 9 ? '#adb3ff' : '#6effdb'}
                strokeWidth={i === 0 || i === 16 ? 2.4 : 1.15}
                opacity={0.94 - Math.sin((i / 16) * Math.PI) * 0.38}
              />
            ))}
            <circle cx="-105" cy="56" r="8" fill="#ffe990" />
            <circle cx="111" cy="59" r="5" fill="white" />
          </g>
        </svg>
        <span>OVATEO &nbsp; / &nbsp; {de ? 'KOOPERATIONEN' : 'PARTNERSHIPS'}</span>
        <h1>{de ? 'Marken-Marktplatz' : 'Brand marketplace'}</h1>
        <p>
          {de
            ? 'Finde ein Briefing, das zu deinem Publikum passt. Oder schreibe als Marke eine eigene Kampagne aus.'
            : 'Find a brief that fits your audience or post a campaign for your brand.'}
        </p>
        <div className={s.actions}>
          <a className="btn" href={home(desk + '?neu=1')}>
            {de ? 'Kampagne erstellen' : 'Create campaign'} ↗
          </a>
          <a href={home(desk)}>{de ? 'Meine Kooperationen' : 'My partnerships'} →</a>
        </div>
      </div>
      <section className={s.stack}>
        <h2>{de ? 'Offene Kampagnen' : 'Open campaigns'}</h2>
        <form role="search" action={base.href} className={m.search}>
          {Array.from(base.searchParams, ([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <label className={s.field}>
            {de ? 'Marke oder Thema' : 'Brand or topic'}
            <input
              type="search"
              name="q"
              maxLength={80}
              defaultValue={q}
              placeholder={de ? 'z. B. Outdoor' : 'e.g. outdoor'}
            />
          </label>
          <label className={s.field}>
            {de ? 'Branche' : 'Category'}
            <select name="branche" defaultValue={field ?? ''}>
              <option value="">{de ? 'Alle Branchen' : 'All categories'}</option>
              {CREATOR_TYPES.map((x) => (
                <option key={x} value={x}>
                  {types[x]}
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            {de ? 'Währung' : 'Currency'}
            <select name="waehrung" aria-invalid={!!raw && !currency} defaultValue={currency ?? ''}>
              <option value="">{de ? 'Alle' : 'All'}</option>
              {CURRENCIES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            {de ? 'Mindestbudget' : 'Minimum budget'}
            <input
              name="minimum"
              maxLength={16}
              aria-invalid={!!raw && !minimum}
              inputMode="decimal"
              defaultValue={raw}
              placeholder="0.00"
            />
          </label>
          <label className={s.field}>
            {de ? 'Sortieren nach' : 'Sort by'}
            <select name="sortierung" defaultValue={sort}>
              <option value="deadline">{de ? 'Frist zuerst' : 'Deadline'}</option>
              <option value="new">{de ? 'Neueste zuerst' : 'Newest'}</option>
              <option value="budget">{de ? 'Höchstes Budget' : 'Highest budget'}</option>
            </select>
          </label>
          <button className="btn primary">{de ? 'Suchen' : 'Search'}</button>
        </form>
        {filtered && (
          <div>
            <a href={base.href}>{de ? 'Filter zurücksetzen' : 'Clear filters'}</a>
          </div>
        )}
        {invalid ? (
          <p role="alert">
            {de
              ? 'Wähle zum Mindestbudget eine Währung und gib einen positiven Betrag ein, z. B. 1’500.50.'
              : 'Choose a currency and enter a positive minimum, e.g. 1500.50.'}
          </p>
        ) : data?.items.length ? (
          <div className={m.cards}>
            {data.items.map((row) => {
              const target = new URL(base);
              target.searchParams.set('id', row.id);
              return (
                <article className={s.box + ' ' + m.result} key={row.id}>
                  <div className={s.row}>
                    <span className={m.kicker}>{types[row.field]}</span>
                    <small>
                      {de ? 'Bis' : 'By'} {when(row.deadline, de)}
                    </small>
                  </div>
                  <div>
                    <small>{row.brand}</small>
                    <h3>
                      <a href={target.href}>{row.title}</a>
                    </h3>
                  </div>
                  <p>{row.deliverables}</p>
                  {(row.months > 1 || row.exclusive) && (
                    <small>
                      {row.months}{' '}
                      {de ? (row.months === 1 ? 'Monat' : 'Monate') : row.months === 1 ? 'month' : 'months'}
                      {row.exclusive && (de ? ' · Branchenexklusivität' : ' · Category exclusivity')}
                    </small>
                  )}
                  <div className={s.row}>
                    <div>
                      <small>{de ? 'Verfügbar' : 'Available'}</small>
                      <strong>{formatPrice(row.available, row.currency)}</strong>
                    </div>
                    <a className="btn" href={target.href}>
                      {de ? 'Zum Briefing' : 'View brief'} →
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        ) : filtered ? (
          <p>
            {de
              ? 'Keine passenden Kampagnen. Probiere einen grösseren Suchbereich.'
              : 'No matches. Try broadening your search.'}
          </p>
        ) : (
          <div className={m.empty}>
            <div>
              <h3>{de ? 'Zurzeit ist keine Kampagne offen.' : 'There are no open campaigns right now.'}</h3>
              <p>
                {de
                  ? 'Bereite dein Media-Kit vor. Sobald eine Marke ausschreibt, kannst du dich mit einem passenden Paket bewerben.'
                  : 'Prepare your media kit now so you can apply with a matching package when a brief goes live.'}
              </p>
              <a href={home('/studio/erweiterungen?bereich=sponsoring')}>
                {de ? 'Media-Kit einrichten' : 'Set up media kit'} →
              </a>
            </div>
            <div>
              <span className={m.kicker}>{de ? 'Für Marken' : 'For brands'}</span>
              <h3>{de ? 'Was gehört ins Briefing?' : 'What makes a useful brief?'}</h3>
              <p>
                {de
                  ? 'Beschreibe Zielgruppe, Formate, Termine und Nutzungsrechte. Dein Entwurf bleibt privat, bis du ihn veröffentlichst.'
                  : 'Include audience, formats, dates and usage rights. Your draft stays private until published.'}
              </p>
              <OpenSection id="briefing">
                {de ? 'Ohne Konto vorbereiten' : 'Prepare without an account'} →
              </OpenSection>
              <a href={home(desk + '?neu=1')}>
                {de ? 'Entwurf im Konto erstellen' : 'Draft in your account'} →
              </a>
            </div>
          </div>
        )}
        {(page > 1 || data?.more) && (
          <div className={s.actions}>
            {page > 1 && (
              <a className="btn" href={more(page - 1)}>
                {de ? 'Zurück' : 'Previous'}
              </a>
            )}
            {data?.more && (
              <a className="btn" href={more(page + 1)}>
                {de ? 'Weiter' : 'Next'}
              </a>
            )}
          </div>
        )}
      </section>
    </>
  );
}
