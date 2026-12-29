import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { recommendationsFor, type Destination } from '@aera/core/website';
import { PostRecommendations } from '../components/website/post-recommendations';

vi.mock('@/lib/images', () => import('./images'));
vi.mock('../components/i18n', async () => {
  const { de } = await import('../messages/de');
  return { useLocale: () => 'de', useMessages: () => de };
});

function post(slug: string, fields: Partial<Destination> = {}): Destination {
  return { key: 'post:' + slug, group: 'Beiträge', path: '/beitrag/' + slug, title: slug, ...fields };
}

const current = post('heute', { parents: ['collection:b'], tags: ['Holz'], title: 'Vor dem Anpfiff' });
const other = post('gestern', { title: 'Der Anpfiff', comments: 2, likes: 4 });
const home = 'https://atelier.example/';

it('ordnet nach Sammlung, Schlagwort und Titel sowie separat nach Reaktionen und Kommentaren', () => {
  const newest = post('zuerst', { likes: 7, comments: 1 });
  const collection = post('sammlung', { parents: ['collection:b'] });
  const tagged = post('getaggt', { tags: ['holz'], comments: 4, likes: 4 });
  const targets = [current, { ...other, key: 'product:tisch' }, newest, other, tagged, collection];
  const result = recommendationsFor(targets, 'heute');
  expect(result.similar).toEqual([collection, tagged, other, newest]);
  expect(result.popular).toEqual([newest, tagged, other, collection]);
  expect(targets[2]).toBe(newest);
});

it('begrenzt die Reihen und lässt neuere Beiträge bei Gleichstand vorne', () => {
  const targets = Array.from({ length: 13 }, (_, i) => post(String(i)));
  const result = recommendationsFor(targets, '0');
  expect(result.popular).toEqual(targets.slice(1, 10));
  expect(result.similar).toEqual(result.popular);
  const html = renderToStaticMarkup(
    createElement(PostRecommendations, { current: 'heute', targets: [current], home }),
  );
  expect(html).toBe('');
});

it('zeigt auf der eigenen Domain zwei zugängliche Reihen, ohne geschützte Inhalte auszugeben', () => {
  const locked = post('intern', {
    locked: true,
    comments: 22,
    img: 'privat',
    blurredImg: 'glas',
    excerpt: 'Geheimnis',
  });
  const image = post('bilder', { img: 'foto', dateLabel: '12. November' });
  const html = renderToStaticMarkup(
    createElement(PostRecommendations, {
      current: 'heute',
      targets: [current, other, locked, image],
      home,
    }),
  );
  expect(html).toContain('href="https://atelier.example/beitraege?sort=popular"');
  expect(html).toContain('href="https://atelier.example/beitrag/gestern#kommentare"');
  expect(html).toContain('aria-label="Ähnliche Posts"');
  expect(html).toContain('aria-label="Beliebte Posts"');
  expect(html.match(/role="group"/g)).toHaveLength(2);
  expect(html).toContain('/v1/images/foto/display');
  expect(html).toContain('/v1/images/glas/blur');
  expect(html).not.toContain('/v1/images/glas/display');
  expect(html).toContain('12. November');
  expect(html).not.toMatch(/Geheimnis|privat|intern#kommentare|beitrag\/heute/);
});

it('behält die Rollenansicht beim Wechsel zu einem Beitrag oder ins sortierte Archiv bei', () => {
  const html = renderToStaticMarkup(
    createElement(PostRecommendations, {
      home,
      current: 'heute',
      recommendations: { similar: [other], popular: [other] },
      postHref: (slug) => '/seite/ansicht?als=gast&beitrag=' + slug,
      archiveHref: '/seite/ansicht?als=gast&seite=beitraege',
      discussion: false,
    }),
  );
  expect(html).toContain('href="/seite/ansicht?als=gast&amp;beitrag=gestern"');
  expect(html).toContain('href="/seite/ansicht?als=gast&amp;seite=beitraege&amp;sort=popular"');
  expect(html).not.toContain('#kommentare');
});
