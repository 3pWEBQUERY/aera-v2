import { notFound } from 'next/navigation';
import type { EditorState } from '@aera/core/website';
import { AreaProvider } from '@/components/area/area';
import { WebsiteWorkspace } from '@/components/website/workspace';
import { loadArea } from '@/lib/area';
import { serverApi } from '@/lib/server';
import type { PublicPage } from '@/lib/types';

export const metadata = { title: 'Website-Editor' };
export default async function Page() {
  const data = await loadArea('/studio/website');
  const [initial, original] = await Promise.all([
    serverApi<EditorState>('/creators/me/website'),
    serverApi<PublicPage>('/creators/' + data.creator.handle + '?preview_as=visitor'),
  ]);
  if (!initial || !original) notFound();
  return (
    <AreaProvider data={data}>
      <WebsiteWorkspace handle={data.creator.handle} initial={initial} original={original} />
    </AreaProvider>
  );
}
