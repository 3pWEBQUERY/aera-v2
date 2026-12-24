import { getMessages } from '@/lib/server';
import { MEMBER_HOME } from '@/lib/paths';

/** Angaben zur installierbaren Web-App (F-8). Eingebunden ist sie nur auf der Hauptdomain (app/layout.tsx). */
export async function GET() {
  const t = await getMessages();
  const icon = (name: string, size: number, purpose = 'any') => ({
    src: `/app/${name}-${size}.png`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    purpose,
  });
  const shortcut = (name: string, url: string) => ({ name, url, icons: [icon('icon', 192)] });
  return Response.json(
    {
      id: '/',
      name: 'Ovateo',
      short_name: 'Ovateo',
      description: t.webApp.description,
      start_url: MEMBER_HOME,
      scope: '/',
      display: 'standalone',
      background_color: '#f4f5f7',
      theme_color: '#14161b',
      icons: [icon('icon', 192), icon('icon', 512), icon('maskable', 512, 'maskable')],
      shortcuts: [
        shortcut(t.library.inbox, '/postfach'),
        shortcut(t.library.library, '/bibliothek'),
        shortcut(t.library.discover, '/entdecken'),
      ],
    },
    { headers: { 'content-type': 'application/manifest+json' } },
  );
}
