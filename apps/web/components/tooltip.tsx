'use client';
import { useEffect, useState } from 'react';

/**
 * Name eines Knopfs, der nur ein Symbol zeigt. Geht sofort auf, beim Zeigen mit der Maus und mit der Tabulatortaste.
 * Den Namen für Screenreader trägt der Knopf selbst.
 */
export function Tooltip({ text, children }: { text: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    // Am Dokument, denn beim Darüberfahren liegt der Fokus anderswo.
    const escape = ({ key }: KeyboardEvent) => key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open]);
  return (
    <span
      className="has-tooltip"
      onPointerEnter={({ pointerType }) => pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      // Schliesst ein Dialog, kommt der Fokus zurück. Nach einem Klick soll der Hinweis dann zu bleiben (input-mode.tsx).
      onFocus={() => !document.documentElement.hasAttribute('data-pointer') && setOpen(true)}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen(false)}
    >
      {children}
      {open && (
        <span className="tooltip" aria-hidden="true">
          {text}
        </span>
      )}
    </span>
  );
}
