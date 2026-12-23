import type { Metadata } from 'next';
import { creatorUrl } from '@aera/core/page';
import Link from 'next/link';
import { CreatorCards } from '@/components/discover';
import { FanShell } from '@/components/fan-shell';
import { Feed } from '@/components/feed';
import { Icon } from '@/components/icons';
import { People } from '@/components/library';
import { webOrigin } from '@/lib/config';
import { MEMBER_HOME, type SearchParams } from '@/lib/paths';
import { getLocale, getMessages, requireUser, serverApi } from '@/lib/server';
import type { Discovery, FeedItem, LibraryCreator, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).member.area };
}

/** Start des Mitgliederbereichs (F-10): Neues von allen, denen man folgt, und Vorschläge. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { cursor: given } = await searchParams;
  const cursor = typeof given === 'string' ? given : undefined;
  const user = await requireUser(MEMBER_HOME);
  const [messages, locale, creators, feed, suggested] = await Promise.all([
    getMessages(),
    getLocale(),
    serverApi<{ items: LibraryCreator[] }>('/library/creators'),
    serverApi<ApiPage<FeedItem>>(`/feed?${new URLSearchParams({ limit: '10', ...(cursor && { cursor }) })}`),
    cursor ? null : serverApi<Discovery>('/creators?suggested=true&limit=6'),
  ]);
  const t = messages.member;
  const page = (handle: string) => creatorUrl(webOrigin(), handle);
  const known = creators?.items ?? [];
  const items = feed?.items ?? [];
  const next = feed?.next_cursor;
  return (
    <FanShell view="home" user={user} title={user.display_name ? t.hello(user.display_name) : t.welcome}>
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
      {suggested && suggested.items.length > 0 && (
        <section className="group" aria-labelledby="vorschlaege">
          <div className="library-head">
            <h2 id="vorschlaege">{known.length ? t.suggested : t.newest}</h2>
            <Link className="btn small" href="/entdecken">
              {t.showAll}
            </Link>
          </div>
          <CreatorCards creators={suggested.items} t={messages} page={page} heading="h3" />
        </section>
      )}
    </FanShell>
  );
}
