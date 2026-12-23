import { expect, it } from 'vitest';
import { freeSlots } from './booking';
import { toLocal } from './time';

const ZONE = 'Europe/Zurich';
// Mittwoch, 23. Dezember 2026, 10:00 in Zürich
const NOW = new Date('2026-12-23T09:00:00Z');
const times = (rules: Parameters<typeof freeSlots>[0], busy: Parameters<typeof freeSlots>[2] = []) =>
  freeSlots(rules, ZONE, busy, NOW).map((slot) => {
    const { day, time } = toLocal(slot, ZONE);
    return `${day.slice(5)} ${time}`;
  });

it('füllt Zeitfenster mit Terminen und Pausen', () => {
  const items = [{ weekday: '4', from: '14:00', to: '16:00' }];
  expect(times({ items, ahead: 7, minutes: 45, gap: 15 })).toEqual(['12-24 14:00', '12-24 15:00']);
  expect(times({ items, ahead: 14, minutes: 120 })).toEqual(['12-24 14:00', '12-31 14:00']);
});

it('hält Vorlauf, Pause und belegte Zeiten frei', () => {
  const items = [
    { weekday: '3', from: '09:00', to: '12:00' },
    { weekday: '4', from: '09:00', to: '11:00' },
  ];
  const rules = { items, ahead: 1, minutes: 60, notice: 1 };
  expect(times(rules)).toEqual(['12-23 11:00', '12-24 09:00', '12-24 10:00']);
  const busy = [{ starts_at: new Date('2026-12-24T08:30:00Z'), ends_at: new Date('2026-12-24T09:00:00Z') }];
  expect(times(rules, busy)).toEqual(['12-23 11:00', '12-24 10:00']);
  expect(times({ ...rules, minutes: 45, gap: 15 }, busy)).toEqual(['12-23 11:00']);
  expect(times({ ...rules, away_from: '2026-12-24' })).toEqual(['12-23 11:00']);
  expect(times({ ...rules, away_until: '2026-12-23' })).toEqual(['12-24 09:00', '12-24 10:00']);
});

it('bleibt beim Wechsel auf Sommerzeit bei der Uhrzeit vor Ort', () => {
  const slots = freeSlots(
    { items: [{ weekday: '7', from: '02:00', to: '05:00' }], minutes: 60, ahead: 2, notice: 1 },
    ZONE,
    [],
    new Date('2027-03-27T09:00:00Z'),
  );
  expect(slots.map((slot) => toLocal(slot, ZONE).time)).toEqual(['03:00', '04:00']);
});
