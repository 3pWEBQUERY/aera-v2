'use client';
import { titleFrom } from '@aera/core/uploads';
import { useState } from 'react';
import { linkTo } from '@/lib/files';
import { mediaPath } from '@/lib/images';
import type { MediaItem } from '@/lib/types';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { PlayerControls, usePlayer } from './player';

/** Player im Querformat mit dem Cover als Bild. */
export function AudioPlayer({
  media,
  artist,
  remember = false,
}: {
  media: MediaItem;
  artist: string;
  remember?: boolean;
}) {
  const p = useMessages().site.player;
  const title = media.title ?? titleFrom(media.file_name);
  const cover = media.cover_media_id && mediaPath(media.cover_media_id);
  const [src, setSrc] = useState('');
  const player = usePlayer({
    media,
    title,
    artist,
    cover,
    remember,
    load: async () => setSrc(await linkTo(media.id)),
  });
  return (
    <section className={cover ? 'player' : 'player plain'} aria-label={p.label('audio', title)}>
      {cover ? <img src={cover} alt="" /> : <Icon name="music" size={72} />}
      <audio
        ref={player.element as React.Ref<HTMLAudioElement>}
        key={src}
        src={src || undefined}
        autoPlay
        muted={player.muted}
        {...player.handlers}
      />
      <div className="player-panel">
        <div className="player-title">
          <strong>{title}</strong>
          <small>{artist}</small>
        </div>
        <PlayerControls player={player} kind="audio" title={title} />
        <p className="player-error" role="alert">
          {player.error}
        </p>
      </div>
    </section>
  );
}
