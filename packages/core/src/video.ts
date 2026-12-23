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
/** Alle Dateien eines Videos, zum Löschen. */
export const allVideoKeys = (mediaId: string) => {
  const keys = videoKeys(mediaId);
  return [keys.master, ...RENDITIONS.flatMap((name) => [keys.playlist(name), keys.file(name)])];
};
