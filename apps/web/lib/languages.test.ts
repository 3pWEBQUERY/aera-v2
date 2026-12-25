import { PAGE_LOCALES } from '@aera/core/translation';
import { expect, it } from 'vitest';
import { loadMessages } from '../messages';
import { helpContent } from '../app/hilfe/inhalt';

const shape = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)]));
  return typeof value;
};

it('liefert für jede Sprache die vollständigen Texte, Aktionen und Platzhalter', async () => {
  const reference = await loadMessages('en');
  const expected = shape(reference);
  const titles = new Set<string>();
  for (const locale of PAGE_LOCALES) {
    const t = await loadMessages(locale);
    expect(shape(t), locale).toEqual(expected);
    expect(t.sent.lead('test@example.org')).toContain('test@example.org');
    expect(t.checkout.pay('CHF 11.50')).toContain('CHF 11.50');
    expect(t.shop.priceRange('EUR 1', 'EUR 6')).toContain('EUR 6');
    expect(t.shop.priceRange('EUR 1', 'EUR 6')).toContain('EUR 1');
    expect(t.automations.templates.map((item) => item.trigger)).toEqual(
      reference.automations.templates.map((item) => item.trigger),
    );
    expect(t.automations.templates.every((item) => item.text.includes('{name}'))).toBe(true);
    expect(helpContent(t.help).search('Namecheap').length).toBeGreaterThan(0);
    expect(
      helpContent(t.help)
        .search('2FA')
        .map((a) => a.slug),
    ).toContain('zweiter-faktor');
    expect(t.paymentMethods.wallets).toEqual(reference.paymentMethods.wallets);
    expect(t.home.fans.facts[1]!.text).toContain('Google Pay');
    expect(t.home.glass.locked('CHF 19')).toContain('CHF 19');
    titles.add(t.home.hero.title1);
  }
  expect(titles.size).toBe(PAGE_LOCALES.length);
});
