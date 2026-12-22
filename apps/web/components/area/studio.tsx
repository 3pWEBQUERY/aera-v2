'use client';
import { useMessages } from '../i18n';
import { useArea } from './area';
import { FeatureSwitches } from './boxes';
import { Head, Status } from './head';
import { Progress } from './progress';
import { accessOf, Offers } from './sections';

/** Vorläufiges Studio: Stand, Beiträge, Angebote und Funktionen. Navigation und Editoren folgen (SN, ST). */
export function Studio() {
  const t = useMessages().area;
  const { data, open } = useArea();
  return (
    <>
      <Head view="studio">
        <Status />
      </Head>
      <main id="inhalt" className="column studio">
        <div>
          <h1>{t.studio}</h1>
          <p className="sub">{t.studioView.lead}</p>
        </div>
        <Progress />
        <section className="panel" aria-labelledby="studio-posts">
          <header className="between">
            <h2 id="studio-posts">{t.sections.posts}</h2>
            <button type="button" className="btn small" onClick={() => open({ kind: 'post' })}>
              {t.morePost}
            </button>
          </header>
          <div className="inner">
            {data.posts.length ? (
              <ul className="rows">
                {data.posts.map((post) => (
                  <li key={post.id} className="between">
                    <div>
                      <strong>{post.title || t.untitled}</strong>
                      <small>
                        {post.status === 'draft' ? t.isDraft : t.studioView.access[accessOf(post)]}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="btn small"
                      aria-label={`${post.title || t.untitled}: ${t.edit}`}
                      onClick={() => open({ kind: 'post', id: post.id })}
                    >
                      {t.edit}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sub">{t.empty.posts[1]}</p>
            )}
          </div>
        </section>
        <section className="panel" aria-labelledby="studio-offers">
          <header>
            <h2 id="studio-offers">{t.studioView.offers}</h2>
          </header>
          <div className="inner cpage">
            <div>
              <Offers />
            </div>
          </div>
        </section>
        <section className="panel" aria-labelledby="studio-features">
          <header>
            <h2 id="studio-features">{t.studioView.functions}</h2>
            <p className="sub">{t.studioView.functionsText}</p>
          </header>
          <div className="inner">
            <FeatureSwitches />
          </div>
        </section>
      </main>
    </>
  );
}
