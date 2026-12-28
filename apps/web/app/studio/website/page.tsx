import { notFound } from 'next/navigation';
import type { EditorState } from '@aera/core/website';
import { AreaProvider } from '@/components/area/area';
import { WebsiteEditor } from '@/components/website/editor';
import { loadArea } from '@/lib/area';
import { serverApi } from '@/lib/server';
import type { Page as ApiPage, PostView, PublicPage } from '@/lib/types';
import './editor.css';

export const metadata = { title: 'Website-Editor' };
export default async function Page() {
  const data = await loadArea('/studio/website');
  const path = '/creators/' + data.creator.handle;
  const handle = encodeURIComponent(data.creator.handle);
  const [initial, original, posts, episodes, football] = await Promise.all([
    serverApi<EditorState>('/creators/me/website'),
    serverApi<PublicPage>(path + '?preview_as=visitor'),
    serverApi<ApiPage<PostView>>(path + '/posts?preview_as=visitor&limit=4'),
    serverApi<{ items: import('@aera/core/episodes').Summary[] }>('/episodes/index?handle=' + handle, 'null'),
    serverApi<{ items: import('@aera/core/fm').Book[] }>('/fm/index?handle=' + handle, 'null'),
  ]);
  if (!initial || !original) notFound();
  return (
    <AreaProvider data={data}>
      <WebsiteEditor
        initial={initial}
        original={original}
        posts={posts?.items ?? []}
        episodes={episodes?.items}
        football={football?.items}
      />
    </AreaProvider>
  );
}
