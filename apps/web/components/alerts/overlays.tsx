'use client';
import { OVERLAY_KINDS, OVERLAYS_MAX, type OverlayKind } from '@aera/core/stream';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { OverlayWidget } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { LinkBox } from './link-box';
import { SourceOptions } from './source-options';

/** Overlays im Studio (SW-2): letzte Unterstützer und Bestenliste. */
export function Overlays({ overlays }: { overlays: OverlayWidget[] }) {
  const { alerts, stream: t } = useMessages();
  const { open, refresh } = useArea();
  const { run, error } = useAction();
  const [link, setLink] = useState('');
  const add = (kind: OverlayKind) =>
    run('add', async () => {
      const made = await api<{ source_url: string }>('POST', '/overlay-widgets', {
        kind,
        name: t.kinds[kind],
      });
      setLink(made.source_url);
      refresh();
    });
  return (
    <section className="panel stream-panel" aria-labelledby="overlays">
      <header className="between">
        <h2 id="overlays">{t.overlays}</h2>
        {overlays.length < OVERLAYS_MAX && (
          <Menu
            className="btn small"
            button={
              <>
                <Icon name="plus" size={16} />
                {t.add}
              </>
            }
          >
            {OVERLAY_KINDS.map((kind) => (
              <button key={kind} type="button" onClick={() => add(kind)}>
                {t.kinds[kind]}
              </button>
            ))}
          </Menu>
        )}
      </header>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {overlays.length ? (
        <ul>
          {overlays.map((overlay) => (
            <li key={overlay.id} className="post-row alert-row">
              <div className="post-info">
                <strong>{overlay.name}</strong>
                <small>
                  {t.kinds[overlay.kind]}
                  {overlay.kind === 'top' && ` · ${t.periods[overlay.period]}`}
                </small>
              </div>
              <div className="alert-actions">
                <button
                  type="button"
                  className="btn small"
                  aria-label={t.editLabel(overlay.name)}
                  onClick={() => open({ kind: 'overlay', overlay })}
                >
                  {alerts.edit}
                </button>
                <SourceOptions
                  name={overlay.name}
                  path={`/overlay-widgets/${overlay.id}`}
                  removeText={t.removeText}
                  onLink={setLink}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="nothing">
          <p>{t.overlaysIntro}</p>
        </div>
      )}
      {link && (
        <LinkBox
          title={alerts.linkTitle}
          text={t.linkText}
          steps={t.steps}
          url={link}
          onClose={() => setLink('')}
        />
      )}
    </section>
  );
}
