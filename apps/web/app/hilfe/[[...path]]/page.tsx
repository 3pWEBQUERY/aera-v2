import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/icons';
import { helpOrigin, webOrigin } from '@/lib/config';
import { platformUrls } from '@/lib/platform-seo';
import { previewRobots } from '@/lib/search-preview';
import { textParam, type SearchParams } from '@/lib/paths';
import { helpContent, videoLocale, videoTime, type Article } from '../inhalt';
import { LanguageSwitch } from '@/components/i18n';
import { getMessages, getLocale } from '@/lib/server';
import { formatLocale } from '@aera/core/translation';
import { HelpHeader, HelpSearch, TopicGrid } from '../widgets';
import { VideoGuide } from '../video-guide';
import '../help.css';

type Props = { params: Promise<{ path?: string[] }>; searchParams: SearchParams };

async function resolve(path: string[] = []) {
  const messages = await getMessages();
  const t = messages.help;
  const { articles, topics, popular, search, guides } = helpContent(t);
  const [kind, slug] = path;
  const home = !path.length;
  const library = path.length === 1 && kind === 'anleitungen';
  const results = path.length === 1 && kind === 'suche';
  const article = kind === 'artikel' && path.length === 2 ? articles.find((a) => a.slug === slug) : undefined;
  const topic = topics.find(
    (t) => t.slug === (article?.topic ?? (kind === 'thema' && path.length === 2 ? slug : undefined)),
  );
  if (!home && !results && !topic && !library) notFound();
  return {
    home,
    library,
    guides,
    article,
    topic,
    results,
    t,
    messages,
    popular,
    search,
    title: article?.title ?? topic?.title ?? (library ? t.guides.title : results ? t.search : t.label),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { path } = await params;
  const { title, article, library, results, t } = await resolve(path);
  const locale = await getLocale();
  const url = helpOrigin() + '/' + (path ?? []).join('/');
  const alternates = results ? undefined : await platformUrls(url);
  const description = article?.intro ?? (library ? t.guides.description : t.description);
  return {
    title,
    description,
    alternates,
    robots: results ? { index: false } : previewRobots,
    openGraph: {
      title,
      description,
      url: alternates?.canonical ?? url,
      images: [
        helpOrigin() +
          (article?.video ? `/tutorials/${article.video.id}-${videoLocale(locale)}.webp` : '/hilfe.webp'),
      ],
      locale: formatLocale(locale).replace('-', '_'),
    },
  };
}

function ArticleList({ items }: { items: Article[] }) {
  return (
    <ul className="hc-list">
      {items.map((a) => (
        <li key={a.slug}>
          <a href={'/artikel/' + a.slug}>
            <span>{a.title}</span>
            {a.video && (
              <span className="hc-runtime">
                <Icon name="play" size={16} />
                {videoTime(a.video.duration)}
              </span>
            )}
            <Icon name="forth" size={22} />
          </a>
        </li>
      ))}
    </ul>
  );
}

export default async function Page({ params, searchParams }: Props) {
  const { home, topic, article, library, guides, results, title, t, messages, popular, search } =
    await resolve((await params).path);
  const query = textParam((await searchParams).q).slice(0, 120);
  const found = results && query ? search(query) : [];
  const origin = webOrigin();
  const language = videoLocale(await getLocale());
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
                  {t.title[0]}
                  <br />
                  {t.title[1]}
                </h1>
                <HelpSearch />
              </div>
              <div className="hc-shortcuts">
                <a className="hc-explore" href="#themen">
                  <Icon name="forth" size={24} />
                  {t.browse}
                </a>
                <a className="hc-watch" href="/anleitungen">
                  <Icon name="play" size={19} />
                  {t.guides.title}
                </a>
              </div>
            </section>
            <div className="hc-body">
              <TopicGrid />
              <section id="beliebt">
                <h2>{t.top}</h2>
                <ArticleList items={popular} />
              </section>
            </div>
          </>
        ) : (
          <div className={'hc-body hc-content' + (library || article?.video ? ' hc-wide' : '')}>
            <nav className="hc-path" aria-label={t.breadcrumb}>
              <a href="/">{t.label}</a>
              <Icon name="right" size={15} />
              {article?.video ? (
                <a href="/anleitungen">{t.guides.title}</a>
              ) : article && topic ? (
                <a href={'/thema/' + topic.slug}>{topic.title}</a>
              ) : (
                <span>{title}</span>
              )}
              {(library || article?.video) && <LanguageSwitch className="hc-lang" />}
            </nav>
            {library ? (
              <>
                <h1>{title}</h1>
                <p className="hc-lead">{t.guides.description}</p>
                <ul className="hc-videos">
                  {guides.map(({ slug, category, title, video }) => (
                    <li key={slug}>
                      <a href={'/artikel/' + slug}>
                        <div className="hc-cover">
                          <img
                            src={`/tutorials/${video.id}-${language}.webp`}
                            width={1280}
                            height={720}
                            alt=""
                            loading="lazy"
                          />
                          <span className="hc-runtime">
                            <Icon name="play" size={16} />
                            {videoTime(video.duration)}
                          </span>
                        </div>
                        <span>{category}</span>
                        <h2>{title}</h2>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : article && topic ? (
              <>
                <article>
                  <h1>{article.title}</h1>
                  <p className="hc-lead">{article.intro}</p>
                  {article.video ? (
                    <VideoGuide
                      key={language}
                      video={article.video}
                      language={language}
                      title={article.title}
                      steps={article.steps}
                    />
                  ) : (
                    <ol>
                      {article.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  )}
                  {article.hint && <aside>{article.hint}</aside>}
                  {article.video?.id === 'tutorial' && (
                    <a className="hc-action" href={origin + '/registrieren'}>
                      {messages.signIn.creatorPage}
                      <Icon name="external" />
                    </a>
                  )}
                  <a className="hc-action" href={origin + article.path}>
                    {article.action}
                    <Icon name="external" />
                  </a>
                </article>
                <h2>
                  {t.more} «{topic.title}»
                </h2>
                <ArticleList items={topic.articles.filter((a) => a.slug !== article.slug)} />
              </>
            ) : topic ? (
              <>
                <h1>{topic.title}</h1>
                <ArticleList items={topic.articles} />
              </>
            ) : (
              <>
                <h1>{t.find}</h1>
                <HelpSearch initial={query} />
                <h2>
                  {!query
                    ? t.top
                    : found.length === 0
                      ? t.noResults + ' «' + query + '»'
                      : found.length + ' ' + t.results + ' «' + query + '»'}
                </h2>
                {query && !found.length && (
                  <p>
                    {t.tryAgain} <a href="/#themen">{t.all}</a>.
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
          <h2>{t.questions}</h2>
          <p>{t.tell}</p>
          <a className="hc-action" href={'mailto:' + support}>
            <Icon name="inbox" />
            {support}
          </a>
        </div>
        <nav aria-label={t.links}>
          <a href={origin}>Ovateo</a>
          <a href={origin + '/studio'}>Studio</a>
          <a href={origin + '/datenschutz'}>{messages.home.footer.privacy}</a>
          <a href={origin + '/impressum'}>{messages.home.footer.imprint}</a>
          <LanguageSwitch className="" />
        </nav>
      </footer>
    </div>
  );
}
