'use client';
import { useEffect, useState } from 'react';
import { meetingTime } from '@/lib/post-time';
import { useLocale } from '../i18n';

/** Zeit in der Zeitzone des Geräts. Der Server kennt sie nicht und nennt darum zuerst jene der Schweiz. */
export function MeetingTime({ at }: { at: string }) {
  const locale = useLocale();
  const [zone, setZone] = useState('Europe/Zurich');
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Zurich'), []);
  // WebKit und Node setzen selbst bei gleicher Zeitzone andere Satzzeichen beim Wochentag.
  return (
    <time dateTime={at} suppressHydrationWarning>
      {meetingTime(at, zone, locale)}
    </time>
  );
}
