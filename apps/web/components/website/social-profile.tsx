'use client';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Block, Destination, SocialProfile, SocialTab } from '@aera/core/website';
import { formatLocale } from '@aera/core/translation';
import { useHydrated } from '../use-hydrated';
import { useSocialPosts } from './social-pagination';
import { cardImagePath, imagePath, mediaPath } from '@/lib/images';
import { pagePath } from '@/lib/paths';

import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import type { FeedChange } from '../feed-actions';
import { JoinButton } from '../join';
import { archiveLabels } from './archive-labels';
import { previewLink } from './preview-link';
import { RoomCardContent } from './room-card';
import { SocialClub } from './social-club';
import { socialLabels } from './social-labels';
import { SocialPosts, type SocialData, type SocialSource } from './social-posts';
import s from './social-profile.module.css';

const icons: Record<SocialTab, IconName> = {
  gallery: 'art',
  feed: 'posts',
  club: 'comment',
  chat: 'chat',
  events: 'calendar',
  shop: 'shop',
  courses: 'library',
  membership: 'memberships',
  live: 'stream_tools',
};
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
type Props = {
  block: Block;
  profile: SocialProfile;
  source: SocialSource;
  home: string;
  slug: string;
  titleStyle: CSSProperties;
  targets: Destination[];
  data?: SocialData;
  navigate?: (key: string) => void;
  message?: ReactNode;
  links?: ReactNode;
  channels?: ReactNode;
  actions?: ReactNode;
  events: { heading: string; body: string }[];
  panels: Partial<Record<'shop' | 'courses' | 'membership' | 'live', ReactNode>>;
};

export function SocialProfileView({
  block: b,
  profile,
  source,
  home,
  slug,
  titleStyle,
  targets,
  data,
  navigate,
  message,
  links,
  channels,
  actions,
  events,
  panels,
}: Props) {
  const t = useMessages(),
    locale = useLocale(),
    l = socialLabels[locale];
  const { creator } = source;
  const { handle } = creator;
  const platform = data?.platform ?? '';
  const ready = useHydrated();
  const panel = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const [note, setNote] = useState('');
  const [selected, setSelected] = useState<string | undefined>(data?.active);
  const { posts, cursor, pending, failed, loadMore } = useSocialPosts(handle, data);
  const [changed, update] = useState<Record<string, FeedChange>>({});
  const catalog = data ? [] : targets.filter((d) => d.key.startsWith('post:')).slice(0, 12);
  const board = targets.find(
    (d) => d.key.startsWith('board:') && !d.locked && (!profile.board || d.key === profile.board),
  );
  const rooms = targets.filter((d) => d.key.startsWith('room:') && !d.locked);
  const highlights = profile.highlights.flatMap((key) => targets.filter((d) => d.key === key));
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = events
    .filter(
      (e) => e.body >= today && /^\d{4}-\d{2}-\d{2}$/.test(e.body) && Number.isFinite(Date.parse(e.body)),
    )
    .sort((a, b) => a.body.localeCompare(b.body));
  const sessions = source.group_offers.filter((e) => e.starts_at.slice(0, 10) >= today);
  const havePosts = !!(posts.length || catalog.length);
  const available: Record<SocialTab, boolean> = {
    gallery: havePosts,
    feed: havePosts,
    club: !!board,
    chat: !!rooms.length,
    events: !!(upcoming.length || sessions.length),
    live: !!source.live.length,
    shop: !!(source.products.length || source.bundles.length),
    courses: !!source.courses.length,
    membership: !!panels.membership,
  };
  const tabs = profile.tabs.filter((tab) => available[tab.key]);
  const active =
    tabs.find((tab) => tab.key === selected) ?? tabs.find((tab) => tab.key === profile.start) ?? tabs[0];
  const key = active?.key;
  const path = slug ? '/' + slug : '';
  const shareUrl = home + path + (key ? '?ansicht=' + key : '');
  const follow =
    platform +
    '/folgen/' +
    handle +
    '?zurueck=' +
    encodeURIComponent(pagePath(handle, path) + (key ? '?ansicht=' + key : ''));
  const avatar = b.avatar ? mediaPath(b.avatar) : creator.avatar && imagePath(creator.avatar);
  const title = b.title || creator.name;
  const member = !!creator.membership_tier_id;
  const own = data?.owner;
  const club = tabs.some((tab) => tab.key === 'club');
  const showMembership = profile.showMembership !== false && source.tiers.length > 0;

  useEffect(() => {
    if (!data) return;
    const back = () => setSelected(new URL(location.href).searchParams.get('ansicht') ?? undefined);
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [data]);

  function choose(tab: SocialTab) {
    if (details.current?.open) {
      details.current.open = false;
      details.current.querySelector('summary')?.focus();
    }
    if (key === tab) return;
    if (data) {
      const url = new URL(location.href);
      url.searchParams.set('ansicht', tab);
      history.pushState(null, '', url);
    }
    setSelected(tab);
    setNote('');
  }

  async function share() {
    if (!data) return;
    try {
      if (navigator.share) await navigator.share({ title, url: shareUrl });
      else {
        await navigator.clipboard.writeText(shareUrl);
        setNote(t.postDisplay.feed.copied);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setNote(t.area.copyFailed(shareUrl));
    }
  }
  const tabButton = (tab: SocialProfile['tabs'][number]) => (
    <button
      key={tab.key}
      type="button"
      disabled={!ready}
      aria-controls={panel}
      aria-pressed={tab.key === key}
      onClick={() => choose(tab.key)}
    >
      <Icon name={icons[tab.key]} size={17} />
      {tab.label?.trim() || l[tab.key]}
    </button>
  );
  const date = new Intl.DateTimeFormat(formatLocale(locale), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const secondary = tabs.slice(4);
  return (
    <div className={s.profile} data-social={profile.variant}>
      {b.img && (
        <div
          className={s.cover}
          style={
            {
              '--cover-height': profile.coverHeight && profile.coverHeight + 'px',
              '--phone-cover-height': profile.phoneCoverHeight && profile.phoneCoverHeight + 'px',
              '--focus': (b.focalX ?? 50) + '% ' + (b.focal ?? 50) + '%',
              '--mobile':
                (profile.phoneFocalX ?? b.focalX ?? 50) + '% ' + (profile.phoneFocal ?? b.focal ?? 50) + '%',
              '--zoom': (b.imageZoom ?? 100) / 100,
            } as CSSProperties
          }
        >
          <img src={mediaPath(b.img)} alt={b.alt ?? ''} />
        </div>
      )}
      <div className={s.inner}>
        <div className={s.intro}>
          <div className={s.identity}>
            <span className={s.avatar} aria-hidden="true">
              {avatar ? <img alt="" src={avatar} /> : initials(title)}
            </span>
            <div className={s.name}>
              <span>@{handle}</span>
              <h1 style={titleStyle}>{title}</h1>
              {b.kicker && <span>{b.kicker}</span>}
            </div>
            {profile.showShare !== false && (
              <button
                className={s.share}
                type="button"
                aria-label={l.share}
                title={l.share}
                onClick={share}
                disabled={!data || !ready}
              >
                <Icon name="share" size={21} />
              </button>
            )}
          </div>
          {note && <div role="status">{note}</div>}
          {b.text && <p className={s.bio}>{b.text}</p>}
          <div className={s.controls}>
            {own ? (
              <>
                <a className="action" href={platform + '/seite?aufgabe=new_post'}>
                  <Icon name="plus" size={17} />
                  {t.area.editor.newPost}
                </a>
                <a className="action subtle" href={platform + '/studio/website'}>
                  {l.edit}
                </a>
              </>
            ) : (
              <>
                {b.showFollow !== false &&
                  (creator.following || member ? (
                    <a className="action subtle" href={data ? follow : undefined}>
                      <Icon name="bell" size={17} />
                      {creator.following ? t.site.following : t.member.isMember}
                    </a>
                  ) : !data ? (
                    <button type="button" className="action" disabled>
                      {t.page.follow}
                    </button>
                  ) : data.signedIn ? (
                    <a className="action" href={follow}>
                      {t.page.follow}
                    </a>
                  ) : (
                    <JoinButton creator={creator} className="action" href={follow}>
                      {t.page.follow}
                    </JoinButton>
                  ))}
                {member && club && key !== 'club' && (
                  <button className="action" type="button" onClick={() => choose('club')}>
                    {l.club}
                  </button>
                )}
                {showMembership &&
                  (member ? (
                    <a className="action subtle" href={data ? platform + '/mitgliedschaften' : undefined}>
                      {t.library.manage}
                    </a>
                  ) : tabs.some((tab) => tab.key === 'membership') ? (
                    <button
                      className="action subtle"
                      type="button"
                      onClick={() => {
                        choose('membership');
                        document.getElementById(panel)?.scrollIntoView({ block: 'start' });
                      }}
                    >
                      {t.page.join}
                    </button>
                  ) : (
                    <a
                      className="action subtle"
                      href={home + '/mitgliedschaft'}
                      {...previewLink('hub:club', navigate)}
                    >
                      {t.page.join}
                    </a>
                  ))}
                {message}
              </>
            )}
          </div>
          {channels}
          {actions}
          {links && <div className={s.links}>{links}</div>}
        </div>
        {highlights.length > 0 && (
          <nav className={s.highlights} aria-label={l.highlights}>
            {highlights.map((d) => {
              const first =
                !data && targets.find((post) => post.parents?.includes(d.key) && !post.locked && post.img);
              const image = cardImagePath(first || d, 'thumbnail');
              return (
                <a key={d.key} href={home + d.path} {...previewLink(d.key, navigate)}>
                  <span aria-hidden="true">
                    {image ? <img src={image} loading="lazy" alt="" /> : initials(d.title)}
                  </span>
                  {d.title}
                </a>
              );
            })}
          </nav>
        )}
        {tabs.length > 0 && (
          <nav className={s.tabs} aria-label={l.sections}>
            {tabs.slice(0, 4).map(tabButton)}
            {secondary.length > 0 && (
              <details
                ref={details}
                className={s.more}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.currentTarget.open = false;
                    e.currentTarget.querySelector('summary')?.focus();
                  }
                }}
              >
                <summary>
                  {secondary.find((tab) => tab.key === key)?.label ||
                    (key && secondary.some((tab) => tab.key === key) ? l[key] : t.studio.more)}
                  <Icon name="dots" size={16} />
                </summary>
                <div>{secondary.map(tabButton)}</div>
              </details>
            )}
          </nav>
        )}
        {!tabs.length && own && <p>{l.setup}</p>}
        <div
          id={panel}
          className={s.content}
          data-view={key}
          role="region"
          aria-label={active?.label || (key ? l[key] : l.sections)}
        >
          {(key === 'gallery' || key === 'feed') && (
            <>
              <SocialPosts
                source={source}
                home={home}
                feed={key === 'feed'}
                profile={profile}
                data={data && { ...data, posts }}
                previewPosts={catalog}
                changed={changed}
                onChange={(id, patch) => update((old) => ({ ...old, [id]: { ...old[id], ...patch } }))}
                navigate={navigate}
              />
              {failed && <p role="alert">{l.failed}</p>}
              {cursor && (
                <button
                  type="button"
                  className={'action subtle ' + s.next}
                  onClick={loadMore}
                  disabled={pending || !ready}
                  aria-busy={pending}
                >
                  {failed ? l.retry : archiveLabels[locale].more}
                </button>
              )}
            </>
          )}
          {key === 'club' && board && (
            <SocialClub
              board={board}
              targets={targets}
              home={home}
              platform={platform}
              handle={handle}
              preview={!data}
              navigate={navigate}
            />
          )}
          {key === 'events' && (
            <div className={s.rows}>
              {upcoming.map((e, i) => (
                <div className={s.row} key={i}>
                  <Icon name="calendar" />
                  <strong>{e.heading}</strong>
                  <time dateTime={e.body}>{date.format(new Date(e.body + 'T12:00:00Z'))}</time>
                </div>
              ))}
              {sessions.map((event) => (
                <a
                  className={s.row}
                  href={data ? platform + '/calls/gruppe/' + event.id : undefined}
                  key={event.id}
                >
                  <Icon name="calendar" />
                  <strong>{event.title}</strong>
                  <time dateTime={event.starts_at}>
                    {new Intl.DateTimeFormat(formatLocale(locale), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'Europe/Zurich',
                    }).format(new Date(event.starts_at))}
                  </time>
                </a>
              ))}
            </div>
          )}
          {key === 'chat' && (
            <div className={s.rows}>
              {rooms.map((room) => (
                <a
                  className="ow-card"
                  key={room.key}
                  href={home + room.path}
                  {...previewLink(room.key, navigate)}
                >
                  <RoomCardContent room={room} />
                </a>
              ))}
            </div>
          )}
          {(key === 'live' || key === 'shop' || key === 'courses' || key === 'membership') && (
            <div className="cp ow-areas">
              {panels[key] ?? (
                <a
                  className="action"
                  href={home + (key === 'courses' ? '/kurse' : '/shop')}
                  {...previewLink('hub:' + key, navigate)}
                >
                  {l[key]}
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
