'use client';
import { useEffect, useState } from 'react';
import { meetingTime } from '@/lib/post-time';
import { useLocale } from '../i18n';

/** Zeit in der Zeitzone des Geräts. Der Server kennt sie nicht und nennt darum zuerst jene der Schweiz. */
export function MeetingTime({ at }: { at: string }) {
  const locale = useLocale();
  const [zone, setZone] = useState('Europe/Zurich');
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Zurich'), []);
  return <time dateTime={at}>{meetingTime(at, zone, locale)}</time>;
}
