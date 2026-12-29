import { brandUrl } from '@aera/core/market';
import { MarketBoard } from '@/components/ecosystem/board';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { creatorUrl, sponsoringUrl } from '@aera/core/page';
import { CREATOR_TYPES, isHandle } from '@aera/core/onboarding';
import { AddPackage, Campaign, Catalogue, marketLink } from '@/components/ecosystem/campaign';
import { planSchema, planText, type Kit } from '@aera/core/ecosystem';
import { Brand } from '@/components/brand';
import { inLanguage } from '@/lib/sponsoring';
import { Favourite, Favourites, OpenSection } from '@/components/ecosystem/favourites';
import { Example, Guide } from '@/components/ecosystem/guide';
import { Brief } from '@/components/ecosystem/brief';
import styles from '@/components/ecosystem/ecosystem.module.css';
import portal from '@/components/ecosystem/sponsoring.module.css';
import { getLocale, getMessages, serverApi } from '@/lib/server';
import { webOrigin } from '@/lib/config';
import { formatPrice } from '@/lib/money';
import type { SearchParams } from '@/lib/paths';

type Directory = { items: Pick<Kit, 'name' | 'handle' | 'pitch' | 'fields'>[]; more: boolean };
const kitApi = (handle: string) => '/sponsoring/kit?handle=' + encodeURIComponent(handle);
const url = (handle?: string) => sponsoringUrl(webOrigin(), handle);
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const params = await searchParams;
  const handle = typeof params.creator === 'string' && isHandle(params.creator) ? params.creator : undefined;
  const de = (await getLocale()) === 'de';
  const section =
    params.bereich === 'kampagnen'
      ? 'kampagnen'
      : params.bereich === 'plan'
        ? 'plan'
        : params.bereich === 'pakete'
          ? 'pakete'
          : null;
  const title =
    section === 'kampagnen'
      ? de
        ? 'Marken-Marktplatz'
        : 'Brand marketplace'
      : section === 'plan'
        ? de
          ? 'Kampagnenplan'
          : 'Campaign plan'
        : section === 'pakete'
          ? de
            ? 'Sponsoring-Pakete'
            : 'Sponsorship packages'
          : 'Sponsoring';
  return {
    title: handle ? '@' + handle + ' · Media-Kit' : title,
    description: de
      ? 'Vergleiche Creator, finde passende Sponsoring-Pakete und bereite dein Briefing vor.'
      : 'Compare creators, find sponsorship packages and prepare a campaign brief.',
    alternates: {
      canonical: section
        ? section === 'kampagnen' && typeof params.id === 'string'
          ? brandUrl(url(), params.id).href
          : marketLink(section).href
        : url(handle),
    },
    ...(section === 'plan' ||
    params.plan ||
    params.waehrung ||
    params.minimum ||
    params.preis ||
    params.tage ||
    params.sortierung ||
    params.q ||
    params.auswahl ||
    params.seite ||
    params.branche
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const [params, lang, t] = await Promise.all([searchParams, getLocale(), getMessages()]);
  const de = lang === 'de';
  const types: Record<string, string> = t.onboarding.types;
  const topics = (fields: string[]) => fields.map((x) => types[x] ?? x).join(' · ');
  const handle = typeof params.creator === 'string' ? params.creator : '';
  if (handle && !isHandle(handle)) notFound();
  const q = typeof params.q === 'string' ? params.q.replaceAll('\0', '').trim().slice(0, 80) : '';
  const field = CREATOR_TYPES.find((x) => x === params.branche);
  const page =
    typeof params.seite === 'string' && /^(?:[1-9]\d{0,3}|10000)$/.test(params.seite)
      ? Number(params.seite)
      : 1;
  const selected =
    typeof params.auswahl === 'string'
      ? [...new Set(params.auswahl.slice(0, 122).split(',').filter(isHandle))].slice(0, 3)
      : [];
  const area = handle
    ? 'kit'
    : params.bereich === 'kampagnen'
      ? 'kampagnen'
      : params.bereich === 'pakete'
        ? 'pakete'
        : params.bereich === 'plan'
          ? 'plan'
          : 'creator';
  const planInput = planSchema.safeParse(params.plan);
  const plan = planInput.success ? planInput.data : [];
  const common = { de, plan, compared: selected };
  const apiQuery = new URLSearchParams({ q, page: String(page) });
  if (field) apiQuery.set('field', field);
  const [kit, results, selection] = await Promise.all([
    handle ? serverApi<Kit>(kitApi(handle)) : null,
    area !== 'creator' ? null : serverApi<Directory>('/sponsoring?' + apiQuery),
    area !== 'creator' ? [] : Promise.all(selected.map((name) => serverApi<Kit>(kitApi(name), 'null'))),
  ]);
  if ((area === 'kit' && !kit) || (area === 'creator' && !results)) notFound();
  const list = (names = selected, n = page, filter = true) => {
    const target = new URL(url());
    if (plan.length) target.searchParams.set('plan', planText(plan));
    if (filter && q) target.searchParams.set('q', q);
    if (filter && field) target.searchParams.set('branche', field);
    if (n > 1) target.searchParams.set('seite', String(n));
    if (names.length) target.searchParams.set('auswahl', names.join(','));
    return target;
  };
  const detail = (name: string) => {
    const target = new URL(url(name));
    if (plan.length) target.searchParams.set('plan', planText(plan));
    if (selected.length) target.searchParams.set('auswahl', selected.join(','));
    return target.href;
  };
  const toggle = (name: string) => {
    const added = selected.includes(name);
    if (!added && selected.length === 3) return null;
    const next = added ? selected.filter((x) => x !== name) : [...selected, name];
    return (
      <a className={portal.toggle} href={list(next).href + (next.length ? '#vergleich' : '#profile')}>
        {added ? (de ? 'Entfernen' : 'Remove') : de ? '+ Vergleichen' : '+ Compare'}
        <span className={portal.sr}> @{name}</span>
      </a>
    );
  };
  const main = (path: string) => inLanguage(webOrigin() + path, de);
  const studio = main('/studio/erweiterungen?bereich=sponsoring');
  const create = main('/kooperationen?neu=1');
  const empty = results && !q && !field && page === 1 && !results.items.length;
  const localeLink =
    area === 'pakete' || area === 'plan' || area === 'kampagnen'
      ? marketLink(area, plan, selected)
      : new URL(handle ? detail(handle) : list().href);
  if (area === 'pakete' || area === 'kampagnen')
    for (const key of ['q', 'id', 'minimum', 'waehrung', 'preis', 'tage', 'sortierung', 'branche', 'seite']) {
      const value = params[key];
      if (typeof value === 'string') localeLink.searchParams.set(key, value);
    }
  localeLink.searchParams.set('sprache', de ? 'en' : 'de');
  return (
    <>
      <header className={portal.head}>
        <Brand />
        <nav aria-label={de ? 'Sponsoring-Navigation' : 'Sponsorship navigation'}>
          <a href={localeLink.href} hrefLang={de ? 'en' : 'de'} lang={de ? 'en' : 'de'}>
            {de ? 'English' : 'Deutsch'}
          </a>
          <a className="btn" href={kit ? list().href : studio}>
            {kit ? (de ? 'Alle Profile' : 'All profiles') : de ? 'Media-Kit erstellen' : 'Create media kit'} ↗
          </a>
        </nav>
      </header>
      <main id="inhalt" className={styles.directory + ' ' + portal.page}>
        <nav aria-label={de ? 'Kampagnenplanung' : 'Campaign planning'} className={portal.tabs}>
          <a href={list(selected, 1, false).href} aria-current={area === 'creator' ? 'page' : undefined}>
            {de ? 'Creator' : 'Creators'}
          </a>
          <a
            href={marketLink('pakete', plan, selected).href}
            aria-current={area === 'pakete' ? 'page' : undefined}
          >
            {de ? 'Pakete' : 'Packages'}
          </a>
          <a
            href={marketLink('plan', plan, selected).href}
            aria-current={area === 'plan' ? 'page' : undefined}
          >
            {de ? 'Kampagnenplan' : 'Campaign plan'} <span>{plan.length}</span>
          </a>
          <a
            href={marketLink('kampagnen', plan, selected).href}
            aria-current={area === 'kampagnen' ? 'page' : undefined}
          >
            {de ? 'Marktplatz' : 'Marketplace'}
          </a>
        </nav>
        <Favourites origin={webOrigin()} de={de} home={list(selected, 1, false).href} />
        {area === 'kampagnen' && <MarketBoard {...common} params={params} types={types} />}
        {area === 'pakete' && <Catalogue {...common} params={params} types={types} detail={detail} />}
        {area === 'plan' && (
          <Campaign {...common} badPlan={!!params.plan && !planInput.success} detail={detail} />
        )}
        {kit && (
          <>
            <div className={styles.cover}>
              <span>OVATEO &nbsp; / &nbsp; MEDIA KIT</span>
              <h1>{kit.name}</h1>
              <div>
                @{kit.handle} &nbsp; {topics(kit.fields)}
              </div>
              {kit.stats && (
                <div className={styles.counts}>
                  <div>
                    <b>{kit.stats.followers}</b>
                    {de ? 'Follower' : 'Followers'}
                  </div>
                  <div>
                    <b>{kit.stats.posts}</b>
                    {de ? 'Beiträge' : 'Posts'}
                  </div>
                  <div>
                    <b>{kit.stats.episodes}</b>
                    {de ? 'Folgen' : 'Episodes'}
                  </div>
                </div>
              )}
            </div>
            <section className={styles.box}>
              <h2>{de ? 'Zusammenarbeit' : 'Partnerships'}</h2>
              <p className={styles.copy}>{kit.pitch}</p>
              {kit.stats && (
                <small>
                  {de
                    ? 'Von Ovateo gezählt · Aktive Follower und veröffentlichte Inhalte. Keine Schätzung der Werbereichweite.'
                    : 'Counted by Ovateo · Current followers and published content. These figures are not estimated ad reach.'}
                </small>
              )}
              {kit.audience && (
                <div className={styles.stack}>
                  <h3>{de ? 'Auf Ovateo gemessen · 30 Tage' : 'Measured on Ovateo · 30 days'}</h3>
                  <b>
                    {kit.audience.visits} {de ? 'Besuche' : 'visits'} · {kit.audience.members}{' '}
                    {de ? 'aktive Mitglieder' : 'active members'}
                  </b>
                  <small>
                    {kit.audience.from} – {kit.audience.to} ·{' '}
                    {de
                      ? 'Besuche können mehrfach zählen. Jedes aktive Mitglied zählt einmal.'
                      : 'Visits can repeat. Each active member counts once.'}
                  </small>
                </div>
              )}
              {kit.channels.map((x) => (
                <strong key={x.platform + x.title}>
                  {x.platform} · {x.title}
                </strong>
              ))}
              <div className={styles.actions}>
                {toggle(kit.handle)}
                <Favourite handle={kit.handle} de={de} />
                <a
                  className="btn primary"
                  href={
                    '/v1/sponsoring/kit.pdf?handle=' +
                    encodeURIComponent(kit.handle) +
                    '&lang=' +
                    (de ? 'de' : 'en')
                  }
                >
                  {de ? 'Media-Kit als PDF' : 'Download PDF'} ↓
                </a>
                <a className="btn" href={inLanguage(creatorUrl(webOrigin(), kit.handle), de)}>
                  {de ? 'Creator-Seite' : 'Creator page'} ↗
                </a>
              </div>
            </section>
            {!!kit.packages.length && (
              <>
                <h2>{de ? 'Sponsoring-Pakete' : 'Sponsorship packages'}</h2>
                <div className={styles.grid}>
                  {kit.packages.map((o) => (
                    <article className={styles.box} key={o.id}>
                      <h3>{o.title}</h3>
                      <small>
                        {de ? 'Lieferfrist' : 'Delivery'} · {o.delivery_days}{' '}
                        {de
                          ? o.delivery_days === 1
                            ? 'Tag'
                            : 'Tage'
                          : o.delivery_days === 1
                            ? 'day'
                            : 'days'}
                      </small>
                      {o.description && <p className={styles.copy}>{o.description}</p>}
                      <strong>
                        {o.prices.map((x) => formatPrice(x.amount_minor, x.currency)).join(' / ')}
                      </strong>
                      <AddPackage {...common} id={o.id} prices={o.prices} />
                      <a href={main('/anfragen/neu/' + kit.handle + '/' + o.id)} className="btn primary">
                        {de ? 'Briefing erstellen' : 'Start brief'} ↗
                      </a>
                    </article>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {results && (
          <>
            <div className={portal.hero}>
              <span>Ovateo &nbsp; / &nbsp; Sponsoring</span>
              <h1>
                {empty
                  ? de
                    ? 'Deine Marke sucht Creator?'
                    : 'Looking for creators?'
                  : de
                    ? 'Creator für deine Marke'
                    : 'Creators for your brand'}
              </h1>
              <p>
                {empty
                  ? de
                    ? 'Beschreibe deine Idee und lege dein Budget fest. Creator können sich mit einem passenden Angebot bewerben.'
                    : 'Share your idea and set a budget. Creators can apply with a package that fits your brief.'
                  : de
                    ? 'Vergleiche Media-Kits und Preise oder schreibe deine Kampagne für passende Creator aus.'
                    : 'Compare media kits and prices or invite creators to pitch for your campaign.'}
              </p>
              <div className={portal.ctas}>
                <a className="btn" href={create}>
                  {de ? 'Kampagne ausschreiben' : 'Post a campaign'} ↗
                </a>
                <OpenSection id="beispiel">{de ? 'Beispiel ansehen' : 'View example'}</OpenSection>
              </div>
              <svg className={portal.art} viewBox="0 0 400 340" aria-hidden="true" fill="none">
                <defs>
                  <linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="1">
                    <stop stopColor="#b5eafc" />
                    <stop offset=".44" stopColor="#a5a6ff" />
                    <stop offset="1" stopColor="#7663ff" />
                  </linearGradient>
                </defs>
                <g transform="rotate(-26 200 170)" stroke="url(#ribbon)" strokeWidth="1.6">
                  {Array.from({ length: 36 }, (_, i) => (
                    <ellipse
                      key={i}
                      cx={150 + i * 3}
                      cy={170}
                      rx={113}
                      ry={58 + i * 1.4}
                      transform={'rotate(' + i * 3 + ' ' + (150 + i * 3) + ' 170)'}
                    />
                  ))}
                </g>
              </svg>
            </div>
            {empty && (
              <section className={portal.empty}>
                <div>
                  <h2>{de ? 'Noch keine öffentlichen Media-Kits' : 'No public media kits yet'}</h2>
                  <p>
                    {de
                      ? 'Du kannst dein Briefing bereits ohne Konto vorbereiten. Als Creator kannst du jetzt dein Media-Kit veröffentlichen.'
                      : 'Prepare a brief without an account, or publish your media kit as a creator.'}
                  </p>
                </div>
                <OpenSection id="briefing">{de ? 'Briefing vorbereiten' : 'Prepare a brief'} →</OpenSection>
              </section>
            )}
            <Example de={de} create={create} />
            {!!selected.length && (
              <section id="vergleich" className={styles.stack}>
                <div className={styles.row}>
                  <h2>
                    {de ? 'Dein Vergleich' : 'Your comparison'} · {selected.length} / 3
                  </h2>
                  <a href={list([]).href + '#profile'}>{de ? 'Auswahl leeren' : 'Clear selection'}</a>
                </div>
                <div className={styles.grid}>
                  {selection.map((row, i) => (
                    <article className={styles.box} key={selected[i]}>
                      {row ? (
                        <>
                          <h3>
                            <a href={detail(row.handle)}>{row.name} ↗</a>
                          </h3>
                          <small>
                            @{row.handle}
                            {row.fields.length ? ' · ' + topics(row.fields) : ''}
                          </small>
                          {row.stats && (
                            <b>
                              {row.stats.followers} {de ? 'Follower' : 'followers'} · {row.stats.posts}{' '}
                              {de ? 'Beiträge' : 'posts'}
                            </b>
                          )}
                          {row.audience && (
                            <span>
                              {row.audience.visits} {de ? 'Besuche' : 'visits'} · {row.audience.members}{' '}
                              {de ? 'aktive Mitglieder' : 'active members'} · {de ? '30 Tage' : '30 days'}
                            </span>
                          )}
                          {row.channels.length > 0 && (
                            <span>{row.channels.map((c) => c.platform + ' · ' + c.title).join(' / ')}</span>
                          )}
                          {row.packages.length ? (
                            row.packages.map((o) => (
                              <div key={o.id} className={portal.offer}>
                                <b>{o.title}</b>
                                <span>
                                  {o.prices.map((p) => formatPrice(p.amount_minor, p.currency)).join(' / ')}
                                </span>
                                <small>
                                  {de ? 'Lieferfrist in Tagen' : 'Delivery in days'} · {o.delivery_days}
                                </small>
                                <AddPackage {...common} id={o.id} prices={o.prices} />
                              </div>
                            ))
                          ) : (
                            <p>{de ? 'Keine öffentlichen Pakete' : 'No public packages'}</p>
                          )}
                        </>
                      ) : (
                        <p>
                          {de
                            ? 'Dieses Media-Kit ist nicht mehr verfügbar.'
                            : 'This media kit is no longer available.'}
                        </p>
                      )}
                      {toggle(selected[i]!)}
                    </article>
                  ))}
                </div>
              </section>
            )}
            {!empty && (
              <section id="profile" className={styles.stack}>
                <div className={styles.row}>
                  <h2>{de ? 'Creator finden' : 'Find creators'}</h2>
                  {(results.items.length > 1 || selected.length > 0 || !!q || !!field || page > 1) && (
                    <small>{de ? 'Bis zu drei Profile vergleichen' : 'Compare up to three profiles'}</small>
                  )}
                </div>
                <form action={url()} role="search" className={portal.filter}>
                  {plan.length > 0 && <input type="hidden" name="plan" value={planText(plan)} />}
                  {selected.length > 0 && <input type="hidden" name="auswahl" value={selected.join(',')} />}
                  <input
                    className={styles.search}
                    defaultValue={q}
                    name="q"
                    maxLength={80}
                    type="search"
                    aria-label={de ? 'Creator suchen' : 'Search creators'}
                    placeholder={de ? 'Name, @Handle oder Stichwort' : 'Name, @handle or keyword'}
                  />
                  <select
                    className={styles.search}
                    name="branche"
                    aria-label={de ? 'Branche' : 'Category'}
                    defaultValue={field ?? ''}
                  >
                    <option value="">{de ? 'Alle Branchen' : 'All categories'}</option>
                    {CREATOR_TYPES.map((x) => (
                      <option key={x} value={x}>
                        {types[x] ?? x}
                      </option>
                    ))}
                  </select>
                  <button className="btn primary">{de ? 'Suchen' : 'Search'}</button>
                </form>
                {results.items.length ? (
                  <div className={styles.grid}>
                    {results.items.map((row) => (
                      <article key={row.handle} className={portal.person}>
                        <a className={styles.person} href={detail(row.handle)}>
                          <small>
                            @{row.handle}
                            {row.fields.length ? ' · ' + topics(row.fields) : ''}
                          </small>
                          <h3>{row.name}</h3>
                          <p>{row.pitch}</p>
                          <strong>{de ? 'Media-Kit ansehen' : 'View media kit'} ↗</strong>
                        </a>
                        <div className={styles.actions}>
                          <Favourite de={de} handle={row.handle} />
                          {!selected.includes(row.handle) && toggle(row.handle)}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className={portal.empty}>
                    <h3>{de ? 'Keine passenden Profile' : 'No matching profiles'}</h3>
                    <a href={list(selected, 1, false).href}>{de ? 'Filter zurücksetzen' : 'Clear filters'}</a>
                  </div>
                )}
                {(page > 1 || results.more) && (
                  <nav className={styles.actions} aria-label={de ? 'Weitere Profile' : 'More profiles'}>
                    {page > 1 && (
                      <a className="btn" href={list(selected, page - 1).href}>
                        ← {de ? 'Zurück' : 'Back'}
                      </a>
                    )}
                    {results.more && page < 10000 && (
                      <a className="btn" href={list(selected, page + 1).href}>
                        {de ? 'Weiter' : 'Next'} →
                      </a>
                    )}
                  </nav>
                )}
              </section>
            )}
          </>
        )}
        <Brief de={de} origin={webOrigin()} types={types} />
        <Guide de={de} help={main('/hilfe/artikel/marktplatz')} />
        <footer className={portal.foot}>
          <a href={main('/')}>Ovateo ↗</a>
          <a href={main(area === 'kampagnen' ? '/hilfe/artikel/marktplatz' : '/hilfe/artikel/sponsoring')}>
            {de ? 'Hilfe' : 'Help'}
          </a>
          <a href={main('/impressum')}>{de ? 'Impressum' : 'Legal notice'}</a>
          <a href={main('/datenschutz')}>{de ? 'Datenschutz' : 'Privacy'}</a>
        </footer>
      </main>
    </>
  );
}
