'use client';
import { OVERLAY_REFRESH_MS, OVERLAY_TOKEN_HEADER, type OverlayShow } from '@aera/core/stream';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useMessages } from '../i18n';
import { OverlayCard } from './overlay-card';

type State = 'missing' | 'connecting' | 'open' | 'revoked';

/** Browser-Quelle für OBS und Streamlabs: durchsichtig, zeigt die letzten Unterstützer oder die Bestenliste. */
export function OverlaySource() {
  const t = useMessages();
  const [state, setState] = useState<State>('connecting');
  const [show, setShow] = useState<OverlayShow | null>(null);
  /** Nur im gewöhnlichen Browser hilft ein Hinweis. */
  const [hint, setHint] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add('see-through');
    setHint(!('obsstudio' in window));
    // Wer den Link in der Adresszeile austauscht, erwartet die neue Quelle.
    const reload = () => location.reload();
    addEventListener('hashchange', reload);
    const token = location.hash.slice(1);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const next = await api<OverlayShow>('GET', '/stream-overlay', undefined, {
          [OVERLAY_TOKEN_HEADER]: token,
        });
        if (stopped) return;
        setShow(next);
        setState('open');
      } catch (err) {
        if (stopped) return;
        if (err instanceof ApiError && err.status === 401) {
          setShow(null);
          return setState('revoked');
        }
        // Bei einem Ausfall bleibt der letzte Stand stehen.
      }
      timer = setTimeout(load, OVERLAY_REFRESH_MS);
    };
    if (/^[\w-]+$/.test(token)) void load();
    else setState('missing');
    return () => {
      stopped = true;
      clearTimeout(timer);
      removeEventListener('hashchange', reload);
      document.documentElement.classList.remove('see-through');
    };
  }, []);

  return (
    <main id="inhalt" className="overlay-source">
      <h1 className="vh">{t.stream.overlays}</h1>
      {show && <OverlayCard {...show} />}
      {hint && <p className="alert-hint">{t.alerts.source[state]}</p>}
    </main>
  );
}
