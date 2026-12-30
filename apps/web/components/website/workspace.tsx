import type { EditorState } from '@aera/core/website';
import { serverApi } from '@/lib/server';
import type { Page, PostView, PublicPage } from '@/lib/types';
import { WebsiteEditor } from './editor';
import '@/app/studio/website/editor.css';

/** Die gleichen Vorschauquellen für «Meine Seite» und das Studio. Nur für den Inhaber laden. */
export async function WebsiteWorkspace({
  handle,
  initial,
  original,
  pageTools,
  publishOnOpen,
}: {
  handle: string;
  initial: EditorState;
  original: PublicPage;
  pageTools?: React.ReactNode;
  publishOnOpen?: boolean;
}) {
  const key = encodeURIComponent(handle);
  const [posts, episodes, football] = await Promise.all([
    serverApi<Page<PostView>>('/creators/' + key + '/posts?preview_as=visitor&limit=4'),
    serverApi<{ items: import('@aera/core/episodes').Summary[] }>('/episodes/index?handle=' + key, 'null'),
    serverApi<{ items: import('@aera/core/fm').Book[] }>('/fm/index?handle=' + key, 'null'),
  ]);
  return (
    <WebsiteEditor
      key={handle}
      pageTools={pageTools}
      publishOnOpen={publishOnOpen}
      initial={initial}
      original={original}
      posts={posts?.items ?? []}
      episodes={episodes?.items}
      football={football?.items}
    />
  );
}
