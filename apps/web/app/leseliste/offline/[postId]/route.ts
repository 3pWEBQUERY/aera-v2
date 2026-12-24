import { createElement } from 'react';
import { RichText } from '@/components/rich-text';
import { eventDate } from '@/components/page-parts';
import { mediaPath } from '@/lib/images';
import { escapeHtml, offlinePage } from '@/lib/offline-page';
import { OFFLINE_LIST } from '@/lib/paths';
import { getLocale, getMessages, serverApi } from '@/lib/server';
import type { Page, PostView, ReadingItem } from '@/lib/types';

/** Ein gemerkter Beitrag zum Lesen ohne Verbindung: Text und Bilder, alles andere nur als Hinweis (F-8). */
export async function GET(_: Request, { params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params;
  const list = await serverApi<{ items: ReadingItem[] }>(
    `/library/reading-list?post_id=${encodeURIComponent(postId)}`,
  );
  if (!list) return new Response(null, { status: 401 });
  const [item] = list.items;
  const posts =
    item &&
    (await serverApi<Page<PostView>>(
      `/creators/${encodeURIComponent(item.creator.handle)}/posts?slug=${encodeURIComponent(item.slug)}`,
    ));
  const post = posts?.items[0];
  if (!item || !post?.has_access) return new Response(null, { status: 404 });
  const [{ reading: t }, locale] = await Promise.all([getMessages(), getLocale()]);
  // Next lässt den Baustein in Routen nur nachgeladen zu.
  const { renderToStaticMarkup } = await import('react-dom/server');
  const pictures = post.media
    .filter((media) => media.kind === 'image')
    .map((media) => `<img src="${mediaPath(media.id)}" alt="${escapeHtml(media.alt_text ?? '')}">`);
  const more = post.poll || post.media.some((media) => media.kind !== 'image');
  const link =
    post.link_url && `<p><a href="${escapeHtml(post.link_url)}">${escapeHtml(post.link_url)}</a></p>`;
  return offlinePage(
    locale,
    post.title,
    `<h1>${escapeHtml(post.title)}</h1>
<p class="sub">${escapeHtml(item.creator.name)}, ${escapeHtml(eventDate(post.published_at, locale))}</p>
${pictures.join('')}${renderToStaticMarkup(createElement(RichText, { blocks: post.blocks }))}${link ?? ''}
${more ? `<p class="sub">${escapeHtml(t.needsOnline)}</p>` : ''}
<p><a href="/c/${item.creator.handle}/beitrag/${item.slug}">${escapeHtml(t.original)}</a></p>
<a class="btn" href="${OFFLINE_LIST}">${escapeHtml(t.back)}</a>`,
  );
}
