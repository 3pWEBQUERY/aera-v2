'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { loadLists, type AreaList, type AreaLists } from '@/lib/area-lists';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { AreaContext, type Area } from './context';

/** Ein leeres Suchergebnis ist etwas anderes als eine fehlgeschlagene Anfrage.
 * Erst mit vollständigen Auswahlwerten darf ein Editor seinen Formularzustand anlegen. */
export function EditorData({
  area,
  missing,
  children,
}: {
  area: Area;
  missing: AreaList[];
  children: ReactNode;
}) {
  const { area: t, crash, studio } = useMessages();
  const [extra, setExtra] = useState<AreaLists | 'failed' | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Der Aufrufer verwendet die fehlenden Listen und den Arbeitsbereich als React-Key.
  const [keys] = useState(missing);
  const creator = area.data.creator.id;
  useEffect(() => {
    if (!keys.length) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    loadLists(keys, <T,>(path: string) =>
      api<T>('GET', path, undefined, { 'x-workspace': creator }, false, signal),
    ).then(
      (value) => {
        if (!controller.signal.aborted) setExtra(value);
      },
      () => {
        if (!controller.signal.aborted) setExtra('failed');
      },
    );
    return () => controller.abort();
  }, [keys, attempt, creator]);

  if (!keys.length) return children;
  if (!extra || extra === 'failed')
    return (
      <Dialog title={extra === 'failed' ? crash.title : studio.videos.loading} onClose={area.close}>
        <div className="actions">
          <button type="button" className="btn" onClick={area.close}>
            {t.cancel}
          </button>
          {extra === 'failed' && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setExtra(null);
                setAttempt((n) => n + 1);
              }}
            >
              {crash.retry}
            </button>
          )}
        </div>
      </Dialog>
    );
  const patch = Object.fromEntries(
    keys.flatMap((key) => {
      const cursor = `${key}Cursor` as const;
      return [[key, extra[key]], ...(cursor in extra ? [[cursor, extra[cursor as keyof AreaLists]]] : [])];
    }),
  );
  const data = { ...area.data, ...patch, loaded: [...area.data.loaded, ...keys] };
  return <AreaContext value={{ ...area, data }}>{children}</AreaContext>;
}
