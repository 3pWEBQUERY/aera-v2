import type { Field, Goal } from '@aera/core/episodes';

type Format = { name: string; series: string; unit: string; example: string; question: string; link: string };
export function formats(de: boolean): Record<Field, Format> {
  const rows: Record<Field, string[]> = de
    ? {
        gaming: [
          'Gaming',
          'Spieltage',
          'Mission',
          'Finale gegen den Tabellenführer',
          'Wen sollen wir verpflichten?',
          'Highlight',
        ],
        beauty: [
          'Beauty',
          'Looks',
          'Schritt',
          'Abendlook mit nur drei Produkten',
          'Welchen Look schminken wir als Nächstes?',
          'Produktdetails',
        ],
        fitness: [
          'Fitness',
          'Trainingspläne',
          'Übung',
          'Mobilität nach dem Aufstehen',
          'Was trainieren wir am Freitag?',
          'Technikvideo',
        ],
        cooking: [
          'Kochen',
          'Rezepte',
          'Zutat',
          'Zitronenrisotto mit Salbei',
          'Welche Variante kochen wir zusammen?',
          'Zubereitung',
        ],
        music: [
          'Musik',
          'Studio-Sessions',
          'Hörprobe',
          'Zwei Refrains für unsere neue Single',
          'Welche Version bleibt auf dem Album?',
          'Anhören',
        ],
        podcast: [
          'Podcast',
          'Episoden',
          'Kapitel',
          'Wie entsteht ein Hörspiel?',
          'Wen laden wir zur nächsten Folge ein?',
          'Zur Quelle',
        ],
        photo: [
          'Fotografie',
          'Bildstrecken',
          'Aufnahme',
          'Porträts im letzten Tageslicht',
          'Welches Motiv soll in den Druck?',
          'Aufnahmedaten',
        ],
        art: [
          'Kunst',
          'Werkserien',
          'Arbeitsschritt',
          'Vom ersten Strich bis zum Linoldruck',
          'Welche Skizze soll ich ausarbeiten?',
          'Detailansicht',
        ],
        travel: [
          'Reisen',
          'Reiserouten',
          'Etappe',
          '48 Stunden in Lissabon',
          'Wohin geht die nächste Reise?',
          'Karte öffnen',
        ],
        dev: [
          'Entwicklung',
          'Projekte',
          'Meilenstein',
          'Vom Prototyp zur ersten Veröffentlichung',
          'Welche Funktion soll als Nächstes kommen?',
          'Quellcode',
        ],
      }
    : {
        gaming: [
          'Gaming',
          'Match days',
          'Mission',
          'Final against the league leaders',
          'Who should we sign?',
          'Highlight',
        ],
        beauty: [
          'Beauty',
          'Looks',
          'Step',
          'An evening look with just three products',
          'Which look should we try next?',
          'Product details',
        ],
        fitness: [
          'Fitness',
          'Workouts',
          'Exercise',
          'Morning mobility',
          'What should we train on Friday?',
          'Technique video',
        ],
        cooking: [
          'Cooking',
          'Recipes',
          'Ingredient',
          'Lemon risotto with sage',
          'Which variation should we make?',
          'Method',
        ],
        music: [
          'Music',
          'Studio sessions',
          'Sample',
          'Two choruses for our new single',
          'Which version makes the album?',
          'Listen',
        ],
        podcast: [
          'Podcast',
          'Episodes',
          'Chapter',
          'How is an audio drama made?',
          'Who should our next guest be?',
          'Source',
        ],
        photo: [
          'Photography',
          'Photo stories',
          'Shot',
          'Portraits at dusk',
          'Which shot should go to print?',
          'Camera settings',
        ],
        art: [
          'Art',
          'Collections',
          'Stage',
          'From first sketch to linocut',
          'Which sketch should I finish?',
          'View detail',
        ],
        travel: [
          'Travel',
          'Itineraries',
          'Stop',
          '48 hours in Lisbon',
          'Where should we go next?',
          'Open map',
        ],
        dev: [
          'Development',
          'Projects',
          'Milestone',
          'From prototype to first release',
          'What should we build next?',
          'Source code',
        ],
      };
  return Object.fromEntries(
    Object.entries(rows).map(([key, [name, series, unit, example, question, link]]) => [
      key,
      { name, series, unit, example, question, link },
    ]),
  ) as Record<Field, Format>;
}
export function goalsText(de: boolean): Record<Goal, string> {
  return de
    ? {
        community: 'Mitglieder gewinnen',
        shop: 'Produkte verkaufen',
        stream: 'Im Stream verkaufen',
        courses: 'Kurse anbieten',
        patreon: 'Von Patreon wechseln',
        site: 'Eigene Website aufbauen',
      }
    : {
        community: 'Grow my community',
        shop: 'Sell products',
        stream: 'Sell on stream',
        courses: 'Teach courses',
        patreon: 'Move from Patreon',
        site: 'Build my website',
      };
}
export const nextStep: Record<Goal, string> = {
  community: '/studio/angebote',
  shop: '/studio/angebote',
  stream: '/studio/kanaele',
  courses: '/studio/kurse',
  patreon: '/studio/umzug',
  site: '/studio/design',
};
export const heading = (de: boolean) => (de ? 'Serien & Live Shopping' : 'Series & live shopping');
