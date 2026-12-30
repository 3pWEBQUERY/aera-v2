import { PAGE_LOCALES } from '@aera/core/translation';
import type { Destination } from '@aera/core/website';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { SocialClub } from '../components/website/social-club';
import { clubAccess, clubCopy, clubLinks } from '../components/website/social-club-model';

vi.mock('../components/i18n', async () => {
  const { de } = await import('../messages/de');
  return { useLocale: () => 'de', useMessages: () => de };
});

const board: Destination = { key: 'board:a', group: 'Forum', path: '/forum/ideen', title: 'Ideen' };
const props = {
  handle: 'mira',
  home: 'https://atelier.example/',
  platform: 'https://ovateo.example/',
  board,
};

it('öffnet die Anmeldung auf Ovateo und kehrt zum Schreiben oder zur Diskussion zurück', () => {
  const links = clubLinks(props);
  expect(links.base).toBe('https://atelier.example/forum/ideen');
  expect(links.post('see')).toBe('https://atelier.example/beitrag/see');
  for (const suffix of ['', '/neu', '/sommer']) {
    const location = new URL(links.enter(suffix));
    expect(location.origin + location.pathname).toBe('https://ovateo.example/anmelden');
    expect(location.searchParams.get('weiter')).toBe('/c/mira/forum/ideen' + suffix);
  }
  const report = new URL(links.report('sommer'));
  expect(report.origin + report.pathname).toBe('https://ovateo.example/melden');
  expect(report.searchParams.get('adresse')).toBe('https://atelier.example/forum/ideen/sommer');
});

it('trennt das Eröffnen vom Antworten und sperrt Schreibaktionen bei jeder Einschränkung', () => {
  const forum = { id: 'a', kind: 'forum' as const, can_read: true, can_thread: true, can_comment: true };
  const fan = { user_id: 'lea', ban: null };
  const none = { read: false, write: false, comment: false };
  const read = { ...none, read: true };
  expect(clubAccess(board, forum, fan)).toEqual({ read: true, write: true, comment: true });
  expect(clubAccess(board, { ...forum, can_thread: false }, fan)).toEqual({ ...read, comment: true });
  expect(clubAccess(board, { ...forum, can_comment: false }, fan)).toEqual({ ...read, write: true });
  expect(clubAccess(board, { ...forum, can_read: false }, fan)).toEqual(none);
  expect(clubAccess({ ...board, locked: true }, forum, fan)).toEqual(none);
  expect(clubAccess(board, { ...forum, kind: 'chat' }, fan)).toEqual(none);
  expect(clubAccess(board, { ...forum, id: 'fremd' }, fan)).toEqual(none);
  expect(clubAccess(board, forum, { user_id: null, ban: null })).toEqual(read);
  for (const kind of ['mute', 'ban'] as const) {
    expect(clubAccess(board, forum, { ...fan, ban: { kind, reason: 'Grund', ends_at: null } })).toEqual(read);
  }
});

it('rendert in der Vorschau ausschliesslich Ziele des gewählten Forums ohne echte Links oder Formulare', () => {
  const thread = { ...board, key: 'thread:1', title: 'Nur hier', parents: [board.key] };
  const targets = [
    thread,
    { ...thread, key: 'thread:2', title: 'Fremdes Forum', parents: ['board:b'] },
    { ...thread, key: 'post:3', title: 'Fremder Inhalt' },
    { ...thread, key: 'thread:4', title: 'Nur Titel', locked: true },
  ];
  const render = (locked: boolean, items = targets) =>
    renderToStaticMarkup(
      createElement(SocialClub, {
        ...props,
        board: { ...board, locked },
        preview: true,
        targets: items,
        navigate: vi.fn(),
      }),
    );
  const preview = render(false);
  expect(preview).toContain('Nur hier');
  expect(preview).toMatch(/disabled=""[^>]*>Nur Titel/);
  expect(preview).not.toMatch(/Fremde|<form|href=|<textarea|<input|<img/);
  expect(render(true)).not.toMatch(/Nur hier|Nur Titel|Fremde|<button/);
  expect(render(false, [])).toContain('Noch keine Themen');
});

it('hat alle Texte der Pinnwand in jeder Seitensprache', () => {
  for (const locale of PAGE_LOCALES) {
    expect(Object.keys(clubCopy[locale])).toEqual(Object.keys(clubCopy.de));
    expect(Object.values(clubCopy[locale]).every((value) => value.trim().length > 0)).toBe(true);
  }
});
