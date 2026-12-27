import { it, expect } from 'vitest';
import { blank, type Episode } from './episodes';
import { panelCommand, panelUrl, panelView } from './episode-panel';

const id = '96030b52-1dc4-4902-a0a0-a6a9088ab53c';
const home = 'https://lina.ovateo.com';
const episode: Episode = {
  id,
  version: 2,
  published: true,
  ended: false,
  live: true,
  activeUntil: null,
  votes: [],
  moments: [],
  content: { ...blank('art'), title: 'Siebdruck', intro: 'Hallo', offers: ['abc'] },
};

it('zeigt in der Vorschau nur die öffentlichen Felder der gewählten Ansicht', () => {
  const render = (mode: Parameters<typeof panelView>[0]) =>
    panelView(mode, episode, { goal: 10, count: 3 }, 'lina', home);
  expect(render(null)).toBeNull();
  expect(render('goal')).toBeNull();
  expect(render('poll')).toBeNull();
  expect(render('episode')).toEqual({
    id,
    title: 'Siebdruck',
    handle: 'lina',
    mode: 'episode',
    url: home + '/serie/' + id,
  });
  const item = {
    ...episode,
    content: { ...episode.content, question: 'Welche Farbe?', choices: ['Rot', 'Blau'] },
  };
  expect(panelView('poll', item, null, 'lina', home)).toMatchObject({
    choices: [
      { label: 'Rot', votes: 0 },
      { label: 'Blau', votes: 0 },
    ],
    url: home + '/serie/' + id + '#abstimmung',
  });
});

it('trennt den Anzeigebefehl strikt von der Abstimmung und verlangt explizites Ausblenden', () => {
  const command = { id, version: 2, revision: 0, action: 'display' };
  expect(panelCommand.safeParse(command).success).toBe(false);
  expect(panelCommand.safeParse({ ...command, mode: null }).success).toBe(true);
  expect(panelCommand.safeParse({ ...command, mode: 'episode', closed: true }).success).toBe(false);
  expect(panelCommand.safeParse({ ...command, action: 'voting', closed: false }).success).toBe(true);
  expect(panelCommand.safeParse({ ...command, action: 'voting', closed: true, mode: null }).success).toBe(
    false,
  );
});

it('übernimmt aus der Studio-Adresse weder Query noch Fragment in die OBS-Quelle', () => {
  expect(panelUrl('https://ovateo.com/studio/serien?start=1#vorschau', 'lina', true, false)).toBe(
    'https://ovateo.com/stream-shop/lina?view=community&lang=de&theme=dark',
  );
  expect(panelUrl('https://ovateo.com', 'lina', false, true)).toBe(
    'https://ovateo.com/stream-shop/lina?view=community&lang=en&theme=light',
  );
});
