import { expect, it } from 'vitest';
import { POST_DISPLAY, postDisplay, titlePlace, toPostDisplay } from './post-display';

it('hat gültige Startwerte und ergänzt sie, wo etwas fehlt', () => {
  expect(postDisplay.parse(POST_DISPLAY)).toEqual(POST_DISPLAY);
  expect(toPostDisplay({})).toEqual(POST_DISPLAY);
  expect(toPostDisplay(null)).toEqual(POST_DISPLAY);
  expect(toPostDisplay({ view: 'list', columns: 3, details: ['date'] })).toEqual({
    ...POST_DISPLAY,
    view: 'list',
    columns: 3,
    details: ['date'],
  });
});

it('verwirft nur, was nicht mehr gilt', () => {
  expect(toPostDisplay({ view: 'karussell', sort: 'oldest', per_page: 7, alt: true })).toEqual({
    ...POST_DISPLAY,
    sort: 'oldest',
  });
});

it('setzt den Titel dorthin, wo die Ansicht Platz hat', () => {
  expect(titlePlace({ ...POST_DISPLAY, title: 'over' })).toBe('over');
  expect(titlePlace({ ...POST_DISPLAY, view: 'gallery' })).toBe('over');
  expect(titlePlace({ ...POST_DISPLAY, view: 'gallery', title: 'hidden' })).toBe('hidden');
  expect(titlePlace({ ...POST_DISPLAY, view: 'list', title: 'hidden' })).toBe('below');
});
