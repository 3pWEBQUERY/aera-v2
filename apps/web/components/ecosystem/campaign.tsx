import { CURRENCIES, CREATOR_TYPES } from '@aera/core/onboarding';
import { sponsoringUrl } from '@aera/core/page';
import { PLAN_MAX, planText, type Selection, type PackageResult, type KitOffer } from '@aera/core/ecosystem';
import type { SearchParams } from '@/lib/paths';
import { webOrigin } from '@/lib/config';
import { serverApi } from '@/lib/server';
import { formatPrice } from '@/lib/money';
import { inLanguage, sponsorPrice } from '@/lib/sponsoring';
import { Budget } from './budget';
import styles from './ecosystem.module.css';
import portal from './sponsoring.module.css';

export function marketLink(
  area: 'pakete' | 'plan' | 'kampagnen',
  plan: Selection[] = [],
  compared: string[] = [],
) {
  const target = new URL(sponsoringUrl(webOrigin()));
  if (target.pathname === '/') target.pathname = '/' + area;
  else target.searchParams.set('bereich', area);
  if (plan.length) target.searchParams.set('plan', planText(plan));
  if (compared.length) target.searchParams.set('auswahl', compared.join(','));
  return target;
}
type Common = { de: boolean; plan: Selection[]; compared: string[] };
const load = (params: URLSearchParams) => serverApi<PackageResult>('/sponsoring/packages?' + params);

export function AddPackage({
  de,
  plan,
  compared,
  id,
  prices,
}: { id: string; prices: KitOffer['prices'] } & Common) {
  if (plan.some((entry) => entry.id === id))
    return (
      <a className={portal.toggle} href={marketLink('plan', plan, compared).href}>
        {de ? 'Im Plan ansehen' : 'View in plan'} →
      </a>
    );
  if (plan.length >= PLAN_MAX)
    return (
      <a href={marketLink('plan', plan, compared).href}>
        {de ? 'Plan voll · Bearbeiten' : 'Plan full · Edit'}
      </a>
    );
  return (
    <div className={styles.actions}>
      {prices.map((p) => {
        const currency = CURRENCIES.find((x) => x === p.currency);
        if (!currency) return null;
        return (
          <a
            key={currency}
            className="btn"
            href={marketLink('plan', [...plan, { id, currency }], compared).href}
          >
            {de ? '+ Zum Plan' : '+ Add to plan'}
            {prices.length > 1 ? ' · ' + currency : ''}
          </a>
        );
      })}
    </div>
  );
}

export async function Catalogue({
  de,
  plan,
  compared,
  params,
  types,
  detail,
}: {
  params: Awaited<SearchParams>;
  types: Record<string, string>;
  detail: (name: string) => string;
} & Common) {
  const read = (key: string) =>
    typeof params[key] === 'string' ? params[key].replaceAll('\0', '').trim() : '';
  const q = read('q').slice(0, 80);
  const currency = CURRENCIES.find((x) => x === params.waehrung) ?? 'CHF';
  const field = CREATOR_TYPES.find((x) => x === params.branche);
  const max = read('preis');
  const minor = sponsorPrice(max);
  const days = read('tage');
  const order = params.sortierung === 'time' ? 'time' : 'price';
  const page = /^(?:[1-9]\d{0,3}|10000)$/.test(read('seite')) ? Number(params.seite) : 1;
  const invalid = !!((max && !minor) || (days && !/^(?:[1-9]|[12]\d|30)$/.test(days)));
  const query = new URLSearchParams({ currency, order, page: String(page), q });
  if (field) query.set('field', field);
  if (minor) query.set('max_minor', String(minor));
  if (days) query.set('days', days);
  const result = invalid ? null : await load(query);
  const filtered = !!(q || field || max || days || page > 1);
  const available =
    result && !result.items.length
      ? (
          await Promise.all(
            CURRENCIES.map(async (code) => {
              if (code === currency && !filtered) return null;
              const other = await load(new URLSearchParams({ currency: code }));
              return other?.items.length ? code : null;
            }),
          )
        ).filter((code) => code !== null)
      : [];
  const empty = !available.length;
  const alternatives = available.filter((code) => code !== currency);
  const base = marketLink('pakete', plan, compared);
  const reset = (code: string) => {
    const target = new URL(base);
    target.searchParams.set('waehrung', code);
    return target.href;
  };
  const link = (n: number) => {
    const target = new URL(base);
    for (const [key, value] of Object.entries({
      q,
      branche: field,
      waehrung: currency,
      preis: max,
      tage: days,
      sortierung: order,
      seite: String(n),
    }))
      if (value) target.searchParams.set(key, value);
    return target.href;
  };
  return (
    <>
      <header className={portal.title}>
        <h1>{de ? 'Sponsoring-Pakete' : 'Sponsorship packages'}</h1>
        <p>
          {de
            ? 'Finde buchbare Angebote für deine Kampagne. Die Lieferfrist beginnt mit dem Zahlungseingang.'
            : 'Find available offers for your campaign. The delivery period starts when payment is received.'}
        </p>
      </header>
      <form role="search" action={base.href} className={portal.market}>
        {Array.from(base.searchParams, ([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label className={styles.field}>
          {de ? 'Paket oder Creator' : 'Package or creator'}
          <input
            type="search"
            name="q"
            maxLength={80}
            defaultValue={q}
            placeholder={de ? 'z. B. Podcast' : 'e.g. podcast'}
          />
        </label>
        <label className={styles.field}>
          {de ? 'Branche' : 'Category'}
          <select name="branche" defaultValue={field ?? ''}>
            <option value="">{de ? 'Alle Branchen' : 'All categories'}</option>
            {CREATOR_TYPES.map((key) => (
              <option key={key} value={key}>
                {types[key] ?? key}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          {de ? 'Sortieren nach' : 'Sort by'}
          <select name="sortierung" defaultValue={order}>
            <option value="price">{de ? 'Preis aufsteigend' : 'Lowest price'}</option>
            <option value="time">{de ? 'Kürzeste Lieferfrist' : 'Fastest delivery'}</option>
          </select>
        </label>
        <div className={portal.split}>
          <label className={styles.field}>
            {de ? 'Währung' : 'Currency'}
            <select name="waehrung" defaultValue={currency}>
              {CURRENCIES.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            {de ? 'Höchstpreis' : 'Max price'}
            <input
              inputMode="decimal"
              name="preis"
              maxLength={16}
              aria-invalid={!!max && !minor}
              defaultValue={max}
              placeholder={de ? 'Offen' : 'Any'}
            />
          </label>
        </div>
        <label className={styles.field}>
          {de ? 'Lieferfrist bis (Tage)' : 'Max delivery (days)'}
          <input type="number" name="tage" min="1" max="30" defaultValue={days} placeholder="1 – 30" />
        </label>
        <button className="btn primary">{de ? 'Pakete finden' : 'Find packages'}</button>
      </form>
      {invalid ? (
        <div role="alert">
          {max && !minor
            ? de
              ? 'Gib beim Höchstpreis einen positiven Betrag ein, z. B. 1’500.50.'
              : 'Enter a positive maximum price, e.g. 1500.50.'
            : de
              ? 'Die Lieferfrist muss zwischen 1 und 30 Tagen liegen.'
              : 'Delivery must take 1 to 30 days.'}
        </div>
      ) : result?.items.length ? (
        <div className={styles.grid}>
          {result.items.map((item) => (
            <article key={item.id} className={styles.box + ' ' + portal.package}>
              <a href={detail(item.handle)}>
                {item.name} · @{item.handle} ↗
              </a>
              <h2>{item.title}</h2>
              {item.description && <p className={styles.copy}>{item.description}</p>}
              <div className={portal.price}>
                <b>{formatPrice(item.amount_minor, item.currency)}</b>
                <small>
                  {item.delivery_days}{' '}
                  {de
                    ? item.delivery_days === 1
                      ? 'Tag'
                      : 'Tage'
                    : item.delivery_days === 1
                      ? 'day'
                      : 'days'}
                </small>
              </div>
              <AddPackage {...{ de, plan, compared, id: item.id, prices: [item] }} />
            </article>
          ))}
        </div>
      ) : (
        <section className={portal.empty}>
          <div>
            <h2>
              {empty
                ? de
                  ? 'Zurzeit sind keine Pakete veröffentlicht'
                  : 'No packages are currently listed'
                : de
                  ? 'Keine passenden Pakete'
                  : 'No matching packages'}
            </h2>
            <p>
              {empty
                ? de
                  ? 'Schreibe deine Kampagne aus, damit Creator dir ein Angebot machen können.'
                  : 'Post a campaign so creators can pitch their offers.'
                : filtered
                  ? de
                    ? 'Erweitere die Suche oder passe dein Budget an.'
                    : 'Broaden your search or adjust the budget.'
                  : de
                    ? 'In diesen Währungen gibt es Angebote.'
                    : 'Packages are available in these currencies.'}
            </p>
          </div>
          <div className={styles.actions}>
            {filtered && !empty && (
              <a href={reset(currency)}>{de ? 'Filter zurücksetzen' : 'Clear filters'}</a>
            )}
            {alternatives.map((code) => (
              <a key={code} href={reset(code)}>
                {de ? 'Pakete in ' : 'Packages in '}
                {code}
              </a>
            ))}
            {empty && (
              <a className="btn primary" href={inLanguage(webOrigin() + '/kooperationen?neu=1', de)}>
                {de ? 'Kampagne ausschreiben' : 'Post campaign'} ↗
              </a>
            )}
            {!empty && (
              <a className="btn" href={marketLink('plan', plan, compared).href}>
                {de ? 'Budget planen' : 'Plan budget'} →
              </a>
            )}
          </div>
        </section>
      )}
      {(page > 1 || result?.more) && (
        <nav className={styles.actions} aria-label={de ? 'Mehr Pakete' : 'More packages'}>
          {page > 1 && <a href={link(page - 1)}>← {de ? 'Zurück' : 'Back'}</a>}
          {result?.more && <a href={link(page + 1)}>{de ? 'Weiter' : 'Next'} →</a>}
        </nav>
      )}
    </>
  );
}

export async function Campaign({
  de,
  plan,
  compared,
  detail,
  badPlan,
}: { detail: (name: string) => string; badPlan: boolean } & Common) {
  const response = plan.length ? await load(new URLSearchParams({ plan: planText(plan) })) : null;
  const items = response?.items ?? [];
  return (
    <>
      <div className={portal.title}>
        <h1>{de ? 'Kampagnenplan' : 'Campaign plan'}</h1>
        <p>
          {de
            ? 'Stelle bis zu acht Pakete zusammen. Preise werden bei jedem Aufruf aktualisiert. Erst an der Kasse buchst du jedes Paket einzeln.'
            : 'Plan up to eight packages. Prices refresh each time you open the plan. Book each package separately at checkout.'}
        </p>
      </div>
      {badPlan && (
        <p role="alert">
          {de
            ? 'Dieser Plan-Link ist ungültig. Bitte prüfe die Adresse.'
            : 'Invalid plan link. Please check the address.'}
        </p>
      )}
      <div className={portal.planner}>
        <div className={styles.stack}>
          <div className={styles.row}>
            <h2>
              {de ? 'Deine Pakete' : 'Your packages'} · {plan.length}/{PLAN_MAX}
            </h2>
            {plan.length > 0 && (
              <a href={marketLink('plan', [], compared).href}>{de ? 'Plan leeren' : 'Clear plan'}</a>
            )}
          </div>
          {plan.map((entry) => {
            const item = items.find((row) => row.id === entry.id);
            return (
              <article key={entry.id} className={styles.box}>
                {item ? (
                  <>
                    <a href={detail(item.handle)}>
                      {item.name} · @{item.handle} ↗
                    </a>
                    <h3>{item.title}</h3>
                    <div className={styles.row}>
                      <strong>{formatPrice(item.amount_minor, item.currency)}</strong>
                      <small>
                        {de ? 'Lieferfrist in Tagen' : 'Delivery in days'} · {item.delivery_days}
                      </small>
                    </div>
                    <div>
                      <a
                        className="btn primary"
                        href={inLanguage(
                          webOrigin() +
                            '/anfragen/neu/' +
                            item.handle +
                            '/' +
                            item.id +
                            '?waehrung=' +
                            item.currency,
                          de,
                        )}
                      >
                        {de ? 'Briefing erstellen' : 'Start brief'} ↗
                      </a>
                    </div>
                  </>
                ) : (
                  <p>
                    {de
                      ? 'Dieses Paket ist in der gewählten Währung nicht mehr verfügbar und wird nicht mitgerechnet.'
                      : 'This package is unavailable in the selected currency and excluded from totals.'}
                  </p>
                )}
                <a
                  className={portal.toggle}
                  href={
                    marketLink(
                      'plan',
                      plan.filter((p) => p.id !== entry.id),
                      compared,
                    ).href
                  }
                >
                  {de ? 'Entfernen' : 'Remove'}
                  <span className={portal.sr}> {item?.title}</span>
                </a>
              </article>
            );
          })}
          {!plan.length && (
            <p>
              {de
                ? 'Lege zuerst dein Budget fest oder wähle im Katalog Pakete für deine Kampagne aus.'
                : 'Set a budget or choose packages from the catalogue.'}
            </p>
          )}
        </div>
        <Budget
          origin={webOrigin()}
          plan={plan}
          de={de}
          items={items}
          share={marketLink('plan', plan).href}
          catalogue={plan.length < PLAN_MAX ? marketLink('pakete', plan, compared).href : undefined}
        />
      </div>
    </>
  );
}
