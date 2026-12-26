import { webOrigin } from '@/lib/config';

const appID = 'CY2659G6Q3.com.ovateo.members';
const areas = [
  'anmelden/link',
  'uebersicht',
  'entdecken',
  'postfach',
  'bibliothek',
  'leseliste',
  'mitteilungen',
  'mitgliedschaften',
  'kaeufe',
  'bestellungen',
  'anfragen',
  'calls',
  'empfehlen',
  'mein-heft',
  'konto',
  'nachricht',
  'folgen',
  'geschenk',
  'einladung',
  'warteliste',
  'termin',
  'c',
];

/** iOS darf nur die Mitgliederpfade der Hauptdomain übernehmen. */
export function GET(request: Request) {
  const host = request.headers.get('host')?.split(':')[0];
  if (host !== new URL(webOrigin()).hostname) return new Response(null, { status: 404 });
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [appID],
            components: [
              { '/': '/konto/seite*', exclude: true },
              ...areas.flatMap((name) => [{ '/': '/' + name }, { '/': '/' + name + '/*' }]),
            ],
          },
        ],
      },
      webcredentials: { apps: [appID] },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
