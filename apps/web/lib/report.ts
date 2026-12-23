import 'server-only';
import { hostname } from '@aera/core/domain';
import type { ReportTarget } from '@aera/core/moderation';
import { creatorHost, webOrigin } from './config';
import { serverApi } from './server';
import { loadPosts, loadProduct, loadSite } from './site';

export interface Reported {
  type: ReportTarget;
  id: string;
  title: string;
  /** Wohin es nach der Meldung zurückgeht. */
  url: string;
}

/**
 * Zerlegt «mira.aera.example/beitrag/hallo», «mira.example/beitrag/hallo» (eigene Domain) oder
 * «aera.example/c/mira/beitrag/hallo». Die Link-Seite zählt als Seite.
 */
async function parseAddress(address: string) {
  const text = /^https?:\/\//i.test(address) ? address : `https://${address}`;
  if (!URL.canParse(text)) return null;
  const { host, pathname } = new URL(text);
  const suffix = `.${creatorHost()}`;
  let path = pathname;
  if (host.endsWith(suffix)) path = `/c/${host.slice(0, -suffix.length)}${pathname}`;
  else if (host !== creatorHost()) {
    // Eigene Domain eines Creators (S-2).
    const name = hostname(host.replace(/:\d+$/, ''));
    const own = name && (await serverApi<{ handle: string }>(`/hosts/${name}`));
    if (!own) return null;
    path = `/c/${own.handle}${pathname}`;
  }
  const [, handle, kind, slug] =
    path.match(/^\/c\/([a-z0-9-]+)(?:\/links|\/(beitrag|produkt)\/([^/]+))?\/?$/i) ?? [];
  return handle ? { handle, kind, slug: slug && decodeURIComponent(slug) } : null;
}

/** Findet zu einer Adresse, was gemeldet wird. Null, wenn dort nichts Öffentliches liegt. */
export async function findReported(address: string, comment?: string): Promise<Reported | null> {
  try {
    const place = await parseAddress(address.trim());
    if (!place) return null;
    const { handle, kind, slug } = place;
    const site = await loadSite(handle);
    const home = `${webOrigin()}/c/${handle}`;
    if (!slug) {
      return { type: 'creator', id: site.creator.id, title: site.creator.name, url: home };
    }
    if (kind === 'produkt') {
      const { id, name } = await loadProduct(handle, slug);
      return { type: 'product', id, title: name, url: `${home}/produkt/${slug}` };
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
