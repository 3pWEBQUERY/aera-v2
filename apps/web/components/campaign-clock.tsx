'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { Locale } from '@/messages';
import { Countdown } from './link-parts';

/** Länger kann ein Browser nicht warten. Wer die Seite wochenlang offen hat, lädt sie einmal zwischendurch neu. */
const LONGEST = 2 ** 31 - 1;

/** Countdown, nach dessen Ende sich die Seite den neuen Stand holt. */
export function CampaignClock({ title, at, locale }: { title: string; at: string; locale: Locale }) {
  const router = useRouter();
  useEffect(() => {
    // Eine Sekunde Reserve, falls die Uhr des Browsers vorgeht.
    const wait = Math.max(0, Date.parse(at) - Date.now()) + 1000;
    const timer = setTimeout(() => router.refresh(), Math.min(wait, LONGEST));
    return () => clearTimeout(timer);
  }, [at, router]);
  return <Countdown title={title} at={at} url="" locale={locale} />;
}
