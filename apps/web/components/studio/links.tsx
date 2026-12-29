'use client';
import type { LinkSettings } from '@aera/core/link-page';
import { useRef, useState } from 'react';
import { autosaveApi } from '@/lib/autosave';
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
import { Dialog } from '../dialog';
import { Icon } from '../icons';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { LinkSite } from '../link-site';
import { useAreaAutosave } from '../use-autosave';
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
  const { data, say } = useArea();
  const [part, setPart] = useState(start);
  const [requests, setRequests] = useState(first);
  const [bookings, setBookings] = useState(booked);
  const [blocks, setBlocks] = useState(() => page.page.sections.map(toDraft));
  /** Für «Rückgängig», das erst später und mit dem dann gültigen Stand läuft. */
  const latest = useRef(blocks);
  const [past, setPast] = useState<DraftBlock[][]>([]);
  const [future, setFuture] = useState<DraftBlock[][]>([]);
  const [revision, setRevision] = useState(0);
  const typing = useRef<{ field: Element; time: number } | null>(null);
  const [expanded, setExpanded] = useState<'phone' | 'desktop' | null>(null);
  const savedLook = useRef(validLook(page.page.settings) ?? {});
  const [look, setLook] = useState<LinkLook>(page.page.settings);
  /** Letztes vollständiges Aussehen. Es bleibt auf der Seite, bis zum Beispiel ein Bild gewählt ist. */
  const [shown, setShown] = useState<LinkLook>(page.page.settings);
  const { status, later, settle, recovery } = useAreaAutosave<{
    blocks: DraftBlock[];
    settings: LinkSettings;
  }>(data, 'links:' + page.page.id, {
    // Auch Zugangscodes können Teil eines Bausteins sein. Sie bleiben im aktuellen Tab.
    temporary: true,
    version: page.page.updated_at,
    send: async (next, updated_at) =>
      (
        await autosaveApi<LinkPage>(
          'PATCH',
          `/pages/links?slug=${encodeURIComponent(slug)}`,
          {
            updated_at,
            sections: next.blocks.flatMap(({ id, kind, is_visible, content }) =>
              content ? [{ id, kind, is_visible, content }] : [],
            ),
            settings: next.settings,
          },
          { 'x-workspace': data.creator.id },
        )
      ).updated_at,
  });

  const apply = (next: DraftBlock[]) => {
    latest.current = next;
    setBlocks(next);
    later({ blocks: next, settings: savedLook.current });
  };
  const changeBlocks = (change: (now: DraftBlock[]) => DraftBlock[]) => {
    const previous = latest.current;
    const next = change(previous);
    if (next === previous) return;
    // Eine zusammenhängende Eingabe im selben Textfeld ist ein Schritt.
    const field = document.activeElement;
    const time = Date.now();
    if (!typing.current || typing.current.field !== field || time - typing.current.time > 1000) {
      setPast((stack) => [...stack.slice(-49), previous]);
    }
    typing.current = field?.matches('textarea,input:is([type="text"],[type="url"],:not([type]))')
      ? { field, time }
      : null;
    setFuture([]);
    apply(next);
  };
  const travel = (undo: boolean) => {
    const next = (undo ? past : future).at(-1);
    if (!next) return;
    const current = latest.current;
    (undo ? setPast : setFuture)((stack) => stack.slice(0, -1));
    (undo ? setFuture : setPast)((stack) => [...stack, current]);
    typing.current = null;
    setRevision((value) => value + 1);
    apply(next);
  };
  const changeLook = (change: Partial<LinkLook>) => {
    const next = { ...look, ...change };
    setLook(next);
    const settings = validLook(next);
    if (!settings) return;
    savedLook.current = settings;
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
  const site = (
    <LinkSite
      page={{ ...page, page: { ...page.page, sections: toView(blocks), settings: shown } }}
      posts={posts}
      t={messages}
      locale={locale}
      links={NOWHERE}
      preview
    />
  );
  const preview = expanded ? (
    <Dialog
      title={messages.studio.looks.preview}
      onClose={() => setExpanded(null)}
      style={{ width: 'min(1120px, 96vw)', maxWidth: '96vw' }}
    >
      <div className="between">
        <div className="segments fit">
          {(['phone', 'desktop'] as const).map((mode) => (
            <button
              type="button"
              key={mode}
              aria-pressed={mode === expanded}
              onClick={() => setExpanded(mode)}
            >
              {t.hub[mode]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setExpanded(null)}
          aria-label={messages.area.close}
        >
          <Icon name="close" />
        </button>
      </div>
      <div
        className={'design-page link-preview ' + expanded}
        tabIndex={0}
        role="region"
        aria-label={messages.studio.looks.preview}
      >
        <div>{site}</div>
      </div>
    </Dialog>
  ) : (
    <Preview>{site}</Preview>
  );
  return (
    <Shell
      view="links"
      actions={
        <>
          <Saving status={status} />
          {recovery}
        </>
      }
    >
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
      {(part === 'blocks' || part === 'look') && (
        <div className="link-address">
          <span>
            <Icon name="link" size={18} />
            <b title={own}>{hostOf(own)}</b>
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={t.copyAddress}
            title={t.copyAddress}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(own);
                say(messages.linkSite.linkCopied);
              } catch {
                say(messages.area.copyFailed(own));
              }
            }}
          >
            <Icon name="copy" size={18} />
          </button>
          {data.creator.status === 'published' && (
            <a
              href={own}
              target="_blank"
              rel="noopener"
              className="icon-btn"
              aria-label={t.openPage}
              title={t.openPage}
            >
              <Icon name="external" size={18} />
            </a>
          )}
          <button
            type="button"
            className="btn small"
            aria-label={t.hub.expand}
            onClick={() => setExpanded('phone')}
          >
            <Icon name="expand" size={16} />
            {messages.studio.looks.preview}
          </button>
        </div>
      )}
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
            {data.creator.status !== 'published' && <p className="sub">{t.draft}</p>}
            <LinkBlocks
              blocks={blocks}
              stats={stats}
              onChange={changeBlocks}
              revision={revision}
              historyTools={
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.hub.undo}
                    title={t.hub.undo}
                    disabled={!past.length}
                    onClick={() => travel(true)}
                  >
                    <Icon name="undo" size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.hub.redo}
                    title={t.hub.redo}
                    disabled={!future.length}
                    onClick={() => travel(false)}
                  >
                    <Icon name="redo" size={18} />
                  </button>
                </>
              }
            />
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
