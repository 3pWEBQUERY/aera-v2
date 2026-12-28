import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { Reading, Summary } from '@aera/core/episodes';
import { EpisodePage } from '@/components/episodes/public';
import { serverApi, getUser } from '@/lib/server';
import { loadSite, siteLinks } from '@/lib/site';
import { webOrigin } from '@/lib/config';
import { pageLook } from '@/lib/color';
import { detailMetadata } from '@/lib/seo';

type Props = { params: Promise<{ handle: string; id: string }> };
const read = cache(async (handle: string, id: string) => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) notFound();
  return (await serverApi<Reading>('/episodes/read?' + new URLSearchParams({ handle, id }))) ?? notFound();
});
export async function generateMetadata({ params }: Props) {
  const { handle, id } = await params;
  const [{ episode }, page] = await Promise.all([read(handle, id), loadSite(handle)]);
  return detailMetadata(page, page.url, {
    title: episode.content.title,
    description: episode.content.intro,
    path: '/serie/' + id,
  });
}
export default async function Page({ params }: Props) {
  const { handle, id } = await params;
  const [data, page, user, links, series] = await Promise.all([
    read(handle, id),
    loadSite(handle),
    getUser(),
    siteLinks(handle),
    serverApi<{ items: Summary[] }>('/episodes/index?handle=' + encodeURIComponent(handle)),
  ]);
  const login = webOrigin() + '/anmelden?weiter=' + encodeURIComponent('/c/' + handle + '/serie/' + id);
  const look = pageLook(page.theme);
  return (
    <main id="inhalt" {...look}>
      <EpisodePage
        key={id}
        pass={webOrigin() + '/fan-pass'}
        initial={data}
        handle={handle}
        home={links.home}
        others={series?.items ?? []}
        login={user && !user.mfa_required ? null : login}
      />
    </main>
  );
}
