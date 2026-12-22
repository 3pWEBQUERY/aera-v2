'use client';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AreaData } from '@/lib/area';
import { useMessages } from '../i18n';
import { ColorBox, FeatureBox, GuardianBox, OfferBox, PayoutBox, PublishBox } from './boxes';
import { PostEditor } from './post-editor';
import { ProductEditor, TierEditor } from './offer-editors';

export type Task =
  | { kind: 'post' | 'tier' | 'product'; id?: string }
  | { kind: 'offer' | 'publish' | 'payout' | 'guardian' | 'color' | 'features' };
interface Toast {
  text: string;
  undo?: () => void;
}
interface Area {
  data: AreaData;
  open: (task: Task) => void;
  close: () => void;
  say: (text: string, undo?: () => void) => void;
  /** Lädt den Stand vom Server neu, nachdem sich etwas geändert hat. */
  refresh: () => void;
}

const AreaContext = createContext<Area | null>(null);
export function useArea() {
  const area = useContext(AreaContext);
  if (!area) throw new Error('useArea braucht AreaProvider');
  return area;
}

/** Was hinter einem Punkt der Checkliste steckt. Der zweite Faktor führt ins Konto. */
export function taskOf(key: string, { posts, tiers }: AreaData): Task | null {
  switch (key) {
    case 'guardian_consent':
      return { kind: 'guardian' };
    case 'first_post':
      return { kind: 'post', id: posts.find((p) => p.status === 'draft')?.id };
    case 'tiers_ready':
      return { kind: 'tier', id: tiers.find((t) => t.status === 'draft')?.id };
    case 'payout_account':
      return { kind: 'payout' };
    case 'publish_page':
      return { kind: 'publish' };
    default:
      return null;
  }
}
/** Ziel einer Aufgabe der API, zum Beispiel «/seite?aufgabe=payout_account». */
export const taskAt = (path: string, data: AreaData) =>
  taskOf(new URLSearchParams(path.split('?')[1]).get('aufgabe') ?? '', data);

export function AreaProvider({
  data,
  start,
  children,
}: {
  data: AreaData;
  /** Punkt der Checkliste, der beim Öffnen der Seite gleich aufgeht. */
  start?: string;
  children: React.ReactNode;
}) {
  const t = useMessages().area;
  const router = useRouter();
  const [task, setTask] = useState<Task | null>(() => (start ? taskOf(start, data) : null));
  const [toast, setToast] = useState<Toast | null>(null);

  const close = useCallback(() => setTask(null), []);
  const area = useMemo(
    () => ({
      data,
      open: setTask,
      close,
      say: (text: string, undo?: () => void) => setToast({ text, undo }),
      refresh: () => router.refresh(),
    }),
    [data, close, router],
  );

  useEffect(() => {
    if (start) history.replaceState(null, '', location.pathname);
  }, [start]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 10_000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <AreaContext value={area}>
      {children}
      {task?.kind === 'post' && <PostEditor key={task.id} id={task.id} />}
      {task?.kind === 'tier' && <TierEditor key={task.id} id={task.id} />}
      {task?.kind === 'product' && <ProductEditor key={task.id} id={task.id} />}
      {task?.kind === 'offer' && <OfferBox />}
      {task?.kind === 'publish' && <PublishBox />}
      {task?.kind === 'payout' && <PayoutBox />}
      {task?.kind === 'guardian' && <GuardianBox />}
      {task?.kind === 'color' && <ColorBox />}
      {task?.kind === 'features' && <FeatureBox />}
      <div className={toast?.undo ? 'toast with-action' : 'toast'} role="status">
        {toast?.text}
        {toast?.undo && (
          <button
            type="button"
            onClick={() => {
              toast.undo?.();
              setToast(null);
            }}
          >
            {t.undo}
          </button>
        )}
      </div>
    </AreaContext>
  );
}
