'use client';
import { useEffect, useState } from 'react';
import { finishSignInPopup } from '@/lib/sign-in-popup';
import { useMessages } from './i18n';

export function FinishPopup({ next }: { next: string }) {
  const t = useMessages();
  const [taken, setTaken] = useState(false);
  useEffect(() => finishSignInPopup(next, () => setTaken(true)), [next]);
  return (
    <>
      <h1>{t.popup.title}</h1>
      <p className="lead" role="status">
        {taken ? t.popup.done : t.popup.lead}
      </p>
      {/* Ein echter Seitenwechsel, denn die Anmeldung hat sich eben geändert. */}
      <a className="btn" href={next}>
        {t.popup.next}
      </a>
    </>
  );
}
