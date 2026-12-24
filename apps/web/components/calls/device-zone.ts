'use client';
import { useEffect, useState } from 'react';

/** Zeitzone des Geräts, sobald sie von der des Kontos abweicht. Der Server kennt sie nicht, darum erst danach. */
export function useOtherZone(zone: string) {
  const [device, setDevice] = useState<string | null>(null);
  useEffect(() => setDevice(Intl.DateTimeFormat().resolvedOptions().timeZone || null), []);
  return device && device !== zone ? device : null;
}
