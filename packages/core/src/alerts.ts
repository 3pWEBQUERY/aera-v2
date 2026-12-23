/** Regeln der Stream-Alerts (SW-1), gemeinsam für API, Studio und die Quelle in OBS. */
export const ALERT_EVENTS = ['tip', 'new_member', 'purchase'] as const;
export type AlertEventKind = (typeof ALERT_EVENTS)[number];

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
/** Startwerte der Texte. `{name}` und `{betrag}` (oder `{amount}`) füllt der Alert aus. */
export const ALERT_TEXTS: Record<Locale, Record<AlertEventKind, string>> = {
  de: {
    tip: '{name} gibt {betrag} Trinkgeld',
    new_member: '{name} ist neu dabei',
    purchase: '{name} hat etwas gekauft',
  },
  en: {
    tip: '{name} tipped {amount}',
    new_member: '{name} just joined',
    purchase: '{name} bought something',
  },
};
const NOBODY: Record<Locale, string> = { de: 'Jemand', en: 'Someone' };

/** Füllt die Vorlage. Ein Fan ohne Namen heisst «Jemand». */
export const alertText = (template: string, locale: Locale, name: string, amount: string | null) =>
  template
    .replace(/\{(name|betrag|amount)\}/gi, (_, key: string) =>
      key.toLowerCase() === 'name' ? name.trim() || NOBODY[locale] : (amount ?? ''),
    )
    .replace(/ {2,}/g, ' ')
    .trim();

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
