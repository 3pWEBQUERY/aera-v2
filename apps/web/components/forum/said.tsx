'use client';
import { useCallback, useEffect, useState } from 'react';

/** Kurze Meldung am unteren Rand, die von selbst verschwindet. */
export function useSaid() {
  const [said, setSaid] = useState({ text: '' });
  useEffect(() => {
    if (!said.text) return;
    const timer = setTimeout(() => setSaid({ text: '' }), 5000);
    return () => clearTimeout(timer);
  }, [said]);
  const say = useCallback((text: string) => setSaid({ text }), []);
  return [
    <p className="toast" role="status" key="said">
      {said.text}
    </p>,
    say,
  ] as const;
}
