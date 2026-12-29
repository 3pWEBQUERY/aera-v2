import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { FanHub } from '@aera/core/fan-hub';
import { formatLocale, PAGE_LOCALES } from '@aera/core/translation';
import { PersonalHub } from '../app/uebersicht/fan-hub';
import { PersonalPass } from '../components/ecosystem/pass';
import { loadMessages, type Locale } from '../messages';
import { fanHubMessages } from '../messages/fan-hub';
import { passCopy } from '../messages/fan-pass';

vi.mock('@/lib/config', () => ({
  webOrigin: () => 'https://ovateo.example',
  linkOrigin: () => 'https://short.example',
  helpOrigin: () => 'https://help.ovateo.example',
}));
vi.mock('@/components/icons', () => import('../components/icons'));
vi.mock('@/components/shop/shipment-labels', () => import('../components/shop/shipment-labels'));
vi.mock('@/messages/fan-hub', () => import('../messages/fan-hub'));
vi.mock('@/lib/api', () => ({ api: vi.fn() }));
vi.mock('../components/i18n', async () => {
  const { es } = await import('../messages/es');
  return { useLocale: () => 'es', useMessages: () => es };
});

const starts_at = '2028-03-01T01:00:00Z';
const timeZone = 'America/Los_Angeles';
const entry = { creator: 'Mira', handle: 'mira', title: 'Backstage' };
const data: FanHub = {
  live: [
    { id: 'live', creator: 'Mira', title: 'Küche', url: 'https://www.twitch.tv/mira', started_at: starts_at },
  ],
  announcements: [{ ...entry, id: 'event', slug: 'tour', date: '2028-03-01' }],
  courses: [{ ...entry, id: 'course', lessons: 8, done: 2 }],
  appointments: [{ ...entry, id: 'appointment', kind: 'group', starts_at }],
  exclusive: [{ ...entry, id: 'post', slug: 'fotos', published_at: starts_at }],
  orders: [{ ...entry, id: 'order', created_at: starts_at, status: 'ready', pickup: true, before: 'cursor' }],
  memberships: [{ ...entry, id: 'tier', benefits: ['Studiozugang'], ends_at: null }],
  pass: { saved: 2, rewards: 3 },
};

const render = async (locale: Locale, hub: FanHub | null) =>
  renderToStaticMarkup(
    createElement(PersonalHub, { data: hub, messages: await loadMessages(locale), locale, timeZone }),
  );

it('verlinkt direkt zu Terminen, Kurs, Bestellung, Mitgliedsvorteilen, Creator-Seite und Stream', async () => {
  const html = await render('de', data);
  for (const url of [
    '/calls/gruppe/appointment',
    '/bibliothek/kurs/course',
    '/bestellungen?vor=cursor#order',
    '/bibliothek?creator=mira',
    'https://mira.ovateo.example/beitrag/fotos',
    'https://short.example/mira/tour',
    'https://www.twitch.tv/mira',
  ])
    expect(html).toContain('href="' + url + '"');
  for (const text of ['2 von 8 Lektionen', 'Studiozugang', 'Abholbereit', 'Gespeichert 2', 'Treueprämien 3'])
    expect(html).toContain(text);
  const date = new Intl.DateTimeFormat(formatLocale('de'), { dateStyle: 'medium', timeZone });
  expect(html).toContain(date.format(new Date(starts_at)));
  expect(html).toContain(date.format(new Date('2028-03-01T12:00:00Z')));
});

it('hält Fan-Pass und Zugriffshilfe in allen Sprachen auch bei Ausfall der Vorschau erreichbar', async () => {
  const titles = new Set<string>();
  const planners = new Set<string>();
  for (const locale of PAGE_LOCALES) {
    const html = await render(locale, null);
    const t = fanHubMessages[locale];
    titles.add(t.title);
    planners.add(passCopy(locale).plan);
    for (const label of [t.title, t.help, t.missing]) expect(html).toContain(label);
    for (const address of [
      '/fan-pass',
      '/kaeufe',
      '/mitgliedschaften',
      'https://help.ovateo.example/artikel/gesperrt',
      'https://help.ovateo.example/artikel/kauf-finden',
      'https://help.ovateo.example/#kontakt',
    ])
      expect(html).toContain('href="' + address + '"');
  }
  expect(titles.size).toBe(PAGE_LOCALES.length);
  expect(planners.size).toBe(PAGE_LOCALES.length);
});

it('öffnet den lokalisierten Fan-Pass direkt mit den Tickets, wenn noch kein Plan existiert', () => {
  const html = renderToStaticMarkup(
    createElement(PersonalPass, {
      initial: {
        saved: [],
        rewards: [],
        streaks: [],
        memberships: [],
        history: [],
        library: [],
        tickets: [{ ...entry, id: 'one', date: starts_at, url: '/calls/one' }],
      },
      name: 'Lea',
      timeZone,
      copy: passCopy('es'),
    }),
  );
  expect(html).toContain('Reservas y entradas');
  expect(html).toContain('href="/calls/one"');
  expect(html).not.toContain('Bookings');
});
