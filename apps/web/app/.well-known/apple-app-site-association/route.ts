import { webOrigin } from '@/lib/config';

const appID = 'CY2659G6Q3.com.ovateo.members';
const macAppID = 'CY2659G6Q3.com.ovateo.mac';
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

/** Der Mac übernimmt zusätzlich die Arbeitsbereiche für Creator. API-Links bleiben im Browser. */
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
          {
            appIDs: [macAppID],
            components: [
              { '/': '/konto/seite*', exclude: true },
              ...[
                'studio',
                'studio/*',
                'admin',
                'admin/*',
                'seite/ansicht',
                'start',
                'registrieren',
                'l/*',
                'e/*',
                'w/*',
                'sponsoring',
                'hilfe',
                'hilfe/*',
                'fm',
                'melden',
                'seite',
                'team',
                'beteiligungen',
                'einwilligung',
                'einwilligung/auszahlung',
                'einwilligung/ausweis',
                'stream-freigabe',
                'abmelden',
              ].map((name) => ({ '/': '/' + name })),
              ...[...areas, 'fan-pass', 'kooperationen'].flatMap((name) => [
                { '/': '/' + name },
                { '/': '/' + name + '/*' },
              ]),
            ],
          },
        ],
      },
      webcredentials: { apps: [appID, macAppID] },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
