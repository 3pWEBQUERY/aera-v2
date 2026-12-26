import type { UploadKind } from '@aera/core/uploads';
import type { Conversion } from '@aera/core/video';
import { api, ApiError } from './api';

export interface UploadedMedia {
  id: string;
  duration_ms: number | null;
  status: 'awaiting_upload' | 'processing' | 'ready' | 'blocked' | 'failed';
  /** Nur bei einem Video in Arbeit. */
  conversion?: Conversion;
}
export interface UploadOptions {
  kind: UploadKind;
  /** Gespräch, in das ein Fan die Datei schickt. */
  conversationId?: string;
  waitForVideo?: boolean;
  /** Forum, in dem die Datei erscheinen soll. */
  forumId?: string;
  /** Beitrag, unter dem die Datei in einem Kommentar erscheinen soll. */
  postId?: string;
  purpose:
    | 'public_image'
    | 'content'
    | 'product'
    | 'message'
    | 'alert_sound'
    | 'community'
    | 'avatar'
    | 'avatar_pack';
  signal?: AbortSignal;
  /** Anteil, der schon angekommen ist, von 0 bis 1. */
  onProgress?: (part: number) => void;
}
/** Ein Abbruch beendet auch das Warten. */
const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => resolve(), { once: true });
  });

let holding = 0;
const waiting = new Set<() => void>();
const warn = (event: BeforeUnloadEvent) => event.preventDefault();
/**
 * Solange `task` läuft, bleibt die Seite stehen: Neu geladen, ginge der Upload verloren. Wer sie schliessen will, wird
 * gefragt.
 */
export async function holdPage<T>(task: () => Promise<T>) {
  if (!holding++) addEventListener('beforeunload', warn);
  try {
    return await task();
  } finally {
    if (!--holding) {
      removeEventListener('beforeunload', warn);
      for (const refresh of waiting) refresh();
      waiting.clear();
    }
  }
}
/**
 * Holt die Seite neu, aber nie während eines Uploads. Nach dem Ausrollen einer neuen Fassung lädt der Browser sie dabei
 * nämlich ganz neu.
 */
export function refreshWhenFree(refresh: () => void) {
  if (holding) waiting.add(refresh);
  else refresh();
}

/** Wartezeiten, wenn Server oder Leitung kurz weg sind, zusammen rund zwei Minuten. */
const PAUSES_MS = [1, 2, 4, 8, 15, 30, 60].map((seconds) => seconds * 1000);
/** Ob es beim nächsten Mal klappen kann. Der Bucket meldet auch eine gestörte Leitung mit 400; 403 heisst, der Link gilt nicht mehr. */
const passing = ({ status, code }: ApiError) =>
  status === 0 || status >= 500 || (code === 'upload_failed' && status !== 403);
/** Versucht es nochmals, wenn keine brauchbare Antwort kam. Für Anfragen, die doppelt ankommen dürfen. */
export async function patiently<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let i = 0; ; i++) {
    signal?.throwIfAborted();
    try {
      return await task();
    } catch (err) {
      const pause = PAUSES_MS[i];
      if (!pause || !(err instanceof ApiError) || !passing(err)) throw err;
      await wait(pause, signal);
    }
  }
}

/** Schickt die Datei direkt in den Bucket. fetch meldet keinen Fortschritt, darum XMLHttpRequest. */
const send = (
  url: string,
  headers: Record<string, string>,
  file: File,
  { signal, onProgress }: UploadOptions,
) =>
  new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = ({ loaded, total }) => onProgress?.(total ? loaded / total : 0);
    request.onload = () =>
      request.status < 300 ? resolve() : reject(new ApiError(request.status, 'upload_failed'));
    request.onerror = () => reject(new ApiError(0, 'upload_failed'));
    request.onabort = () => reject(signal?.reason);
    signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.send(file);
  });

/** Dauer in Millisekunden, wenn der Browser sie kennt. */
function durationOf(file: File, kind: 'audio' | 'video') {
  const element = document.createElement(kind);
  const url = URL.createObjectURL(file);
  return new Promise<number | undefined>((resolve) => {
    element.onloadedmetadata = () =>
      resolve(
        Number.isFinite(element.duration) ? Math.round(element.duration * 1000) || undefined : undefined,
      );
    element.onerror = () => resolve(undefined);
    setTimeout(resolve, 5000);
    element.preload = 'metadata';
    element.src = url;
  }).finally(() => {
    // Erst die Quelle lösen: Sonst lädt der Browser weiter und findet die Datei nicht mehr.
    element.removeAttribute('src');
    element.load();
    URL.revokeObjectURL(url);
  });
}

/** Grosse Dateien auf Viren zu prüfen, dauert. */
const CHECK_MS = 10 * 60_000;

/**
 * Lädt eine Datei hoch und wartet, bis der Worker sie geprüft und aufbereitet hat. Ein Video umzuwandeln dauert Minuten,
 * sein Eintrag kommt darum schon vorher zurück.
 */
export const uploadMedia = (file: File, options: UploadOptions) => holdPage(() => transfer(file, options));

async function transfer(file: File, options: UploadOptions): Promise<UploadedMedia> {
  const { kind, purpose, conversationId, forumId, postId, signal } = options;
  const duration_ms = kind === 'audio' || kind === 'video' ? await durationOf(file, kind) : undefined;
  const upload = await patiently(
    () =>
      api<{ media_id: string; upload_url: string; headers: Record<string, string> }>('POST', '/media', {
        kind,
        purpose,
        conversation_id: conversationId,
        forum_id: forumId,
        post_id: postId,
        file_name: file.name.slice(-200) || 'bild',
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        duration_ms,
      }),
    signal,
  );
  await patiently(() => send(upload.upload_url, upload.headers, file, options), signal);

  let media = await patiently(() => api<UploadedMedia>('POST', `/media/${upload.media_id}/complete`), signal);
  if (kind === 'video' && !options.waitForVideo) return media;
  const deadline = Date.now() + (kind === 'image' ? 60_000 : CHECK_MS);
  for (
    let pause = 300;
    media.status === 'processing' && Date.now() < deadline;
    pause = Math.min(pause * 1.5, 3000)
  ) {
    await wait(pause, signal);
    signal?.throwIfAborted();
    media = await patiently(() => api<UploadedMedia>('GET', `/media/${upload.media_id}`), signal);
  }
  if (media.status === 'processing') throw new ApiError(0, 'upload_failed');
  if (media.status !== 'ready') {
    if (media.status === 'blocked') throw new ApiError(422, 'file_blocked');
    throw new ApiError(422, kind === 'image' ? 'image_unreadable' : 'upload_failed');
  }
  signal?.throwIfAborted();
  return media;
}
