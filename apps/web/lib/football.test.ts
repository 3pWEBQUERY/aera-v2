import { PAGE_LOCALES } from '@aera/core/translation';
import { sections } from '@aera/core/fm';
import { expect, it } from 'vitest';
import { loadMessages } from '../messages';
import { football } from '../messages/fm';

it.each(PAGE_LOCALES)('liefert alle Hefttexte und Rubriken in %s', async (locale) => {
  const messages = (await loadMessages(locale)).fm;
  expect(messages).toEqual(football(locale));
  const missing = Object.entries(messages).filter(([, value]) => !value?.trim());
  expect(missing).toEqual([]);
  for (const key of sections) expect(messages[key]).toBeTruthy();
});

it('erstellt Quizfragen nur aus den erlaubten Daten und mit einer nachprüfbaren Lösung', async () => {
  const { questions } = await import('../components/fm/quiz');
  const { season } = await import('../../../packages/core/test/fm-fixture');
  const { edition, accessRule } = await import('@aera/core/fm');
  const f = {
    data: season(),
    episode: 8,
    season: '2027/28',
    day: '2027-08-08',
    editorial: edition.parse({}),
  };
  f.data.matches.push({ ...f.data.matches[0]!, id: 'spiel2', homeGoals: 6 });
  const t = football('de');
  const prompts = questions(f, t);
  const expected = (term: string) => {
    const x = prompts.find((r) => r.question.includes(term))!;
    return x.choices[x.answer];
  };
  expect(expected(t.quizRecord)).toBe('7');
  expect(expected(t.quizMinute)).toBe('34');
  expect(expected('Nico Blum #p1 · 2027')).toBe('1');
  expect(questions(f, t, [accessRule.parse({ section: 'book', audience: 'member' })])).toEqual([]);
});

it('übergibt beim Domainwechsel nur die zum gewählten Kauf gehörende Reservierung', async () => {
  const { writeItem, readItem } = await import('./buy-link');
  const id = '6323f33e-9d3d-4854-b71b-929c78304775';
  const seat = '9fc7b3ed-1963-41f7-926b-634c08dd09ec';
  for (const item of [
    { kind: 'tier', id, price_id: id, currency: 'CHF', seat },
    { kind: 'product', id, currency: 'EUR', seat },
  ] as const)
    expect(readItem(writeItem(item))).toEqual(item);
  expect(readItem('tip.CHF.' + seat)).toBeNull();
});
