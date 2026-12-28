'use client';
import { creatorUrl } from '@aera/core/page';
import { toLocal } from '@aera/core/time';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { CommunityNotice, NoticePage } from '@/lib/community';
import { announce, useRealtime } from '@/lib/realtime';
import { NoticeRow } from './forum/notices';
import { useDay } from './inbox/inbox';
import { useAction } from './use-action';
import { useMessages } from './i18n';
import { Icon } from './icons';

/** Zählt an der Glocke nicht mehr, was gerade vor einem steht. */
export function SeenComments({ postId }: { postId?: string }) {
  useEffect(() => {
    api('POST', '/community-notices/read', { kind: 'post_comment', post_id: postId }).then(
      () => announce({ type: 'resume' }),
      () => {},
    );
  }, [postId]);
  return null;
}

type Filter = 'all' | 'unread' | 'read';

/** Das native Popover liegt auch über dem beschnittenen Titelbild. Im Studio sitzt die Glocke unten. */
export function NoticeBell({ initial, zone }: { initial: number; zone: string }) {
  const t = useMessages();
  const n = t.forum.notices;
  const [unread, setUnread] = useState(initial);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [result, setResult] = useState<NoticePage | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const { run, pending, error, setError } = useAction();
  const bell = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const labels = { all: t.inbox.filters.all, unread: n.unreadLabel, read: n.readLabel };
  const empty = { all: n.none, unread: t.inbox.none.unread, read: n.noRead };

  useRealtime((event) => {
    if (event.type === 'community' || event.type === 'resume') refresh((v) => v + 1);
  });

  useEffect(() => {
    if (!open && !revision) return;
    let active = true;
    const params = new URLSearchParams({ limit: open ? '12' : '1' });
    if (open && filter !== 'all') params.set('status', filter);
    api<NoticePage>('GET', '/community-notices?' + params).then(
      (page) => {
        if (!active) return;
        setUnread(page.unread);
        if (open) {
          setResult(page);
          setFailed(false);
        }
      },
      () => {
        if (active && open) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [open, filter, revision]);

  useEffect(() => {
    if (!open) return;
    const button = bell.current!;
    const menu = panel.current!;
    function position() {
      const box = button.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      if (box.bottom <= 0 || box.top >= height) {
        menu.hidePopover();
        return;
      }
      const above = height - box.bottom < 360 && box.top > height - box.bottom;
      const offset = Math.max(8, above ? height - box.top + 8 : box.bottom + 8);
      menu.style.left = Math.max(8, Math.min(box.right, width - 8) - menu.offsetWidth) + 'px';
      menu.style.top = above ? 'auto' : offset + 'px';
      menu.style.bottom = above ? offset + 'px' : 'auto';
      menu.style.maxHeight = Math.min(640, height - offset - 10) + 'px';
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={bell}
        className="icon-btn notice-bell"
        aria-label={unread ? n.unread(unread) : n.title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
      >
        <Icon name="bell" />
        {unread > 0 && <b aria-hidden="true">{unread}</b>}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={n.title}
        className="notice-menu"
        onToggle={(event) => {
          const showing = event.newState === 'open';
          setOpen(showing);
          if (showing) {
            setFilter('all');
            setFailed(false);
            setError('');
            setResult(null);
            panel.current?.querySelector('button')?.focus({ preventScroll: true });
          } else if (
            document.activeElement === document.body ||
            panel.current?.contains(document.activeElement)
          ) {
            // WebKit verliert beim Schliessen teilweise den Fokus. Ein aussen gewähltes Feld behält ihn.
            bell.current?.focus({ preventScroll: true });
          }
        }}
      >
        <div className="notice-heading">
          <h2>{n.title}</h2>
          <Link
            href="/konto/benachrichtigungen"
            className="icon-btn"
            aria-label={n.settings}
            title={n.settings}
          >
            <Icon name="settings" size={18} />
          </Link>
          <button
            type="button"
            className="icon-btn"
            aria-label={t.forum.close}
            popoverTarget={id}
            popoverTargetAction="hide"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="notice-filters" role="group" aria-label={n.title}>
          {(['all', 'unread', 'read'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === filter}
              onClick={() => {
                if (filter === key) return;
                setResult(null);
                setFailed(false);
                setFilter(key);
              }}
            >
              {labels[key]}
            </button>
          ))}
        </div>
        <div className="notice-scroll" key={filter} aria-busy={!failed && !result}>
          {failed ? (
            <div className="notice-quiet" role="alert">
              {t.errors.internal_error}
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  setFailed(false);
                  refresh((v) => v + 1);
                }}
              >
                {t.inbox.retry}
              </button>
            </div>
          ) : !result ? (
            <p className="notice-quiet" role="status">
              {t.memberships.loading}
            </p>
          ) : !result.items.length ? (
            <div className="notice-quiet" role="status">
              <Icon name="bell" size={25} />
              <strong>{empty[filter]}</strong>
              {filter === 'all' && <p>{n.emptyText}</p>}
            </div>
          ) : (
            open && <NoticeGroups items={result.items} zone={zone} />
          )}
        </div>
        <div className="notice-footer">
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
          {unread > 0 && (
            <button
              type="button"
              className="btn small"
              aria-disabled={pending !== null}
              onClick={() =>
                run('read', async () => {
                  await api('POST', '/community-notices/read', {});
                  setUnread(0);
                  announce({ type: 'resume' });
                })
              }
            >
              <Icon name="ok" size={16} />
              {n.readAll}
            </button>
          )}
          <Link
            href="/mitteilungen"
            className="btn small primary"
            onClick={() => panel.current?.hidePopover()}
          >
            {n.viewAll}
            <Icon name="right" size={14} />
          </Link>
        </div>
      </div>
    </>
  );
}

function NoticeGroups({ items, zone }: { items: CommunityNotice[]; zone: string }) {
  const dayLabel = useDay(zone);
  const groups = new Map<string, CommunityNotice[]>();
  for (const item of items) {
    const day = dayLabel(item.created_at);
    const group = groups.get(day) ?? [];
    group.push(item);
    groups.set(day, group);
  }
  return [...groups].map(([day, notices]) => (
    <section key={day}>
      <h3>
        {day} <span>{notices.length}</span>
      </h3>
      <ul className="notices">
        {notices.map((item) => (
          <NoticeRow
            key={item.id}
            notice={item}
            fresh={!item.read}
            site={creatorUrl(location.origin, item.creator.handle)}
            time={toLocal(item.created_at, zone).time}
          />
        ))}
      </ul>
    </section>
  ));
}
