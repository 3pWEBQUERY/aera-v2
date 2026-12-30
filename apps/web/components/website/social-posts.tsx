'use client';
import type { Destination, SocialProfile } from '@aera/core/website';
import type { CSSProperties } from 'react';
import { cardImagePath, glassPath } from '@/lib/images';
import type { PostView, PublicPage } from '@/lib/types';
import type { FeedChange } from '../feed-actions';
import { FeedPost } from '../feed-post';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { behindGlass, firstImage, LockLabel, POST_ICONS, PostTiles } from '../post-tiles';
import { Sponsorship } from '../sponsorship';
import { previewLink } from './preview-link';
import s from './social-profile.module.css';

export interface SocialData {
  posts: PostView[];
  saved: string[];
  cursor: string | null;
  platform: string;
  discussion: boolean;
  signedIn: boolean;
  owner: boolean;
  active?: string;
}
export type SocialSource = Pick<
  PublicPage,
  'creator' | 'theme' | 'tiers' | 'group_offers' | 'live' | 'courses' | 'products' | 'bundles'
>;

type Card = Destination & { post?: PostView };
function tile(post: PostView): Card {
  const image = post.has_access && firstImage(post.media);
  const blur = behindGlass(post);
  return {
    key: 'post:' + post.id,
    group: '',
    path: '/beitrag/' + post.slug,
    title: post.title,
    locked: !post.has_access,
    img: image || undefined,
    blurredImg: blur?.media_id,
    post,
    sponsor_name: post.sponsor_name,
  };
}

export function SocialPosts({
  source,
  home,
  profile,
  data,
  previewPosts,
  navigate,
  feed,
  changed,
  onChange,
}: {
  source: SocialSource;
  home: string;
  profile: SocialProfile;
  data?: SocialData;
  previewPosts: Destination[];
  navigate?: (key: string) => void;
  feed: boolean;
  changed: Record<string, FeedChange>;
  onChange: (id: string, patch: FeedChange) => void;
}) {
  const t = useMessages(),
    locale = useLocale();
  const display = { ...source.theme.post_display, view: 'feed' as const };
  if (feed && data)
    return (
      <div className={s.feed}>
        <PostTiles display={display}>
          {data.posts.map((post) => {
            const path = '/beitrag/' + post.slug,
              href = home + path;
            return (
              <FeedPost
                key={post.id}
                post={{
                  ...post,
                  ...(!data.discussion && { comments_enabled: false, comment_count: null }),
                  reactions: changed[post.id]?.reactions ?? post.reactions,
                }}
                by={source.creator}
                display={display}
                t={t}
                locale={locale}
                heading="h2"
                href={href}
                tag={(name) => home + '?' + new URLSearchParams({ schlagwort: name })}
                signIn={
                  data.platform +
                  '/anmelden?weiter=' +
                  encodeURIComponent('/c/' + source.creator.handle + path)
                }
                report={data.platform + '/melden?' + new URLSearchParams({ adresse: href })}
                signedIn={data.signedIn}
                saved={changed[post.id]?.saved ?? data.saved.includes(post.id)}
                onChange={(patch) => onChange(post.id, patch)}
              />
            );
          })}
        </PostTiles>
      </div>
    );
  const cards: Card[] = data ? data.posts.map(tile) : previewPosts;
  return (
    <div
      className={feed ? s.previewFeed : s.grid}
      style={
        {
          '--columns': profile.columns ?? 3,
          '--phone': profile.phoneColumns ?? 2,
          '--ratio': profile.ratio === 'portrait' ? '4/5' : '1',
        } as CSSProperties
      }
    >
      {cards.map((d) => {
        const { post } = d;
        const crop = profile.crops?.find((c) => c.post === d.key);
        const blur = post?.locked && behindGlass(post);
        const image = blur ? glassPath(blur) : cardImagePath(d);
        const label = d.title || t.area.untitled;
        const alt = post?.media.find((m) => m.id === d.img)?.alt_text;
        return (
          <a
            key={d.key}
            href={home + d.path}
            {...previewLink(d.key, navigate)}
            className={s.tile}
            data-locked={d.locked || undefined}
          >
            {feed && (
              <strong>
                {source.creator.name} · {d.desc}
              </strong>
            )}
            <span className={s.art}>
              {image && (
                <img
                  src={image}
                  alt={alt && alt !== label ? alt : ''}
                  loading="lazy"
                  style={{ objectPosition: crop ? crop.x + '% ' + crop.y + '%' : undefined }}
                />
              )}
              {post?.pinned && (
                <span className={s.pin}>
                  <Icon name="pin" size={18} />
                  <span className="vh">{t.studio.pinned}</span>
                </span>
              )}
              {d.locked ? (
                <span className={s.lock}>
                  <Icon name="lock" />
                  {post ? <LockLabel post={post} t={t} price /> : t.site.locked}
                </span>
              ) : (
                post &&
                (!image || post.type !== 'image') && (
                  <span className={s.kind}>
                    <Icon name={post.type === 'video' ? 'play' : POST_ICONS[post.type]} size={19} />
                  </span>
                )
              )}
              {!feed && <strong className={image || d.locked ? 'vh' : s.words}>{label}</strong>}
              {d.sponsor_name && (
                <span className={s.ad}>
                  <Sponsorship name={d.sponsor_name} />
                </span>
              )}
            </span>
            {feed && (
              <>
                <strong>{label}</strong>
                {!d.locked && d.excerpt && <p>{d.excerpt}</p>}
                <span>
                  <Icon name="heart" size={17} /> {d.likes} <Icon name="comment" size={17} /> {d.comments}
                </span>
              </>
            )}
          </a>
        );
      })}
    </div>
  );
}
