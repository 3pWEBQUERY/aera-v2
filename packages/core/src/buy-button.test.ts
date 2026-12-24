import { expect, it } from 'vitest';
import { buttonAddress, buttonHtml, readTarget, writeTarget } from './buy-button';

const id = '0197b8d2-1c2f-7c3a-9d53-2f6d6a1c0e11';

it('schreibt und liest, was ein Knopf verkauft', () => {
  for (const target of [{ kind: 'tip' }, { kind: 'tier', id }, { kind: 'product', id }] as const)
    expect(readTarget(writeTarget(target))).toEqual(target);
  for (const text of ['', 'tip.x', `post.${id}`, `tier.${id}x`, 'tier.', `product.${id}/../..`])
    expect(readTarget(text)).toBeNull();
});

it('nennt weder Preis noch Währung in der Adresse', () => {
  expect(buttonAddress('https://mira.aera.example/', { kind: 'product', id })).toBe(
    `https://mira.aera.example/kaufen/product.${id}?utm_source=kaufbutton`,
  );
});

it('lässt aus der Beschriftung kein HTML entstehen', () => {
  const html = buttonHtml({
    href: 'https://mira.aera.example/kaufen/tip?a=1&b="',
    label: '<img src=x onerror=alert(1)> & «Danke»',
    color: '#ffffff',
    shape: 'round',
  });
  expect(html).toContain('href="https://mira.aera.example/kaufen/tip?a=1&amp;b=&quot;"');
  expect(html).toContain('>&lt;img src=x onerror=alert(1)&gt; &amp; «Danke»</a>');
  // Auf Weiss steht dunkle Schrift.
  expect(html).not.toContain('color:#ffffff;font');
  expect(html.match(/</g)).toHaveLength(2);
});
