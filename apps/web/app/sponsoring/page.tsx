import { notFound } from 'next/navigation';
import { creatorUrl } from '@aera/core/page';
import type { Kit } from '@aera/core/ecosystem';
import { Brand } from '@/components/brand';
import styles from '@/components/ecosystem/ecosystem.module.css';
import { getLocale, getMessages, serverApi } from '@/lib/server';
import { webOrigin } from '@/lib/config';
import { formatPrice } from '@/lib/money';
import type { SearchParams } from '@/lib/paths';

type Directory = { items: Pick<Kit, 'name' | 'handle' | 'pitch' | 'fields'>[]; more: boolean };
export const metadata = { title: 'Sponsoring' };
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const [params, lang, t] = await Promise.all([searchParams, getLocale(), getMessages()]);
  const de = lang === 'de';
  const types: Record<string, string> = t.onboarding.types;
  const topics = (fields: string[]) => fields.map((x) => types[x] ?? x).join(' · ');
  const handle = typeof params.creator === 'string' ? params.creator : '';
  if (handle.length > 40) notFound();
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 80) : '';
  const page =
    typeof params.seite === 'string' && /^[1-9]\d{0,3}$/.test(params.seite) ? Number(params.seite) : 1;
  const link = (n: number) => '/sponsoring?' + new URLSearchParams({ q, seite: String(n) });
  const kit = handle ? await serverApi<Kit>('/sponsoring/kit?handle=' + encodeURIComponent(handle)) : null;
  const results = !handle
    ? await serverApi<Directory>('/sponsoring?' + new URLSearchParams({ q, page: String(page) }))
    : null;
  if (!kit && !results) notFound();
  return (
    <>
      <header className="mast">
        <Brand />
        <a className="btn" href={kit ? '/sponsoring' : '/entdecken'}>
          {kit ? (de ? 'Alle Profile' : 'All profiles') : de ? 'Entdecken' : 'Discover'}
        </a>
      </header>
      <main id="inhalt" className={styles.directory}>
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
              {kit.channels.map((x) => (
                <strong key={x.platform + x.title}>
                  {x.platform} · {x.title}
                </strong>
              ))}
              <div className={styles.actions}>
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
                <a className="btn" href={creatorUrl(webOrigin(), kit.handle)}>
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
                      <a href={'/anfragen/neu/' + kit.handle + '/' + o.id} className="btn primary">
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
            <div className={styles.intro}>
              <b>OVATEO &nbsp; / &nbsp; SPONSORING</b>
              <h1>{de ? 'Creator für deine Marke' : 'Creators for your brand'}</h1>
              <p>
                {de
                  ? 'Lies die Media-Kits, vergleiche Pakete und schicke dein Briefing direkt an den Creator.'
                  : 'Explore media kits, compare packages and send your brief directly to the creator.'}
              </p>
            </div>
            <form className={styles.actions} action="/sponsoring" role="search">
              <input
                className={styles.search}
                defaultValue={q}
                name="q"
                maxLength={80}
                type="search"
                aria-label={de ? 'Creator suchen' : 'Search creators'}
                placeholder={de ? 'Name, Handle oder Stichwort' : 'Name, handle or keyword'}
              />
              <button className="btn primary">{de ? 'Suchen' : 'Search'}</button>
            </form>
            {results.items.length ? (
              <div className={styles.grid}>
                {results.items.map((row) => (
                  <a className={styles.person} href={'/sponsoring?creator=' + row.handle} key={row.handle}>
                    <small>
                      @{row.handle} · {topics(row.fields)}
                    </small>
                    <h2>{row.name}</h2>
                    <p>{row.pitch}</p>
                    <strong>{de ? 'Media-Kit ansehen' : 'View media kit'} ↗</strong>
                  </a>
                ))}
              </div>
            ) : (
              <section className={styles.box}>
                <h2>
                  {q || page > 1
                    ? de
                      ? 'Keine passenden Profile'
                      : 'No matches'
                    : de
                      ? 'Noch keine öffentlichen Media-Kits'
                      : 'No public media kits yet'}
                </h2>
                <div>
                  {q || page > 1 ? (
                    <a href="/sponsoring">{de ? 'Alle Profile' : 'All profiles'}</a>
                  ) : (
                    <a className="btn" href="/studio/erweiterungen?bereich=sponsoring">
                      {de ? 'Eigenes Media-Kit erstellen' : 'Create a media kit'}
                    </a>
                  )}
                </div>
              </section>
            )}
            <nav className={styles.actions} aria-label={de ? 'Weitere Profile' : 'More profiles'}>
              {page > 1 && (
                <a className="btn" href={link(page - 1)}>
                  ← {de ? 'Zurück' : 'Back'}
                </a>
              )}
              {results.more && (
                <a className="btn" href={link(page + 1)}>
                  {de ? 'Weiter' : 'Next'} →
                </a>
              )}
            </nav>
          </>
        )}
      </main>
    </>
  );
}
