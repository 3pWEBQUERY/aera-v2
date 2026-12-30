import type { EditorState } from '@aera/core/website';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { WebsiteTools } from '@/components/area/website-tools';
import { PageEditor } from '@/components/area/page-editor';
import { WebsiteWorkspace } from '@/components/website/workspace';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import type { ManagedWishlist, PublicPage } from '@/lib/types';
import { siteSections } from '@/lib/site-sections';
import { getMessages, serverApi } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.title };
}

/** Ziel des Onboardings und Arbeitsfläche des Creators (MB-1 bis MB-9). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { aufgabe, auszahlung, ansicht } = await searchParams;
  const data = await loadArea('/seite');
  const [wishes, preview, messages, editor] = await Promise.all([
    data.user.team ? null : serverApi<ManagedWishlist>('/wishlist'),
    data.user.team ? null : serverApi<PublicPage>(`/creators/${data.creator.handle}?preview_as=visitor`),
    getMessages(),
    data.user.team ? null : serverApi<EditorState>('/creators/me/website?existing=true', 'null'),
  ]);
  const custom = editor?.draft || editor?.live ? editor : null;
  const website = ansicht !== 'klassisch' && preview ? custom : null;
  // Von Stripe zurück: Das Fenster zeigt den neuen Stand oder führt nochmals hin, falls der Link abgelaufen ist.
  const task = auszahlung ? 'payout_account' : typeof aufgabe === 'string' ? aufgabe : undefined;
  // Der klassische Freigabedialog würde den Website-Entwurf nicht mitveröffentlichen.
  const start = website && task === 'publish_page' ? 'publish_website' : task;
  return (
    <AreaProvider data={data} start={start}>
      {website && preview ? (
        <WebsiteWorkspace
          handle={data.creator.handle}
          initial={website}
          publishOnOpen={start === 'publish_website'}
          original={preview}
          pageTools={<WebsiteTools wishlist={wishes} />}
        />
      ) : (
        <PageEditor
          hasWebsite={!!custom}
          wishlist={wishes}
          visible={preview ? siteSections(preview, preview.post_count > 0, messages).map((s) => s.kind) : []}
        />
      )}
    </AreaProvider>
  );
}
