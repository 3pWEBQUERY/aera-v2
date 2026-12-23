import { textOn } from '@aera/core/theme';
import { ImageResponse } from 'next/og';
import { hostOf } from '@/lib/images';
import { loadPosts, loadSite, siteLinks } from '@/lib/site';

/** Karte zum Teilen für Seiten ohne eigenes Bild: Name oder Titel des Beitrags auf der Farbe der Seite (S-6). */
export async function GET(request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { creator, theme } = await loadSite((await params).handle);
  const slug = new URL(request.url).searchParams.get('beitrag');
  const post = slug
    ? (await loadPosts(creator.handle, `slug=${encodeURIComponent(slug.slice(0, 100))}`)).items[0]
    : undefined;
  const title = post?.title ?? creator.name;
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        padding: 80,
        background: theme.accent_color,
        color: textOn(theme.accent_color),
      }}
    >
      <div style={{ display: 'flex', fontSize: title.length > 60 ? 64 : 92, lineHeight: 1.1 }}>{title}</div>
      <div style={{ display: 'flex', fontSize: 34 }}>
        {post ? creator.name : hostOf(siteLinks(creator.handle).home)}
      </div>
    </div>,
    { width: 1200, height: 630, headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
