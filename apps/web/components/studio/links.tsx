'use client';
import type { LinkSettings } from '@aera/core/link-page';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { hostOf } from '@/lib/images';
import { LINK_PARTS, toDraft, toView, type DraftBlock, type LinkPart } from '@/lib/link-blocks';
import { validLook } from '@/lib/link-look';
import type {
  LinkBooking,
  LinkLook,
  LinkPage,
  LinkPageName,
  LinkPageStats,
  LinkRequests,
  PostView,
  PublicPage,
} from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { LinkSite } from '../link-site';
import { useAutosave } from '../use-autosave';
import { LinkBlocks } from './links-blocks';
import { LinkBookings } from './links-bookings';
import { LinkPages } from './links-pages';
import { LinkLooks } from './links-look';
import { LinkRequestList } from './links-requests';
import { LinkShare } from './links-share';
import { LinkStats } from './links-stats';
import { NOWHERE, Preview } from './preview';
import { Saving } from './saving';
import { Shell } from './shell';

/** Link-Seite aus Bausteinen: Inhalt, Aussehen, Teilen und Auswertung, mit der echten Seite als Vorschau (S-5). */
export function Links({
  page,
  posts,
  stats,
  requests: first,
  bookings: booked,
  address,
  slug,
  pages,
  start,
}: {
  page: Omit<PublicPage, 'page'> & { page: LinkPage };
  posts: PostView[];
  /** Zahlen der letzten 30 Tage. */
  stats: LinkPageStats;
  requests: LinkRequests;
  /** Kommende Termine. */
  bookings: LinkBooking[];
  /** Öffentliche Adresse der ersten Link-Seite, mit oder ohne kurze Domain. */
  address: string;
  /** Leer bei der ersten Link-Seite. */
  slug: string;
  /** Die weiteren Link-Seiten. */
  pages: LinkPageName[];
  start: LinkPart;
}) {
  const messages = useMessages();
  const t = messages.linkStudio;
  const locale = useLocale();
  const { data } = useArea();
  const [part, setPart] = useState(start);
  const [requests, setRequests] = useState(first);
  const [bookings, setBookings] = useState(booked);
  const [blocks, setBlocks] = useState(() => page.page.sections.map(toDraft));
  /** Für «Rückgängig», das erst später und mit dem dann gültigen Stand läuft. */
  const latest = useRef(blocks);
  const [look, setLook] = useState<LinkLook>(page.page.settings);
  /** Letztes vollständiges Aussehen. Es bleibt auf der Seite, bis zum Beispiel ein Bild gewählt ist. */
  const [shown, setShown] = useState<LinkLook>(page.page.settings);
  const { status, later, settle } = useAutosave<{ blocks: DraftBlock[]; settings: LinkSettings }>((next) =>
    api('PATCH', `/pages/links?slug=${slug}`, {
      sections: next.blocks.flatMap(({ id, kind, is_visible, content }) =>
        content ? [{ id, kind, is_visible, content }] : [],
      ),
      settings: next.settings,
    }),
  );

  const changeBlocks = (change: (now: DraftBlock[]) => DraftBlock[]) => {
    const next = change(latest.current);
    latest.current = next;
    setBlocks(next);
    later({ blocks: next, settings: validLook(shown) ?? {} });
  };
  const changeLook = (change: Partial<LinkLook>) => {
    const next = { ...look, ...change };
    setLook(next);
    const settings = validLook(next);
    if (!settings) return;
    setShown(next);
    later({ blocks: latest.current, settings });
  };
  const choose = (next: LinkPart) => {
    setPart(next);
    const url = new URL(location.href);
    if (next === 'blocks') url.searchParams.delete('teil');
    else url.searchParams.set('teil', LINK_PARTS[next]);
    history.replaceState(null, '', url);
  };

  const hasForm = blocks.some((block) => block.kind === 'form');
  // Ohne Formular und Termine gibt es auch keine Anfragen.
  const parts = (Object.keys(LINK_PARTS) as LinkPart[]).filter(
    (key) =>
      key !== 'requests' ||
      part === key ||
      requests.items.length > 0 ||
      bookings.length > 0 ||
      hasForm ||
      blocks.some((block) => block.kind === 'booking'),
  );
  const own = slug ? `${address}/${slug}` : address;
  const preview = (
    <Preview>
      <LinkSite
        page={{ ...page, page: { ...page.page, sections: toView(blocks), settings: shown } }}
        posts={posts}
        t={messages}
        locale={locale}
        links={NOWHERE}
        preview
      />
    </Preview>
  );
  return (
    <Shell view="links" actions={<Saving status={status} />}>
      <LinkPages pages={pages} current={slug} address={address} settle={settle} />
      <div className="segments fit link-tabs" role="group" aria-label={messages.studio.links}>
        {parts.map((key) => (
          <button key={key} type="button" aria-pressed={key === part} onClick={() => choose(key)}>
            {t.parts[key]}
            {key === 'requests' && requests.unread > 0 && (
              <span className="count">
                {requests.unread}
                <span className="vh"> {t.requests.unread}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {shown.redirect_url && (
        <div className="notice link-notice">
          <p>{t.redirecting(new URL(shown.redirect_url).host)}</p>
          <button type="button" className="btn small" onClick={() => changeLook({ redirect_url: undefined })}>
            {t.redirectOff}
          </button>
        </div>
      )}
      {part === 'blocks' && (
        <div className="design">
          <div className="design-form">
            <p className="sub">{data.creator.status === 'published' ? t.text : `${t.text} ${t.draft}`}</p>
            <LinkBlocks blocks={blocks} stats={stats} onChange={changeBlocks} />
          </div>
          {preview}
        </div>
      )}
      {part === 'look' && (
        <div className="design">
          <LinkLooks look={look} creator={page.creator} onChange={changeLook} />
          {preview}
        </div>
      )}
      {part === 'share' && (
        <LinkShare
          address={own}
          file={slug || 'links'}
          name={hostOf(own)}
          color={shown.accent_color ?? data.theme.accent_color}
          redirect={look.redirect_url}
          onRedirect={(redirect_url) => changeLook({ redirect_url })}
        />
      )}
      {part === 'requests' && (
        <>
          <LinkBookings bookings={bookings} onChange={setBookings} />
          {(requests.items.length > 0 || hasForm || !bookings.length) && (
            <LinkRequestList list={requests} onChange={setRequests} />
          )}
        </>
      )}
      {part === 'stats' && <LinkStats first={stats} slug={slug} blocks={blocks} />}
    </Shell>
  );
}
