import 'server-only';
import type { ReportTarget } from '@aera/core/moderation';
import { creatorHost, webOrigin } from './config';
import { loadPosts, loadSite } from './site';

export interface Reported {
  type: ReportTarget;
  id: string;
  title: string;
  /** Wohin es nach der Meldung zurückgeht. */
  url: string;
}

/** Zerlegt «mira.aera.example/beitrag/hallo» oder «aera.example/c/mira/beitrag/hallo». */
function parseAddress(address: string) {
  const text = /^https?:\/\//i.test(address) ? address : `https://${address}`;
  if (!URL.canParse(text)) return null;
  const { host, pathname } = new URL(text);
  const suffix = `.${creatorHost()}`;
  const path = host.endsWith(suffix) ? `/c/${host.slice(0, -suffix.length)}${pathname}` : pathname;
  if (!host.endsWith(suffix) && host !== creatorHost()) return null;
  const [, handle, slug] = path.match(/^\/c\/([a-z0-9-]+)(?:\/beitrag\/([^/]+))?\/?$/i) ?? [];
  return handle ? { handle, slug: slug && decodeURIComponent(slug) } : null;
}

/** Findet zu einer Adresse, was gemeldet wird. Null, wenn dort nichts Öffentliches liegt. */
export async function findReported(
  address: string,
  { comment, product }: { comment?: string; product?: string },
): Promise<Reported | null> {
  try {
    const place = parseAddress(address.trim());
    if (!place) return null;
    const { handle, slug } = place;
    const site = await loadSite(handle);
    const home = `${webOrigin()}/c/${handle}`;
    if (!slug) {
      const item = product && site.products.find(({ id }) => id === product);
      if (item) return { type: 'product', id: item.id, title: item.name, url: home };
      return { type: 'creator', id: site.creator.id, title: site.creator.name, url: home };
    }
    const [post] = (await loadPosts(handle, `slug=${encodeURIComponent(slug)}`)).items;
    if (!post) return null;
    const url = `${home}/beitrag/${post.slug}`;
    // Ob es den Kommentar gibt, prüft die API beim Senden.
    if (comment) return { type: 'comment', id: comment, title: post.title, url };
    return { type: 'post', id: post.id, title: post.title, url };
  } catch {
    // Die API kennt diese Seite nicht, oder jemand hat etwas Unlesbares eingegeben.
    return null;
  }
}
