import { recommendationsFor, type Destination } from '@aera/core/website';
import type { PageLocale } from '@aera/core/translation';
import { Icon } from '../icons';
import { PostCard } from './post-card';
import { previewLink } from './preview-link';
import { Slider, SliderSection } from './slider';
import styles from './post-recommendations.module.css';

const headings = {
  de: { similar: 'Ähnliche Posts', popular: 'Beliebte Posts' },
  en: { similar: 'Similar posts', popular: 'Popular posts' },
  es: { similar: 'Publicaciones similares', popular: 'Publicaciones populares' },
  fr: { similar: 'Publications similaires', popular: 'Publications populaires' },
  it: { similar: 'Post simili', popular: 'Post popolari' },
  nl: { similar: 'Vergelijkbare berichten', popular: 'Populaire berichten' },
  pt: { similar: 'Publicações semelhantes', popular: 'Publicações populares' },
};

export function PostRecommendations({
  targets = [],
  current,
  recommendations = recommendationsFor(targets, current),
  home,
  postHref,
  archiveHref,
  locale = 'de',
  navigate,
  discussion = true,
  sliderSize,
  sliderRadius = 28,
}: {
  targets?: Destination[];
  current: string;
  recommendations?: ReturnType<typeof recommendationsFor>;
  home: string;
  postHref?: (slug: string) => string;
  archiveHref?: string;
  locale?: PageLocale;
  navigate?: (key: string, tag?: string, comments?: boolean) => void;
  discussion?: boolean;
  sliderSize?: number;
  sliderRadius?: number;
}) {
  if (!recommendations.similar.length && !recommendations.popular.length) return null;
  const base = home.replace(/\/$/, '');
  const archive = archiveHref ?? base + '/beitraege';
  const popular = archive + (archive.includes('?') ? '&' : '?') + 'sort=popular';
  return (
    <div className={styles.rows}>
      {(['similar', 'popular'] as const).map((group) => {
        const posts = recommendations[group];
        if (!posts.length) return null;
        const title = headings[locale][group];
        return (
          <section key={current + group} aria-label={title}>
            <SliderSection
              heading={
                <h2 className={styles.heading}>
                  <a href={group === 'popular' ? popular : archive} {...previewLink('hub:posts', navigate)}>
                    {title}
                    <Icon name="right" size={19} />
                  </a>
                </h2>
              }
            >
              <Slider
                className={styles.track}
                label={title}
                cols={3}
                sliderNav="title"
                sliderSize={sliderSize}
                sliderRadius={sliderRadius}
              >
                {posts.map((d) => (
                  <PostCard
                    key={d.key}
                    d={d}
                    b={{
                      id: group,
                      kind: 'posts',
                      title,
                      visible: true,
                      view: 'slider',
                      dateStyle: 'written',
                    }}
                    href={postHref ? postHref(d.path.slice('/beitrag/'.length)) : base + d.path}
                    navigate={navigate}
                    discussion={discussion}
                    fallback={
                      <div className={styles.cover} aria-hidden="true">
                        {d.locked ? <Icon name="lock" size={32} /> : <span>{d.excerpt || d.title}</span>}
                      </div>
                    }
                  />
                ))}
              </Slider>
            </SliderSection>
          </section>
        );
      })}
    </div>
  );
}
