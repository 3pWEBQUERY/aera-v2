import { escapeHtml, offlinePage } from '@/lib/offline-page';
import { MEMBER_HOME } from '@/lib/paths';
import { getLocale, getMessages } from '@/lib/server';

/** Was der Service Worker zeigt, wenn eine Seite ohne Verbindung nicht aufgeht (F-8). */
export async function GET() {
  const { webApp: t } = await getMessages();
  return offlinePage(
    await getLocale(),
    t.offline,
    `<h1>${escapeHtml(t.offline)}</h1><p>${escapeHtml(t.offlineText)}</p><a class="btn" href="${MEMBER_HOME}">${escapeHtml(t.retry)}</a>`,
  );
}
