'use client';
import { PLATFORM_NAMES } from '@aera/core/channels';
import { useState } from 'react';
import type { LiveChannel } from '@/lib/types';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { SocialIcon } from './social-icons';

/** Laufender Stream (SA-2). Erst der Klick lädt den Player; vorher erfährt die Plattform nichts vom Besuch. */
export function LivePlayer({ live, preview }: { live: LiveChannel; preview?: boolean }) {
  const t = useMessages().liveNow;
  const [src, setSrc] = useState('');
  const { platform, channel, player_url } = live;
  const name = PLATFORM_NAMES[platform];
  return (
    <figure className="live">
      {src ? (
        <iframe
          className="live-frame"
          src={src}
          title={live.title || channel}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms"
        />
      ) : (
        <button
          type="button"
          className="live-frame live-start"
          onClick={() =>
            // Twitch verlangt die Domain, auf der sein Player steht. Sie kann auch die eigene des Creators sein.
            !preview &&
            setSrc(platform === 'twitch' ? `${player_url}&parent=${location.hostname}` : player_url)
          }
        >
          <Icon name="play" size={30} />
          <strong>{t.play(name)}</strong>
          <small>{t.note}</small>
        </button>
      )}
      <figcaption>
        <SocialIcon network={platform} size={18} />
        <span>
          <strong>{live.title || channel}</strong>
          <a href={live.url} target="_blank" rel="noopener noreferrer">
            {t.open(name)}
          </a>
        </span>
      </figcaption>
    </figure>
  );
}
