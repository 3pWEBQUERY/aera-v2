import { ForumSubscriptions } from './alerts';
import type { Forum, ForumHit, ForumList, ForumThread } from '@/lib/community';
import { moderates, PERIOD_PARAMS, SORT_PARAMS, withQuery, type CommunityAuthor } from '@/lib/community';
import { imagePath } from '@/lib/images';
import type { Page } from '@/lib/types';
import type { ThreadPeriod, ThreadSort } from '@aera/core/forum';
import { RoomIcon } from '../chat/room-icon';
import { Icon } from '../icons';
import { ContentList } from '../website/content';
import { SliderHeading } from '../website/slider';
import { ForumGate } from './gate';
import { Author, ForumBack, ForumFrame, ForumSearch, Threads, Time, type ForumShared } from './parts';
import { ForumSymbol } from './symbol';

/** Stummgeschaltet oder gesperrt: Die Person erfährt warum und bis wann. */
export const BanNote = ({
  viewer,
  t,
  locale,
}: Pick<ForumShared, 't' | 'locale'> & { viewer: ForumList['viewer'] }) =>
  viewer.ban && (
    <div className="notice">
      <strong>{t.forum.ban[viewer.ban.kind]}</strong>
      <p>{viewer.ban.reason}</p>
      {viewer.ban.ends_at && (
        <p>
          {t.forum.ban.until} <Time at={viewer.ban.ends_at} locale={locale} />
        </p>
      )}
    </div>
  );

export const Tools = ({
  viewer,
  links,
  t,
  saved,
  chat,
}: Pick<ForumShared, 'links' | 't'> & {
  viewer: ForumList['viewer'];
  saved?: boolean;
  /** Über dem Chat. Gespeichert werden nur Themen. */
  chat?: boolean;
}) =>
  viewer.user_id && (
    <nav className="actions start" aria-label={t.forum.yours}>
      <a className="btn small" href={`${links.platform}/mitteilungen`}>
        <Icon name="bell" size={16} />
        {t.forum.notices.title}
        {viewer.unread_notices > 0 && <b className="count">{viewer.unread_notices}</b>}
      </a>
      {!chat && (
        <a
          className="btn small"
          href={`${links.forum}?gespeichert=ja`}
          aria-current={saved ? 'page' : undefined}
        >
          <Icon name="bookmark" size={16} />
          {t.forum.savedThreads}
        </a>
      )}
      {moderates(viewer) && (
        <a className="btn small" href={`${links.forum}/moderation`}>
          <Icon name="shield" size={16} />
          {t.forum.moderation.title}
        </a>
      )}
    </nav>
  );

/** Alle Foren einer Seite. */
export function ForumOverview({ forums, ...shared }: ForumShared & { forums: ForumList }) {
  const { page, links, t, locale } = shared;
  const f = t.forum;
  return (
    <ForumFrame {...shared} path="/forum">
      <div className="forum-heading">
        <ForumBack href={links.home} label={t.site.back} />
        <SliderHeading>
          <h1>{f.of(page.creator.name)}</h1>
        </SliderHeading>
      </div>
      <BanNote viewer={forums.viewer} t={t} locale={locale} />
      <Tools viewer={forums.viewer} links={links} t={t} />
      {forums.items.length ? (
        <>
          <ForumSearch t={t} />
          <ContentList as="ul" className="forums" label={f.title} layout={page.website?.site.hubs?.forum}>
            {forums.items.map((forum) => (
              <ForumCard key={forum.id} forum={forum} {...shared} />
            ))}
          </ContentList>
        </>
      ) : (
        <p className="sub">{f.none}</p>
      )}
    </ForumFrame>
  );
}

/** Treffer einer Suche in allen Foren oder in einem (FO-13), oder die gespeicherten Themen (FO-12). */
export function ForumFound({
  found,
  viewer,
  query,
  forum,
  ...shared
}: ForumShared & {
  found: Page<ForumHit>;
  viewer: ForumList['viewer'];
  /** Ohne Suchwort stehen hier die gespeicherten Themen. */
  query?: string;
  forum?: Forum;
}) {
  const { links, t, locale } = shared;
  const f = t.forum;
  const path = forum ? `/forum/${forum.slug}` : '/forum';
  const base = forum ? `${links.forum}/${forum.slug}` : links.forum!;
  return (
    <ForumFrame
      {...shared}
      path={path}
      trail={[{ label: f.title, href: links.forum! }, ...(forum ? [{ label: forum.name, href: base }] : [])]}
    >
      <SliderHeading>
        <h1>{query ? t.site.results(query) : f.savedThreads}</h1>
      </SliderHeading>
      <Tools viewer={viewer} links={links} t={t} saved={!query} />
      <ForumSearch t={t} value={query} />
      {found.items.length ? (
        <Threads
          threads={found.items}
          layout={shared.page.website?.site.hubs?.forum}
          showForum={!forum}
          links={links}
          t={t}
          locale={locale}
        />
      ) : (
        <p className="sub">{query ? f.noHits : f.savedNone}</p>
      )}
      {found.next_cursor && (
        <a
          className="btn small more"
          href={withQuery(base, {
            suche: query,
            gespeichert: query ? null : 'ja',
            cursor: found.next_cursor,
          })}
        >
          {f.older}
        </a>
      )}
    </ForumFrame>
  );
}

export function ForumCard({ forum, links, t, locale }: ForumShared & { forum: Forum }) {
  const f = t.forum;
  const chat = forum.kind === 'chat';
  const offer = forum.offers.read;
  return (
    <li>
      <span className="forum-icon" aria-hidden="true">
        {chat ? <RoomIcon icon={forum.icon} /> : <ForumSymbol value={forum.icon} />}
      </span>
      <div>
        <h2>
          <a href={`${chat ? links.chat : links.forum}/${forum.slug}`}>{forum.name}</a>
        </h2>
        {forum.description && <p>{forum.description}</p>}
        <p className="thread-meta">
          {!forum.can_read && (
            <span className="fmark">
              <Icon name="lock" size={14} />
              {offer?.kind === 'follow' ? t.site.follower : t.site.member}
            </span>
          )}
          {forum.unread > 0 && (
            <b className="count">
              {forum.unread} {t.chat.unread}
            </b>
          )}
          {!chat && <span>{f.threads(forum.thread_count)}</span>}
          {!chat && forum.last_thread_at && (
            <span>
              {f.last} <Time at={forum.last_thread_at} locale={locale} />
            </span>
          )}
        </p>
      </div>
    </li>
  );
}

const sortIcons = { hot: 'automation', new: 'clock', top: 'star', controversial: 'comment' } as const;

/** Zwei Sprechblasen in den Farben der Creator-Seite. */
function Conversation() {
  return (
    <svg className="forum-conversation" viewBox="0 0 112 76" width="112" height="76" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 34h8m-4-4v8m72-22h10m-5-5v10M24 57h4m-2-2v4" />
        <g transform="rotate(9 68 44)">
          <path
            fill="var(--brand)"
            stroke="var(--brand)"
            d="M53 27h23a13 13 0 0 1 13 13v6a13 13 0 0 1-8 12l1 9-13-8H53a13 13 0 0 1-13-13v-6a13 13 0 0 1 13-13Z"
          />
          <path stroke="var(--on-brand)" d="M57 40h21m-21 7h15" />
        </g>
        <g transform="rotate(-8 49 30)">
          <path
            fill="var(--surface)"
            d="M38 12h22a14 14 0 0 1 14 14v8a14 14 0 0 1-14 14H46l-13 8 1-9a14 14 0 0 1-10-13v-8a14 14 0 0 1 14-14Z"
          />
          <path strokeWidth="5" d="M39 30h.1m10 0h.1m10 0h.1" />
        </g>
      </g>
    </svg>
  );
}

/** Ein Forum mit seinen Themen. */
export function ForumBoard({
  forum,
  viewer,
  threads,
  ranking,
  chosen,
  ...shared
}: ForumShared & {
  forum: Forum;
  viewer: ForumList['viewer'];
  /** Fehlt, wenn auch die Titel verborgen sind. */
  threads: Page<ForumThread> | null;
  ranking: CommunityAuthor[];
  chosen: { sort: ThreadSort; period: ThreadPeriod; flair?: string };
}) {
  const { links, t, locale } = shared;
  const f = t.forum;
  const base = `${links.forum}/${forum.slug}`;
  const path = `/forum/${forum.slug}`;
  const flairs = forum.flairs.filter((flair) => flair.kind === 'thread');
  const create = forum.can_thread
    ? `${base}/neu`
    : !viewer.user_id && forum.can_read
      ? links.enter?.(`${path}/neu`)
      : undefined;
  const wiki = forum.has_wiki || (forum.can_read && moderates(viewer));
  const alerts = forum.can_read && viewer.user_id;
  const filtered = chosen.flair || (chosen.sort === 'top' && chosen.period !== 'all');
  const to = (next: Partial<typeof chosen> & { cursor?: string | null }) => {
    const { sort, period, flair, cursor } = { ...chosen, cursor: null, ...next };
    return withQuery(base, {
      sortierung: sort === 'hot' ? null : SORT_PARAMS[sort],
      zeitraum: sort === 'top' && period !== 'all' ? PERIOD_PARAMS[period] : null,
      kennzeichen: flair,
      cursor,
    });
  };
  const keys = <K extends string>(params: Record<K, string>) => Object.keys(params) as K[];
  return (
    <ForumFrame {...shared} path={path} trail={[{ label: f.title, href: links.forum! }]}>
      {forum.cover && (
        <img className="forum-cover" src={imagePath(forum.cover)} alt={forum.cover.alt ?? ''} />
      )}
      <div className="forum-board">
        <header className="forum-intro">
          <div>
            <SliderHeading>
              <h1>
                {forum.icon && (
                  <span className="forum-title-symbol" aria-hidden="true">
                    <ForumSymbol value={forum.icon} size={28} />{' '}
                  </span>
                )}
                {forum.name}
              </h1>
            </SliderHeading>
            {forum.description && <p className="cp-text">{forum.description}</p>}
          </div>
          {(wiki || alerts || create) && (
            <div className="forum-actions">
              {wiki && (
                <a className="btn" href={`${base}/wiki`}>
                  <Icon name="page" size={17} />
                  {forum.has_wiki ? f.wiki.title : f.wiki.write}
                </a>
              )}
              {alerts && <ForumSubscriptions forum={forum} />}
              {create && (
                <a className="bbtn" href={create}>
                  <Icon name="plus" size={18} />
                  {f.write}
                </a>
              )}
            </div>
          )}
        </header>
        <BanNote viewer={viewer} t={t} locale={locale} />
        {forum.rules && (
          <details className="forum-rules">
            <summary>{f.rules}</summary>
            <p>{forum.rules}</p>
          </details>
        )}
        {!forum.can_read && <ForumGate {...shared} title={f.gate.read} offer={forum.offers.read} />}
        {forum.can_read && viewer.user_id && !viewer.ban && !forum.can_thread && forum.offers.thread && (
          <ForumGate {...shared} title={f.gate.thread} offer={forum.offers.thread} />
        )}
        {threads && (
          <>
            <div className="forum-toolbar">
              <nav className="forum-order" aria-label={f.sort}>
                {keys(SORT_PARAMS).map((sort) => (
                  <a key={sort} href={to({ sort })} aria-current={sort === chosen.sort ? 'true' : undefined}>
                    <Icon name={sortIcons[sort]} size={17} />
                    {f.sorts[sort]}
                  </a>
                ))}
              </nav>
              {forum.can_read && <ForumSearch t={t} />}
            </div>
            {chosen.sort === 'top' && (
              <nav className="choices" aria-label={f.period}>
                {keys(PERIOD_PARAMS).map((period) => (
                  <a
                    key={period}
                    href={to({ period })}
                    aria-current={period === chosen.period ? 'true' : undefined}
                  >
                    {f.periods[period]}
                  </a>
                ))}
              </nav>
            )}
            {flairs.length > 0 && (
              <nav className="choices" aria-label={f.flairs}>
                {flairs.map((flair) => {
                  const on = flair.id === chosen.flair;
                  return (
                    <a
                      key={flair.id}
                      href={to({ flair: on ? undefined : flair.id })}
                      aria-current={on ? 'true' : undefined}
                    >
                      {flair.label}
                    </a>
                  );
                })}
              </nav>
            )}
            {threads.items.length ? (
              <Threads
                threads={threads.items.map((thread) => ({ thread }))}
                layout={shared.page.website?.site.hubs?.forum}
                links={links}
                t={t}
                locale={locale}
              />
            ) : (
              <div className="forum-empty">
                {filtered ? (
                  <>
                    <Icon name="search" size={28} />
                    <h2>{f.noHits}</h2>
                    <a href={base}>{f.showAll}</a>
                  </>
                ) : (
                  <>
                    <Conversation />
                    <h2>{f.empty}</h2>
                    {create && <p>{f.invite}</p>}
                  </>
                )}
              </div>
            )}
            {threads.next_cursor && (
              <a className="btn small more" href={to({ cursor: threads.next_cursor })}>
                {f.older}
              </a>
            )}
          </>
        )}
        {ranking.length > 0 && (
          <section className="ranking" aria-labelledby="rangliste">
            <h2 id="rangliste">{f.ranking}</h2>
            <ol>
              {ranking.map((author) => (
                <li key={author.user_id}>
                  <Author author={author} t={t} />
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </ForumFrame>
  );
}
