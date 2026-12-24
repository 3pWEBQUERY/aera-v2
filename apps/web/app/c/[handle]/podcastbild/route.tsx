import { textOn } from '@aera/core/theme';
import { ImageResponse } from 'next/og';
import { loadSite } from '@/lib/site';

/** Apple verlangt ein Quadrat mit mindestens dieser Kante. */
const SIZE = 1400;

/** Titelbild des Podcast-Feeds (I-9): der Name auf der Farbe der Seite. */
export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { creator, theme } = await loadSite((await params).handle);
  const { name } = creator;
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        width: '100%',
        height: '100%',
        padding: 110,
        background: theme.accent_color,
        color: textOn(theme.accent_color),
        fontSize: name.length > 24 ? 130 : 190,
        lineHeight: 1.05,
        wordBreak: 'break-word',
      }}
    >
      {name}
    </div>,
    { width: SIZE, height: SIZE, headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
