import { isLocale } from '@aera/core/translation';
import { ImageResponse } from 'next/og';
import { loadMessages } from '@/messages';

/** Die Karte hängt nur von der Sprache der URL ab, nie vom angemeldeten Konto. */
export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get('sprache');
  const { hero } = (await loadMessages(isLocale(key) ? key : 'de')).home;
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        padding: 72,
        background: '#242333',
        color: '#fff',
      }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', fontSize: 56, fontWeight: 700, letterSpacing: -2 }}
      >
        <svg width="64" height="64" viewBox="0 0 32 32" style={{ marginRight: 16 }}>
          <path
            d="M6 12l-2 9M16 4L10 29M22 7l-4 18M28 13l-2 7"
            stroke="#fff"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        </svg>
        Ovateo
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          fontSize: 76,
          lineHeight: 1.08,
          letterSpacing: -3,
        }}
      >
        <div>{hero.title1 + ' ' + hero.title2}</div>
        <div style={{ color: '#f7c9a5' }}>{hero.title3}</div>
      </div>
      <div style={{ fontSize: 31 }}>{hero.label}</div>
    </div>,
    { width: 1200, height: 630, headers: { 'cache-control': 'public, max-age=86400' } },
  );
}
