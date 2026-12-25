import type { ProfileNetwork, ProfileLink } from '@aera/core/link-page';
import type { SearchParams } from '@/lib/paths';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Design } from '@/components/studio/design';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, PostView, PublicPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.design };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { profil, profilfehler } = await searchParams;
  const draft = typeof profil === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(profil) ? '?draft=' + profil : '';
  const data = await loadArea('/studio/design');
  const path = `/creators/${data.creator.handle}`;
  const [social, page, posts] = await Promise.all([
    serverApi<{ networks: ProfileNetwork[]; draft: ProfileLink | null }>('/social-profiles' + draft),
    serverApi<PublicPage>(`${path}?preview_as=visitor`),
    serverApi<ApiPage<PostView>>(`${path}/posts?preview_as=visitor&limit=4`),
  ]);
  if (!page || !posts) notFound();
  return (
    <AreaProvider data={data}>
      <Design
        page={page}
        posts={posts.items}
        profiles={{
          networks: social?.networks ?? [],
          draft: social?.draft ?? null,
          failed: Boolean(profilfehler || (profil && !social?.draft)),
        }}
      />
    </AreaProvider>
  );
}
