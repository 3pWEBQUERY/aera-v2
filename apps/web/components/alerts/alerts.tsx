'use client';
import { ALERT_EVENTS, ALERT_WIDGETS_MAX, countText, type AlertEventKind } from '@aera/core/alerts';
import { PLATFORM_NAMES } from '@aera/core/channels';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import type { AlertEvent, AlertWidget, OverlayWidget, Page, StreamMessages as Messages } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { FeatureOff } from '../studio/feature-off';
import { Shell } from '../studio/shell';
import { useAction } from '../use-action';
import { LinkBox } from './link-box';
import { Overlays } from './overlays';
import { SourceOptions } from './source-options';
import { StreamMessages } from './stream-messages';

/** So oft fragt die offene Seite nach, ob OBS inzwischen verbunden ist. */
const CHECK_MS = 5000;

interface Created {
  widget: AlertWidget;
  source_url: string;
}

/** Stream-Alerts im Studio (SW-1): Quellen, Testalarm und die letzten Alerts zum Wiederholen. */
export function Alerts({
  widgets,
  events,
  overlays,
  messages,
}: {
  widgets: AlertWidget[];
  events: Page<AlertEvent>;
  overlays: OverlayWidget[];
  messages: Messages | null;
}) {
  const t = useMessages().alerts;
  const { refresh } = useArea();
  const { run, pending, error } = useAction();
  const [link, setLink] = useState('');
  const [live, setLive] = useState(widgets);
  const [from, setFrom] = useState(widgets);
  if (from !== widgets) {
    setFrom(widgets);
    setLive(widgets);
  }

  const any = widgets.length > 0;
  useEffect(() => {
    if (!any) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      api<Page<AlertWidget>>('GET', '/alert-widgets?limit=100').then(
        ({ items }) => setLive(items),
        // Der Zustand ist nur ein Hinweis; die nächste Frage kommt gleich.
        () => {},
      );
    };
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [any]);

  const add = (
    <button
      type="button"
      className="btn"
      aria-disabled={pending !== null}
      onClick={() =>
        run('add', async () => {
          const made = await api<Created>('POST', '/alert-widgets', { name: t.firstName });
          setLink(made.source_url);
          refresh();
        })
      }
    >
      <Icon name="plus" size={18} />
      {t.add}
    </button>
  );
  return (
    <Shell view="alerts" actions={any && widgets.length < ALERT_WIDGETS_MAX ? add : undefined}>
      <FeatureOff feature="stream_tools" />
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <section className="panel spill" aria-label={t.title}>
        {any ? (
          <ul>
            {live.map((widget) => (
              <Source key={widget.id} widget={widget} onLink={setLink} />
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{t.intro}</p>
            {add}
          </div>
        )}
      </section>
      {messages && <StreamMessages initial={messages} />}
      <Overlays overlays={overlays} />
      {any && <Log initial={events} />}
      {link && (
        <LinkBox
          title={t.linkTitle}
          text={t.linkText}
          steps={t.steps}
          url={link}
          onClose={() => setLink('')}
        />
      )}
    </Shell>
  );
}

function Source({ widget, onLink }: { widget: AlertWidget; onLink: (url: string) => void }) {
  const messages = useMessages();
  const t = messages.alerts;
  const locale = useLocale();
  const { data, open, act } = useArea();
  const { id, name, connected, last_shown_at } = widget;
  const path = `/alert-widgets/${id}`;
  const test = (event: AlertEventKind) => void act(() => api('POST', `${path}/test`, { event }), t.tested);
  return (
    <li className="post-row alert-row">
      <div className="post-info">
        <strong>{name}</strong>
        <small>
          {connected || last_shown_at
            ? last_shown_at
              ? t.shownAt(postTime(last_shown_at, data.user.time_zone, locale))
              : t.neverShown
            : t.offlineHint}
        </small>
      </div>
      <span className={connected ? 'tag' : 'tag calm'}>{connected ? t.connected : t.offline}</span>
      <div className="alert-actions">
        <Menu className="btn small" button={t.test}>
          {ALERT_EVENTS.map((event) => (
            <button key={event} type="button" onClick={() => test(event)}>
              {t.events[event]}
            </button>
          ))}
        </Menu>
        <button type="button" className="btn small" onClick={() => open({ kind: 'alerts', widget })}>
          {t.edit}
        </button>
        <SourceOptions name={name} path={path} removeText={t.removeText} onLink={onLink} />
      </div>
    </li>
  );
}

function Log({ initial }: { initial: Page<AlertEvent> }) {
  const t = useMessages().alerts;
  const locale = useLocale();
  const { data, act } = useArea();
  const { run, pending, error } = useAction();
  const [older, setOlder] = useState<Page<AlertEvent> | null>(null);
  const items = [...initial.items, ...(older?.items ?? [])];
  const cursor = older ? older.next_cursor : initial.next_cursor;
  return (
    <section className="panel" aria-label={t.log}>
      <header>
        <h2>{t.log}</h2>
      </header>
      {items.length ? (
        <ul>
          {items.map((item) => {
            const name = item.display_name || t.nobody;
            return (
              <li className="post-row alert-row" key={item.id}>
                <div className="post-info">
                  <strong>
                    {name} · {t.events[item.event]}
                    {item.amount && ` · ${formatPrice(item.amount.amount_minor, item.amount.currency)}`}
                    {item.quantity !== null &&
                      item.platform &&
                      ` · ${countText(item.event, item.quantity, item.platform, locale)}`}
                  </strong>
                  <small>
                    {item.platform && `${PLATFORM_NAMES[item.platform]} · `}
                    {postTime(item.created_at, data.user.time_zone, locale)}
                  </small>
                </div>
                <button
                  type="button"
                  className="btn small"
                  aria-label={t.againLabel(name)}
                  onClick={() => void act(() => api('POST', `/alert-events/${item.id}/repeat`), t.repeated)}
                >
                  {t.again}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="nothing">
          <p>{t.logNone}</p>
        </div>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {cursor && (
        <button
          type="button"
          className="btn small more"
          aria-disabled={pending !== null}
          onClick={() =>
            run('more', async () => {
              const next = await api<Page<AlertEvent>>('GET', `/alert-events?cursor=${cursor}`);
              setOlder({ items: [...(older?.items ?? []), ...next.items], next_cursor: next.next_cursor });
            })
          }
        >
          {t.more}
        </button>
      )}
    </section>
  );
}
