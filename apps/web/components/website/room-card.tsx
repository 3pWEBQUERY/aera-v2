'use client';

import type { Destination } from '@aera/core/website';
import { cardImagePath } from '@/lib/images';
import { RoomIcon } from '../chat/room-icon';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import styles from './room-card.module.css';

/** Gleiche Kanalvorschau im Abschnitt und in der Chat-Übersicht des Editors. */
export function RoomCardContent({ room, meta = true }: { room: Destination; meta?: boolean }) {
  const { site, chat } = useMessages();
  const image = cardImagePath(room);
  return (
    <>
      {image && <img src={image} alt="" loading="lazy" />}
      <span className={styles.room}>
        <span className={styles.symbol} aria-hidden="true">
          {room.locked ? <Icon name="lock" /> : <RoomIcon icon={room.roomIcon} />}
        </span>
        <span className={styles.copy}>
          <strong>{room.title}</strong>
          {room.locked ? (
            <small>{room.roomAccess ? site[room.roomAccess] : chat.locked}</small>
          ) : (
            meta && room.desc && <small>{room.desc}</small>
          )}
        </span>
        <Icon name="forth" size={17} />
      </span>
    </>
  );
}
