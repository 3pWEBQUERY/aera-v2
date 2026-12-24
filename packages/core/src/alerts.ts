/** Regeln der Stream-Alerts (SW-1), gemeinsam für API, Studio und die Quelle in OBS. */
export const PAYMENT_ALERTS = ['tip', 'new_member', 'purchase'] as const;
/** Ereignisse verknüpfter Kanäle bei Twitch und Kick (SA-3). */
export const CHANNEL_ALERTS = ['channel_follow', 'channel_sub', 'channel_gift', 'channel_cheer'] as const;
export const ALERT_EVENTS = [...PAYMENT_ALERTS, ...CHANNEL_ALERTS] as const;
export type AlertEventKind = (typeof ALERT_EVENTS)[number];
/** Bei diesen zählt der Betrag oder die Menge, darum gibt es eine Untergrenze. */
export const hasAmount = (event: AlertEventKind) => event === 'tip' || event === 'purchase';
export const hasCount = (event: AlertEventKind) => event === 'channel_gift' || event === 'channel_cheer';
export const ALERT_COUNT_MAX = 1_000_000;

export const ALERT_POSITIONS = ['top', 'middle', 'bottom'] as const;
/** Aussehen einer Quelle. Gilt für alle Ereignisse. */
export interface AlertDesign {
  position: (typeof ALERT_POSITIONS)[number];
  /** Fläche hinter dem Text; ohne sie steht der Text mit Schatten direkt auf dem Bild. */
  background: string | null;
  color: string;
  /** Lautstärke in Prozent. 0 heisst stumm. */
  volume: number;
  /** Zeigt, was der Fan zu einem Trinkgeld geschrieben hat. */
  show_message: boolean;
}
export const ALERT_DESIGN: AlertDesign = {
  position: 'middle',
  background: '#14161b',
  color: '#ffffff',
  volume: 60,
  show_message: true,
};

export const ALERT_WIDGETS_MAX = 10;
export const ALERT_NAME_MAX = 60;
export const ALERT_TEXT_MAX = 200;
/** Länger braucht ein Ton zu einem Alert nicht; die Quelle lädt ihn mitten im Stream. */
export const ALERT_SOUND_MAX_BYTES = 10 * 1024 * 1024;
export const ALERT_SECONDS = { min: 2, max: 30, start: 6 };
/** So lange nach einem Abbruch holt die Quelle verpasste Alerts nach. */
export const ALERT_REPLAY_MINUTES = 10;

type Locale = 'de' | 'en';
export const localeOf = (value: string): Locale => (value === 'en' ? 'en' : 'de');
/** Startwerte der Texte. `{name}`, `{betrag}`, `{plattform}` und `{anzahl}` füllt der Alert aus, auch englisch geschrieben. */
export const ALERT_TEXTS: Record<Locale, Record<AlertEventKind, string>> = {
  de: {
    tip: '{name} gibt {betrag} Trinkgeld',
    new_member: '{name} ist neu dabei',
    purchase: '{name} hat etwas gekauft',
    channel_follow: '{name} folgt jetzt auf {plattform}',
    channel_sub: '{name} hat auf {plattform} abonniert',
    channel_gift: '{name} verschenkt {anzahl} auf {plattform}',
    channel_cheer: '{name} schickt {anzahl}',
  },
  en: {
    tip: '{name} tipped {amount}',
    new_member: '{name} just joined',
    purchase: '{name} bought something',
    channel_follow: '{name} is now following on {platform}',
    channel_sub: '{name} subscribed on {platform}',
    channel_gift: '{name} gifted {count} on {platform}',
    channel_cheer: '{name} sent {count}',
  },
};
const NOBODY: Record<Locale, string> = { de: 'Jemand', en: 'Someone' };

const UNITS: Record<Locale, { month: [string, string]; gift: [string, string] }> = {
  de: { month: ['Monat', 'Monate'], gift: ['Abo', 'Abos'] },
  en: { month: ['month', 'months'], gift: ['sub', 'subs'] },
};
/** Menge mit Einheit: «3 Monate», «5 Abos», «100 Bits» bei Twitch und «100 Kicks» bei Kick. */
export function countText(event: string, quantity: number, platform: string, locale: Locale) {
  const number = new Intl.NumberFormat(locale === 'de' ? 'de-CH' : 'en-GB').format(quantity);
  const unit =
    event === 'channel_cheer'
      ? platform === 'kick'
        ? 'Kicks'
        : 'Bits'
      : UNITS[locale][event === 'channel_gift' ? 'gift' : 'month'][quantity === 1 ? 0 : 1];
  return `${number} ${unit}`;
}

/** Füllt die Vorlage. Ein Fan ohne Namen heisst «Jemand». */
export function alertText(
  template: string,
  locale: Locale,
  { name, amount, platform, count }: { name: string; amount?: string; platform?: string; count?: string },
) {
  const values: Record<string, string | undefined> = {
    name: name.trim() || NOBODY[locale],
    betrag: amount,
    amount,
    plattform: platform,
    platform,
    anzahl: count,
    count,
  };
  return template
    .replace(/\{(\w+)\}/g, (all, key: string) =>
      key.toLowerCase() in values ? (values[key.toLowerCase()] ?? '') : all,
    )
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Was die Quelle für einen Alert braucht. */
export interface AlertShow {
  id: string;
  /** Test oder Wiederholung: auch zeigen, wenn die Quelle diesen Alert schon kennt. */
  again: boolean;
  text: string;
  message: string | null;
  image_url: string | null;
  /** Null heisst Standardton. */
  sound_url: string | null;
  duration_ms: number;
  design: AlertDesign;
  /** Vorlesen der Nachricht (SW-3). Ohne `audio` (WAV, Base64) spricht der Browser den Text selbst. */
  speech: { text: string; locale: Locale; audio: string | null } | null;
}

/** Unterprotokoll des WebSockets. Die Quelle nennt daneben ihr Token, die API antwortet nur mit diesem Namen. */
export const ALERT_PROTOCOL = 'aera-alerts';
/** Der geheime Link gilt nicht mehr. Die Quelle versucht es dann nicht weiter. */
export const ALERT_REVOKED = 4401;

/** Kanäle in Redis: alles für eine Seite und alles für eine Quelle. */
export const alertChannel = (id: string) => `alerts:${id}`;
export type AlertSignal =
  | { type: 'event'; event_id: string; repeat?: boolean }
  | { type: 'test'; event: AlertEventKind }
  | { type: 'revoked' };

interface Publisher {
  publish(channel: string, message: string): Promise<unknown>;
}
/** Meldet einen Alert an alle Quellen einer Seite. Erst nach dem Speichern aufrufen. */
export const notifyAlert = (redis: Publisher, creatorId: string, event_id: string) =>
  redis.publish(alertChannel(creatorId), JSON.stringify({ type: 'event', event_id } satisfies AlertSignal));
