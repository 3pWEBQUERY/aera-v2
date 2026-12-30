import type { FanHub } from '@aera/core/fan-hub';
import type { Metadata } from 'next';
import { creatorUrl } from '@aera/core/page';
import Link from 'next/link';
import { CreatorFace } from '@/components/creator-face';
import { FanShell } from '@/components/fan-shell';
import { Feed } from '@/components/feed';
import { Icon } from '@/components/icons';
import { People } from '@/components/library';
import { webOrigin } from '@/lib/config';
import { MEMBER_HOME, type SearchParams } from '@/lib/paths';
import { getLocale, getMessages, optionalApi, requireUser, serverApi } from '@/lib/server';
import type { CreatorRef, FeedItem, LibraryCreator, Page as ApiPage } from '@/lib/types';
import { PersonalHub } from './fan-hub';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).member.area };
}

/** Start des Mitgliederbereichs (F-10): Neues von allen, denen man folgt, und Vorschläge. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { cursor: given } = await searchParams;
  const cursor = typeof given === 'string' ? given : undefined;
  const user = await requireUser(MEMBER_HOME);
  const [messages, locale, creators, feed, suggested, hub] = await Promise.all([
    getMessages(),
    getLocale(),
    serverApi<{ items: LibraryCreator[] }>('/library/creators'),
    serverApi<ApiPage<FeedItem>>(
      `/feed?${new URLSearchParams({ limit: '10', ...(cursor ? { cursor } : { discover: 'true' }) })}`,
    ),
    serverApi<{ newest: CreatorRef[]; popular: CreatorRef[] }>('/feed/creators', 'null'),
    cursor ? null : optionalApi<FanHub>('/me/fan-hub'),
  ]);
  const t = messages.member;
  const page = (handle: string) => creatorUrl(webOrigin(), handle);
  const known = creators?.items ?? [];
  const items = feed?.items ?? [];
  const next = feed?.next_cursor;
  const suggestions =
    suggested && (suggested.newest.length || suggested.popular.length) ? (
      <aside className="feed-suggestions panel" aria-label={t.discover}>
        {(['newest', 'popular'] as const).map(
          (key) =>
            suggested[key].length > 0 && (
              <section key={key}>
                <h2>
                  <Icon name={key === 'newest' ? 'discover' : 'heart'} size={19} />
                  {t[key]}
                </h2>
                <ul>
                  {suggested[key].map((creator) => (
                    <li key={creator.id}>
                      <a href={page(creator.handle)}>
                        <CreatorFace creator={creator} />
                        <span>
                          <strong>{creator.name}</strong>
                          <small>@{creator.handle}</small>
                        </span>
                        <Icon name="right" size={15} />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ),
        )}
        <Link className="btn small" href="/entdecken">
          {t.discover}
          <Icon name="right" size={15} />
        </Link>
      </aside>
    ) : null;
  return (
    <FanShell view="home" user={user} title={user.display_name ? t.hello(user.display_name) : t.welcome}>
      {!cursor && <PersonalHub data={hub} messages={messages} locale={locale} timeZone={user.time_zone} />}
      <div className="feed-layout">
        <div className="feed-stream">
          {known.length ? (
            <>
              <People
                creators={known.filter((creator) => creator.online)}
                label={messages.library.creators}
                href={page}
              />
              <section className="group" aria-labelledby="neu">
                <h2 id="neu">{t.latest}</h2>
                {items.length ? (
                  <Feed items={items} t={messages} locale={locale} page={page} />
                ) : (
                  <p className="sub">{t.quiet}</p>
                )}
                {(cursor || next) && (
                  <div className="actions start">
                    {cursor && (
                      <Link className="btn small" href={MEMBER_HOME}>
                        {messages.library.newest}
                      </Link>
                    )}
                    {next && (
                      <Link className="btn small" href={`${MEMBER_HOME}?cursor=${encodeURIComponent(next)}`}>
                        {messages.site.more}
                      </Link>
                    )}
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="blank">
              <Icon name="discover" size={26} />
              <span>
                <strong>{t.empty}</strong>
                <small>{t.emptyText}</small>
              </span>
              <Link className="btn primary small" href="/entdecken">
                {t.discover}
              </Link>
            </div>
          )}
          {creators?.items.length === 0 && !cursor && items.length > 0 && (
            <section className="group" aria-labelledby="entdecken">
              <h2 id="entdecken">{t.discoverPosts}</h2>
              <Feed items={items} t={messages} locale={locale} page={page} />
            </section>
          )}
        </div>
        {suggestions}
      </div>
    </FanShell>
  );
}
