/** Länger darf ein einzelnes Video nicht sein. */
export const VIDEO_MAX_MS = 4 * 3600 * 1000;
/** Fassungen, zwischen denen der Player je nach Leitung wechselt. `low` fehlt bei kleinen Videos. */
export const RENDITIONS = ['high', 'low'] as const;
export type Rendition = (typeof RENDITIONS)[number];

/**
 * Wo die Teile eines umgewandelten Videos im Bucket liegen. Jede Fassung ist eine einzige MP4-Datei; ihre Wiedergabeliste
 * nennt die Abschnitte darin.
 */
export const videoKeys = (mediaId: string) => {
  const folder = `videos/${mediaId}`;
  return {
    master: `${folder}/master.m3u8`,
    playlist: (rendition: Rendition) => `${folder}/${rendition}.m3u8`,
    file: (rendition: Rendition) => `${folder}/${rendition}.mp4`,
  };
};
/** Fertige Teile eines langen Videos, solange es umgewandelt wird. */
export const partsFolder = (mediaId: string) => `videos/${mediaId}/teile/`;
/** Alle Dateien eines Videos, zum Löschen. */
export const allVideoKeys = (mediaId: string) => {
  const keys = videoKeys(mediaId);
  return [keys.master, ...RENDITIONS.flatMap((name) => [keys.playlist(name), keys.file(name)])];
};

/** Wie weit das Umwandeln ist. Der Worker schreibt es nach Redis, der Editor zeigt es. */
export interface Conversion {
  /** `paused`: Ein kurzes Video kommt zuerst dran. */
  state: 'waiting' | 'running' | 'paused';
  percent: number;
  /** Aus dem bisherigen Tempo berechnet, null am Anfang. */
  seconds_left: number | null;
}
export const conversionKey = (mediaId: string) => `video:${mediaId}:stand`;

export interface Chapter {
  starts_at_ms: number;
  title: string;
}
export const CHAPTERS_MAX = 100;
export const CHAPTER_TITLE_MAX = 100;
/** Längen zur Auswahl für den freien Ausschnitt eines gesperrten Videos (M-4). */
export const PREVIEW_SECONDS = [15, 30, 60, 120];

/**
 * Kapitel, wie man sie auch bei YouTube schreibt: je Zeile eine Stelle und ein Titel, «1:20 Die Skizze». Null, wenn eine
 * Zeile nicht passt oder die Stellen nicht aufsteigen.
 */
export function parseChapters(text: string, duration_ms: number | null): Chapter[] | null {
  const chapters: Chapter[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const [, hours, minutes, seconds, title] =
      /^\s*(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)[\s–-]+(\S.*?)\s*$/.exec(line) ?? [];
    if (!title || title.length > CHAPTER_TITLE_MAX) return null;
    const starts_at_ms = (Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000;
    if (starts_at_ms <= (chapters.at(-1)?.starts_at_ms ?? -1)) return null;
    if (duration_ms !== null && starts_at_ms >= duration_ms) return null;
    chapters.push({ starts_at_ms, title });
  }
  return chapters.length > CHAPTERS_MAX ? null : chapters;
}

/** Sprachen zur Auswahl. Namen dazu kennt der Browser (Intl.DisplayNames). */
export const CAPTION_LANGUAGES = [
  'de',
  'gsw',
  'en',
  'fr',
  'it',
  'rm',
  'es',
  'pt',
  'nl',
  'pl',
  'tr',
  'uk',
  'ru',
  'ar',
  'hi',
  'zh',
  'ja',
  'ko',
  'sq',
  'sr',
  'hr',
] as const;
export const CAPTION_MAX_BYTES = 1024 * 1024;
export const CAPTION_TYPE = 'text/vtt';
/** Untertitel als WebVTT. SubRip (.srt) schreibt die Zeiten nur mit Komma. Null, wenn keine Zeiten darin stehen. */
export function toVtt(text: string) {
  const plain = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!/\d\d:\d\d[.,]\d{3} --> /.test(plain)) return null;
  if (plain.startsWith('WEBVTT')) return plain;
  return `WEBVTT\n\n${plain.replace(/(\d\d:\d\d),(\d{3})/g, '$1.$2')}`;
}
