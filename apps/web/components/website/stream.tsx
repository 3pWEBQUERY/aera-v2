import { PLATFORM_NAMES } from '@aera/core/channels';
import type { Block } from '@aera/core/website';
import type { ReactNode } from 'react';
import type { LiveChannel, PublicChannel } from '@/lib/types';
import { Icon } from '../icons';
import { LivePlayer } from '../live-now';
import { ContentList } from './content';
import { SetupHint } from './setup-hint';
import css from './stream.module.css';

/** Der Editor zeigt bei Sendepause eine lokale Vorschau. Ein Player lädt nur auf der
 * öffentlichen Seite und erst beim Klick, wie auf der bisherigen Creator-Seite. */
export function StreamBlock({
  block,
  streams,
  channels,
  support,
  preview,
}: {
  block: Block;
  streams: LiveChannel[];
  channels: PublicChannel[];
  support?: ReactNode;
  preview?: boolean;
}) {
  const platform = block.streamPlatform;
  const available = channels.filter((c) => !platform || c.platform === platform);
  const name = platform ? PLATFORM_NAMES[platform] : 'Twitch, Kick oder YouTube';
  const offline = !streams.length;
  return (
    <div className={css.stream}>
      <ContentList
        className="live-list"
        label={block.title || 'Stream'}
        layout={{ ...block, view: block.view ?? 'card' }}
      >
        {offline
          ? (available.length ? available : [null]).map((c) => (
              <div key={c?.url ?? 'sample'} className={css.card}>
                <div className={css.sample}>
                  <Icon name="stream_tools" size={32} />
                  <strong>{c?.channel ?? name}</strong>
                  <small>{c ? PLATFORM_NAMES[c.platform] + ' · Offline' : 'Stream-Vorschau'}</small>
                </div>
              </div>
            ))
          : streams.map((live) => (
              <div key={live.url} className={css.card} inert={preview}>
                <LivePlayer live={live} preview={preview} />
              </div>
            ))}
      </ContentList>
      {block.streamSupport !== false && support}
      {offline && (
        <SetupHint
          text={
            available.length
              ? 'Gerade läuft kein Stream. Der Abschnitt erscheint für Besucher, sobald du live bist.'
              : `Verknüpfe ${name} und aktiviere „Auf meiner Seite zeigen“. Der Abschnitt bleibt bis zum Livestream verborgen.`
          }
          href="/studio/kanaele"
          action={available.length ? 'Kanäle verwalten' : 'Kanal einrichten'}
        />
      )}
    </div>
  );
}
