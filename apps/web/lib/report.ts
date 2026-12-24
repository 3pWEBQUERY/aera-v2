import 'server-only';
import { hostname } from '@aera/core/domain';
import type { ReportTarget } from '@aera/core/moderation';
import { creatorHost, webOrigin } from './config';
import { loadChats, loadThread } from './forum';
import { inboxPath } from './inbox';
import { getUser, serverApi } from './server';
import { loadPosts, loadProduct, loadSite } from './site';
import type { Conversation } from './types';

const UUID = /^[0-9a-f-]{36}$/;

export interface Reported {
  type: ReportTarget;
  id: string;
  title: string;
  /** Wohin es nach der Meldung zurückgeht. */
  url: string;
}

/**
 * Zerlegt «mira.aera.example/beitrag/hallo», «mira.example/beitrag/hallo» (eigene Domain) oder
 * «aera.example/c/mira/beitrag/hallo». Die Link-Seite, ein Forum und ein Kanal als Ganzes zählen als Seite.
 */
async function parseAddress(address: string) {
  const text = /^https?:\/\//i.test(address) ? address : `https://${address}`;
  if (!URL.canParse(text)) return null;
  const { host, pathname, searchParams } = new URL(text);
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
  const [, handle, kind, slug, thread] =
    path.match(
      /^\/c\/([a-z0-9-]+)(?:\/(?:links|forum|chat)|\/(beitrag|produkt|bundle|kurs|forum|chat)\/([^/]+)(?:\/([^/]+))?)?\/?$/i,
    ) ?? [];
  if (!handle || (thread && kind !== 'forum')) return null;
  const name = (part?: string) => part && decodeURIComponent(part);
  // Ein Link auf eine Antwort im Forum oder auf eine Nachricht im Kanal nennt sie in der Adresse.
  return {
    handle,
    kind,
    slug: name(slug),
    thread: name(thread),
    branch: searchParams.get('ast') ?? searchParams.get('nachricht') ?? undefined,
  };
}

/** Findet eine Nachricht aus einem eigenen Gespräch. Ob es sie gibt, prüft die API beim Senden. */
export async function findMessage(talkId: string, id: string): Promise<Reported | null> {
  if (!UUID.test(talkId) || !UUID.test(id)) return null;
  const [talk, user] = await Promise.all([
    serverApi<Conversation>(`/conversations/${talkId}`).catch(() => null),
    getUser(),
  ]);
  if (!talk || !user) return null;
  const side = talk.creator.id === (user.team?.creator_id ?? user.creator_id) ? 'creator' : 'fan';
  const title = side === 'creator' ? talk.fan_name : talk.creator.name;
  return { type: 'message', id, title, url: `${inboxPath[side]}/${talkId}` };
}

/** Findet zu einer Adresse, was gemeldet wird. Null, wenn dort nichts Öffentliches liegt. */
export async function findReported(address: string, comment?: string): Promise<Reported | null> {
  try {
    const place = await parseAddress(address.trim());
    if (!place) return null;
    const { handle, kind, slug, thread, branch } = place;
    const site = await loadSite(handle);
    const home = `${webOrigin()}/c/${handle}`;
    if (kind === 'forum' && slug && thread) {
      const { thread: found } = await loadThread(handle, slug, thread);
      const url = `${home}/forum/${slug}/${thread}`;
      const answer = comment ?? branch;
      return answer
        ? { type: 'forum_comment', id: answer, title: found.title, url }
        : { type: 'forum_thread', id: found.id, title: found.title, url };
    }
    if (kind === 'chat' && slug && (comment ?? branch)) {
      const chat = (await loadChats(handle)).items.find((item) => item.slug === slug);
      if (!chat) return null;
      const url = `${home}/chat/${slug}`;
      return { type: 'forum_comment', id: (comment ?? branch)!, title: chat.name, url };
    }
    // Ein Bundle besteht aus Produkten und Kursen, ein Kurs aus Lektionen; gemeldet wird die Seite.
    if (!slug || ['forum', 'chat', 'bundle', 'kurs'].includes(kind!)) {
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
