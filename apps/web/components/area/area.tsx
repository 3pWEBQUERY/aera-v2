'use client';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, setWorkspace } from '@/lib/api';
import type { AreaData } from '@/lib/area';
import type { AlertWidget, AutomationInput, OverlayWidget, PostDraft } from '@/lib/types';
import { refreshWhenFree } from '@/lib/upload';
import { errorText } from '@/messages';
import { AlertEditor } from '../alerts/alert-editor';
import { OverlayEditor } from '../alerts/overlay-editor';
import { useMessages } from '../i18n';
import { ColorBox, FeatureBox, GuardianBox, OfferBox, PayoutBox, PublishBox } from './boxes';
import { BundleEditor } from './bundle-editor';
import { AutomationEditor } from './automation-editor';
import { BulkEditor } from './bulk-editor';
import { CollectionEditor } from './collection-editor';
import { PostEditor } from './post-editor';
import { TierEditor } from './offer-editors';
import { ProductEditor } from './product-editor';

export type Task =
  /** `post`: ein Beitrag, der nicht in AreaData steht. `day`: Tag, für den ein neuer Beitrag geplant wird. */
  | { kind: 'post'; id?: string; post?: PostDraft; day?: string }
  | { kind: 'tier' | 'product' | 'bundle'; id?: string }
  /** `posts`: alle Beiträge zur Auswahl. */
  | { kind: 'collection'; id?: string; posts: PostDraft[] }
  | { kind: 'bulk'; posts: PostDraft[]; onDone: () => void }
  /** `first`: Stand oder Vorschlag, mit dem der Editor aufgeht. `posts`: alle veröffentlichten Beiträge. */
  | { kind: 'automation'; id?: string; first?: AutomationInput; posts: PostDraft[] }
  | { kind: 'alerts'; widget: AlertWidget }
  | { kind: 'overlay'; overlay: OverlayWidget }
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
  /** Führt eine Änderung ohne eigenen Dialog aus und meldet, wie sie ausging. */
  act: (change: () => Promise<unknown>, done: string, undo?: () => Promise<unknown>) => Promise<void>;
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
  const messages = useMessages();
  const t = messages.area;
  const router = useRouter();
  const [task, setTask] = useState<Task | null>(() => (start ? taskOf(start, data) : null));
  const [toast, setToast] = useState<Toast | null>(null);

  const close = useCallback(() => setTask(null), []);
  const area = useMemo(() => {
    const say = (text: string, undo?: () => void) => setToast({ text, undo });
    const refresh = () => refreshWhenFree(router.refresh);
    const act: Area['act'] = async (change, done, undo) => {
      try {
        await change();
        say(done, undo && (() => void act(undo, t.undone)));
      } catch (err) {
        say(errorText(messages, err instanceof ApiError ? err.code : 'internal_error'));
      }
      refresh();
    };
    return { data, open: setTask, close, say, refresh, act };
  }, [data, close, router, messages, t]);

  useEffect(() => {
    setWorkspace(data.creator.id);
    return () => setWorkspace(null);
  }, [data.creator.id]);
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
      {task?.kind === 'post' && (
        <PostEditor
          key={task.id}
          post={task.post ?? data.posts.find((p) => p.id === task.id)}
          day={task.day}
        />
      )}
      {task?.kind === 'tier' && <TierEditor key={task.id} id={task.id} />}
      {task?.kind === 'collection' && <CollectionEditor key={task.id} id={task.id} posts={task.posts} />}
      {task?.kind === 'bulk' && <BulkEditor posts={task.posts} onDone={task.onDone} />}
      {task?.kind === 'product' && <ProductEditor key={task.id} id={task.id} />}
      {task?.kind === 'bundle' && <BundleEditor key={task.id} id={task.id} />}
      {task?.kind === 'overlay' && <OverlayEditor key={task.overlay.id} overlay={task.overlay} />}
      {task?.kind === 'alerts' && <AlertEditor key={task.widget.id} widget={task.widget} />}
      {task?.kind === 'automation' && <AutomationEditor id={task.id} first={task.first} posts={task.posts} />}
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
              setToast(null);
              toast.undo?.();
            }}
          >
            {t.undo}
          </button>
        )}
      </div>
    </AreaContext>
  );
}
