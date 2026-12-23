import type { Appearance } from '@stripe/stripe-js';

/** Die Felder liegen in Rahmen von Stripe und kennen unsere Farben nicht; sie bekommen die gerade gültigen. */
export function appearance(near: HTMLElement): Appearance {
  const dialog = near.closest('dialog') ?? near;
  const probe = document.createElement('input');
  near.append(probe);
  const [box, field] = [getComputedStyle(dialog), getComputedStyle(probe)];
  const colors = {
    colorText: box.color,
    colorBackground: field.backgroundColor,
    colorPrimary: getComputedStyle(near).accentColor,
    borderRadius: field.borderTopLeftRadius,
  };
  probe.remove();
  const [r = 255, g = 255, b = 255] = box.backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
  const dark = (r + g + b) / 3 < 128;
  return {
    theme: dark ? 'night' : 'stripe',
    variables: { ...colors, fontFamily: 'system-ui, sans-serif', fontSizeBase: '16px' },
  };
}
