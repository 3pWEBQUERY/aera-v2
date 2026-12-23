'use client';
import { useMessages } from '../i18n';
import { useUnread } from './use-unread';

/** Punkt in der Navigation der Fans. */
export function FanUnread({ initial }: { initial: boolean }) {
  const t = useMessages().inbox;
  return (
    useUnread('fan', initial) && (
      <i className="news">
        <span className="vh">{t.unread}</span>
      </i>
    )
  );
}
