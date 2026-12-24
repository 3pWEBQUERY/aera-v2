import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Bans, Queue, Team, Words } from '@/components/forum/moderation';
import { ForumFrame, Time } from '@/components/forum/parts';
import {
  fromParam,
  moderates,
  withQuery,
  type CommunityBan,
  type CommunityLogEntry,
  type Moderator,
  type QueueItem,
  type WordFilter,
} from '@/lib/community';
import { loadChats } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { load } from '@/lib/site';
import type { Page as ApiPage } from '@/lib/types';
import { ForumMain, forumShared } from '../shell';

interface Props {
  params: Promise<{ handle: string }>;
  searchParams: SearchParams;
}
const VIEWS = {
  pending: 'wartend',
  reported: 'gemeldet',
  removed: 'entfernt',
  bans: 'gesperrt',
  team: 'team',
  words: 'woerter',
  log: 'verlauf',
};
type View = keyof typeof VIEWS;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forum.moderation.title, robots: { index: false } };
}

export default async function Page({ params, searchParams }: Props) {
  const { handle } = await params;
  const query = await searchParams;
  const { shared, forums } = await forumShared(handle);
  const { viewer } = forums;
  if (!moderates(viewer)) notFound();
  const { links, t, locale } = shared;
  const m = t.forum.moderation;
  const views = (Object.keys(VIEWS) as View[]).filter((key) => key !== 'team' || viewer.role === 'creator');
  const asked = fromParam<View>(VIEWS, query.ansicht, 'pending');
  const view: View = views.includes(asked) ? asked : 'pending';
  const at = `${links.forum}/moderation`;
  const base = `/creators/${handle}/moderation`;
  const content = async () => {
    switch (view) {
      case 'bans':
        return <Bans first={await load<ApiPage<CommunityBan>>(`${base}/bans`)} handle={handle} />;
      case 'team': {
        const [team, chats] = await Promise.all([
          load<{ items: Moderator[] }>(`${base}/moderators`),
          loadChats(handle),
        ]);
        const places = [...forums.items, ...chats.items].map(({ id }) => id);
        return <Team first={team.items} forums={places} handle={handle} />;
      }
      case 'words':
        return (
          <Words
            first={(await load<{ items: WordFilter[] }>(`${base}/word-filters`)).items}
            handle={handle}
          />
        );
      case 'log': {
        const cursor = textParam(query.cursor);
        const log = await load<ApiPage<CommunityLogEntry>>(withQuery(`${base}/log`, { cursor }));
        return (
          <>
            {log.items.length === 0 && <p className="sub">{m.logNone}</p>}
            <ul className="people-rows">
              {log.items.map((entry) => (
                <li key={entry.id}>
                  <span>
                    {m.log(entry.action, entry.actor ?? m.someone, entry.target ?? m.someone)}{' '}
                    {entry.thread && <a href={`${links.home}${entry.thread.path}`}>{entry.thread.title}</a>}
                    <small>
                      <Time at={entry.created_at} locale={locale} />
                      {entry.reason && ` · ${t.forum.reason}: ${entry.reason}`}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
            {log.next_cursor && (
              <a
                className="btn small more"
                href={withQuery(at, { ansicht: VIEWS.log, cursor: log.next_cursor })}
              >
                {t.forum.older}
              </a>
            )}
          </>
        );
      }
      default:
        return (
          <Queue
            key={view}
            first={await load<ApiPage<QueueItem>>(`${base}/queue?status=${view}`)}
            status={view}
            handle={handle}
            home={links.home}
            self={viewer.user_id}
          />
        );
    }
  };
  return (
    <ForumMain shared={shared}>
      <ForumFrame {...shared} path="/forum/moderation" trail={[{ label: t.forum.title, href: links.forum! }]}>
        <h1>{m.title}</h1>
        <nav className="choices" aria-label={m.views}>
          {views.map((key) => (
            <a
              key={key}
              href={withQuery(at, { ansicht: key === 'pending' ? null : VIEWS[key] })}
              aria-current={key === view ? 'page' : undefined}
            >
              {m.view[key]}
            </a>
          ))}
        </nav>
        {await content()}
      </ForumFrame>
    </ForumMain>
  );
}
