import 'server-only';
import { creatorUrl } from '@aera/core/page';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { SiteLinks } from '@/components/site';
import { webOrigin } from './config';
import { serverApi } from './server';
import type { Page, PostView, PublicPage } from './types';

const load = async <T>(path: string) => (await serverApi<T>(path)) ?? notFound();

/** Je Anfrage einmal, auch wenn Titel und Inhalt dieselbe Seite brauchen. */
export const loadSite = cache((handle: string) =>
  load<PublicPage>(`/creators/${encodeURIComponent(handle)}`),
);
export const loadPosts = cache((handle: string, query: string) =>
  load<Page<PostView>>(`/creators/${encodeURIComponent(handle)}/posts?${query}`),
);

export function siteLinks(handle: string, older: string | null = null): SiteLinks {
  const home = creatorUrl(webOrigin(), handle);
  return {
    home,
    post: (slug) => `${home}/beitrag/${slug}`,
    follow: `${webOrigin()}/folgen/${handle}`,
    signIn: (slug) => `${webOrigin()}/anmelden?weiter=${encodeURIComponent(`/c/${handle}/beitrag/${slug}`)}`,
    older: older && `${home}?cursor=${encodeURIComponent(older)}`,
  };
}
