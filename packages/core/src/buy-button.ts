import { textOn } from './theme';

/** Kauf-Buttons für andere Websites (S-9). Reines HTML ohne Skript, damit es überall läuft und nichts nachlädt. */

/** Pfad auf der Seite des Creators, der die Kasse öffnet. Der Preis steht nicht darin, er darf sich ändern. */
export const BUY_PATH = '/kaufen/';
export const BUTTON_LABEL_MAX = 60;
export const BUTTON_SHAPES = { round: '999px', soft: '10px', square: '0' } as const;
export type ButtonShape = keyof typeof BUTTON_SHAPES;
/** Damit die Auswertungen zeigen, was über die Knöpfe kommt. */
export const BUTTON_SOURCE = 'kaufbutton';

export type ButtonTarget = { kind: 'tip' } | { kind: 'tier' | 'product'; id: string };
const TARGET = /^(?:tip|(tier|product)[.]([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))$/;

export const writeTarget = (target: ButtonTarget) =>
  target.kind === 'tip' ? 'tip' : `${target.kind}.${target.id}`;
export function readTarget(text: string): ButtonTarget | null {
  const match = TARGET.exec(text);
  if (!match) return null;
  return match[1] ? { kind: match[1] as 'tier' | 'product', id: match[2]! } : { kind: 'tip' };
}

/** `home` ist die Adresse der Seite unter name.<Domain>. */
export const buttonAddress = (home: string, target: ButtonTarget) =>
  `${home.replace(/\/$/, '')}${BUY_PATH}${writeTarget(target)}?utm_source=${BUTTON_SOURCE}`;

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => ESCAPES[sign]!);

/** Aussehen steht im Element selbst, denn die Regeln der fremden Website kennen wir nicht. */
export const buttonStyle = (color: string, shape: ButtonShape) => ({
  display: 'inline-block',
  padding: '14px 24px',
  'border-radius': BUTTON_SHAPES[shape],
  background: color,
  color: textOn(color),
  font: '600 16px/1.25 system-ui, sans-serif',
  'text-decoration': 'none',
});

export function buttonHtml(button: { href: string; label: string; color: string; shape: ButtonShape }) {
  const style = Object.entries(buttonStyle(button.color, button.shape))
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
  return `<a href="${escape(button.href)}" target="_blank" rel="noopener" style="${escape(style)}">${escape(button.label)}</a>`;
}
