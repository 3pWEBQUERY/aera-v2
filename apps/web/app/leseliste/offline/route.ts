import { escapeHtml, offlinePage } from '@/lib/offline-page';
import { MEMBER_HOME, offlinePost } from '@/lib/paths';
import { getLocale, getMessages, serverApi } from '@/lib/server';
import type { ReadingItem } from '@/lib/types';

/** Leseliste, wie sie das Gerät ohne Verbindung zeigt (F-8). lib/reading-list.ts speichert sie dort. */
export async function GET() {
  const list = await serverApi<{ items: ReadingItem[] }>('/library/reading-list');
  if (!list) return new Response(null, { status: 401 });
  const { reading, webApp } = await getMessages();
  const items = list.items.map(
    (item) =>
      `<li><a href="${offlinePost(item)}"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.creator.name)}</small></a></li>`,
  );
  return offlinePage(
    await getLocale(),
    webApp.offline,
    `<h1>${escapeHtml(webApp.offline)}</h1><p>${escapeHtml(reading.offlineText)}</p>
<ul class="list">${items.join('')}</ul><a class="btn" href="${MEMBER_HOME}">${escapeHtml(webApp.retry)}</a>`,
  );
}
