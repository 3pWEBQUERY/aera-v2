import { Icon, type IconName } from '../icons';

// Der vorhandene Wert bleibt ein kurzer String. Nur bekannte, markierte Werte stehen für SVGs.
const symbols = [
  'community',
  'chat',
  'bulb',
  'help',
  'bell',
  'pin',
  'star',
  'heart',
  'gift',
  'calendar',
  'streamer',
  'music',
  'camera',
  'film',
  'palette',
  'writing',
  'education',
  'target',
  'globe',
  'shield',
] as const satisfies readonly IconName[];

export const forumSymbols = symbols.map((name) => ({
  name,
  value: name === 'community' ? null : `ov:${name}`,
}));

/** Auch früher frei eingegebene Symbole wie Emojis bleiben sichtbar. */
export function ForumSymbol({ value, size = 22 }: { value: string | null; size?: number }) {
  const symbol = forumSymbols.find((item) => item.value === value);
  return symbol ? <Icon name={symbol.name} size={size} /> : value;
}
