'use client';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, setWorkspace } from '@/lib/api';
import { allowedLists, editorLists } from '@/lib/area-lists';
import type { AreaData } from '@/lib/area';
import type {
  AlertWidget,
  AutomationInput,
  Bundle,
  Collection,
  OverlayWidget,
  PostDraft,
  Product,
  StudioChoice,
  Tier,
} from '@/lib/types';
import { refreshWhenFree } from '@/lib/upload';
import { errorText } from '@/messages';
import { useMessages } from '../i18n';
import { ColorBox, FeatureBox, GuardianBox, OfferBox, PayoutBox, PublishBox } from './boxes';
import { EditorData } from './editor-data';
import { AreaContext, type Area } from './context';

const AlertEditor = dynamic(() => import('../alerts/alert-editor').then((m) => m.AlertEditor));
const OverlayEditor = dynamic(() => import('../alerts/overlay-editor').then((m) => m.OverlayEditor));
const BundleEditor = dynamic(() => import('./bundle-editor').then((m) => m.BundleEditor));
const AutomationEditor = dynamic(() => import('./automation-editor').then((m) => m.AutomationEditor));
const BulkEditor = dynamic(() => import('./bulk-editor').then((m) => m.BulkEditor));
const CollectionEditor = dynamic(() => import('./collection-editor').then((m) => m.CollectionEditor));
const PostEditor = dynamic(() => import('./post-editor').then((m) => m.PostEditor));
const TierEditor = dynamic(() => import('./offer-editors').then((m) => m.TierEditor));
const ProductEditor = dynamic(() => import('./product-editor').then((m) => m.ProductEditor));

export type Task =
  /** `post`: ein Beitrag, der nicht in AreaData steht. `day`: Tag, für den ein neuer Beitrag geplant wird. */
  | { kind: 'post'; id?: string; post?: PostDraft; day?: string; initialText?: string }
  | { kind: 'tier'; id?: string; tier?: Tier }
  | { kind: 'product'; id?: string; product?: Product }
  | { kind: 'bundle'; id?: string; bundle?: Bundle }
  /** `posts`: alle Beiträge zur Auswahl. */
  | { kind: 'collection'; first?: Collection; posts: PostDraft[] }
  | { kind: 'bulk'; posts: PostDraft[]; onDone: () => void }
  /** `first`: Stand oder Vorschlag, `targets`: gespeicherte Ziele auch jenseits der ersten Seite. */
  | { kind: 'automation'; id?: string; first?: AutomationInput; targets?: StudioChoice[] }
  | { kind: 'alerts'; widget: AlertWidget }
  | { kind: 'overlay'; overlay: OverlayWidget }
  | { kind: 'offer' | 'publish' | 'payout' | 'guardian' | 'color' | 'features' };
interface Toast {
  text: string;
  undo?: () => void;
}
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
    case 'new_post':
      return { kind: 'post' };
    case 'first_post': {
      const post = posts.find((p) => p.status === 'draft');
      return { kind: 'post', id: post?.id, post };
    }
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

  const missing = task
    ? allowedLists(data.user, editorLists(task.kind)).filter((key) => !data.loaded.includes(key))
    : [];
  return (
    <AreaContext value={area}>
      {children}
      {task && (
        <EditorData
          area={area}
          missing={missing}
          key={[data.user.id, data.creator.id, task.kind, ...missing].join(':')}
        >
          {task.kind === 'post' && (
            <PostEditor
              key={task.id}
              post={task.post ?? data.posts.find((p) => p.id === task.id)}
              day={task.day}
              initialText={task.initialText}
            />
          )}
          {task.kind === 'tier' && <TierEditor key={task.id} id={task.id} first={task.tier} />}
          {task.kind === 'collection' && (
            <CollectionEditor key={task.first?.id} known={task.first} posts={task.posts} />
          )}
          {task.kind === 'bulk' && <BulkEditor posts={task.posts} onDone={task.onDone} />}
          {task.kind === 'product' && <ProductEditor key={task.id} id={task.id} first={task.product} />}
          {task.kind === 'bundle' && <BundleEditor key={task.id} id={task.id} first={task.bundle} />}
          {task.kind === 'overlay' && <OverlayEditor key={task.overlay.id} overlay={task.overlay} />}
          {task.kind === 'alerts' && <AlertEditor key={task.widget.id} widget={task.widget} />}
          {task.kind === 'automation' && (
            <AutomationEditor id={task.id} first={task.first} targets={task.targets} />
          )}
          {task.kind === 'offer' && <OfferBox />}
          {task.kind === 'publish' && <PublishBox />}
          {task.kind === 'payout' && <PayoutBox />}
          {task.kind === 'guardian' && <GuardianBox />}
          {task.kind === 'color' && <ColorBox />}
          {task.kind === 'features' && <FeatureBox />}
        </EditorData>
      )}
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
