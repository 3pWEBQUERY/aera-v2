'use client';
import { useState } from 'react';
import { useMessages } from '../i18n';

/** Verdeckter Text (FO-11). Ein Klick zeigt ihn. */
export function Spoiler({ children }: { children: React.ReactNode }) {
  const t = useMessages().forum;
  const [open, setOpen] = useState(false);
  return open ? (
    <span className="spoiler">{children}</span>
  ) : (
    <button type="button" className="spoiler shut" onClick={() => setOpen(true)}>
      {t.spoiler}
    </button>
  );
}
