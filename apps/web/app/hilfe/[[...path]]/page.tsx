import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/icons';
import { helpOrigin, webOrigin } from '@/lib/config';
import { textParam, type SearchParams } from '@/lib/paths';
import { articles, topics, popular, search, type Article } from '../inhalt';
import { HelpHeader, HelpSearch, TopicGrid } from '../widgets';
import '../help.css';

type Props = { params: Promise<{ path?: string[] }>; searchParams: SearchParams };

function resolve(path: string[] = []) {
  const [kind, slug] = path;
  const home = !path.length;
  const results = path.length === 1 && kind === 'suche';
  const article = kind === 'artikel' && path.length === 2 ? articles.find((a) => a.slug === slug) : undefined;
  const topic = topics.find(
    (t) => t.slug === (article?.topic ?? (kind === 'thema' && path.length === 2 ? slug : undefined)),
  );
  if (!home && !results && !topic) notFound();
  return {
    home,
    article,
    topic,
    results,
    title: article?.title ?? topic?.title ?? (results ? 'Suche' : 'Hilfecenter'),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { path } = await params;
  const { title, article, results } = resolve(path);
  const url = helpOrigin() + '/' + (path ?? []).join('/');
  const description =
    article?.intro ??
    'Deutschsprachige Anleitungen für Creator und Mitglieder zu deiner Seite, Mitgliedschaften und deinem Konto bei Ovateo.';
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: results ? { index: false } : undefined,
    openGraph: { title, description, url, images: [helpOrigin() + '/hilfe.webp'], locale: 'de_CH' },
  };
}

function ArticleList({ items }: { items: Article[] }) {
  return (
    <ul className="hc-list">
      {items.map((a) => (
        <li key={a.slug}>
          <a href={'/artikel/' + a.slug}>
            {a.title}
            <Icon name="forth" size={22} />
          </a>
        </li>
      ))}
    </ul>
  );
}

export default async function Page({ params, searchParams }: Props) {
  const { home, topic, article, results, title } = resolve((await params).path);
  const query = textParam((await searchParams).q).slice(0, 120);
  const found = results && query ? search(query) : [];
  const origin = webOrigin();
  const support = process.env.SUPPORT_EMAIL || 'support@ovateo.com';
  return (
    <div className="hc">
      <HelpHeader home={home} origin={origin} />
      <main id="inhalt">
        {home ? (
          <>
            <section className="hc-hero">
              <div className="hc-intro">
                <h1>
                  Wie können wir
                  <br />
                  dir helfen?
                </h1>
                <HelpSearch />
              </div>
              <a className="hc-explore" href="#themen">
                <Icon name="forth" size={24} />
                Themen entdecken
              </a>
            </section>
            <div className="hc-body">
              <TopicGrid />
              <section id="beliebt">
                <h2>Top-Artikel</h2>
                <ArticleList items={popular} />
              </section>
            </div>
          </>
        ) : (
          <div className="hc-body hc-content">
            <nav className="hc-path" aria-label="Brotkrumen">
              <a href="/">Hilfecenter</a>
              <Icon name="right" size={15} />
              {article && topic ? <a href={'/thema/' + topic.slug}>{topic.title}</a> : <span>{title}</span>}
            </nav>
            {article && topic ? (
              <>
                <article>
                  <h1>{article.title}</h1>
                  <p className="hc-lead">{article.intro}</p>
                  <ol>
                    {article.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  {article.hint && <aside>{article.hint}</aside>}
                  <a className="hc-action" href={origin + article.path}>
                    {article.action}
                    <Icon name="external" />
                  </a>
                </article>
                <h2>Weitere Artikel zu «{topic.title}»</h2>
                <ArticleList items={topic.articles.filter((a) => a.slug !== article.slug)} />
              </>
            ) : topic ? (
              <>
                <h1>{topic.title}</h1>
                <ArticleList items={topic.articles} />
              </>
            ) : (
              <>
                <h1>Hilfecenter durchsuchen</h1>
                <HelpSearch initial={query} />
                <h2>
                  {!query
                    ? 'Top-Artikel'
                    : found.length === 0
                      ? 'Keine Treffer für «' + query + '»'
                      : found.length + ' Treffer für «' + query + '»'}
                </h2>
                {query && !found.length && (
                  <p>
                    Probiere ein kürzeres Stichwort oder <a href="/#themen">durchsuche alle Themen</a>.
                  </p>
                )}
                <ArticleList items={query ? found : popular} />
              </>
            )}
          </div>
        )}
      </main>
      <footer id="kontakt">
        <div>
          <h2>Noch Fragen?</h2>
          <p>Schreib uns, an welcher Stelle du Hilfe brauchst.</p>
          <a className="hc-action" href={'mailto:' + support}>
            <Icon name="inbox" />
            {support}
          </a>
        </div>
        <nav aria-label="Weitere Links">
          <a href={origin}>Ovateo</a>
          <a href={origin + '/studio'}>Studio</a>
          <a href={origin + '/datenschutz'}>Datenschutz</a>
          <a href={origin + '/impressum'}>Impressum</a>
        </nav>
      </footer>
    </div>
  );
}
