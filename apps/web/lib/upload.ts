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
  purpose: 'public_image' | 'content' | 'product' | 'message' | 'alert_sound';
  signal?: AbortSignal;
  /** Anteil, der schon angekommen ist, von 0 bis 1. */
  onProgress?: (part: number) => void;
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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
  }).finally(() => URL.revokeObjectURL(url));
}

/** So lange wartet eine Nachricht auf ihr Video. Vielleicht kommen andere zuerst dran. */
const CONVERT_MS = 60 * 60_000;
/** Grosse Dateien auf Viren zu prüfen, dauert. */
const CHECK_MS = 10 * 60_000;

/**
 * Lädt eine Datei hoch und wartet, bis der Worker sie geprüft und aufbereitet hat. Ein Video umzuwandeln dauert Minuten;
 * für einen Beitrag kommt sein Eintrag darum schon vorher zurück. Eine Nachricht geht erst mit fertigem Video raus.
 */
export async function uploadMedia(file: File, options: UploadOptions): Promise<UploadedMedia> {
  const { kind, purpose, conversationId, signal } = options;
  const upload = await api<{ media_id: string; upload_url: string; headers: Record<string, string> }>(
    'POST',
    '/media',
    {
      kind,
      purpose,
      conversation_id: conversationId,
      file_name: file.name.slice(-200) || 'bild',
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      duration_ms: kind === 'audio' || kind === 'video' ? await durationOf(file, kind) : undefined,
    },
  );
  signal?.throwIfAborted();
  await send(upload.upload_url, upload.headers, file, options);

  let media = await api<UploadedMedia>('POST', `/media/${upload.media_id}/complete`);
  if (kind === 'video' && purpose !== 'message') return media;
  const deadline = Date.now() + { image: 60_000, video: CONVERT_MS, audio: CHECK_MS, file: CHECK_MS }[kind];
  for (
    let pause = 300;
    media.status === 'processing' && Date.now() < deadline;
    pause = Math.min(pause * 1.5, 3000)
  ) {
    await wait(pause);
    signal?.throwIfAborted();
    media = await api<UploadedMedia>('GET', `/media/${media.id}`);
  }
  if (media.status === 'processing') throw new ApiError(0, 'upload_failed');
  if (media.status !== 'ready') {
    if (media.status === 'blocked') throw new ApiError(422, 'file_blocked');
    const unreadable = kind === 'image' || kind === 'video';
    throw new ApiError(422, unreadable ? `${kind}_unreadable` : 'upload_failed');
  }
  signal?.throwIfAborted();
  return media;
}
