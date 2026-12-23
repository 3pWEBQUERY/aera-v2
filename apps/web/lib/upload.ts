import type { UploadKind } from '@aera/core/uploads';
import { api, ApiError } from './api';

export interface UploadedMedia {
  id: string;
  duration_ms: number | null;
  status: 'awaiting_upload' | 'processing' | 'ready' | 'blocked' | 'failed';
}
export interface UploadOptions {
  kind: UploadKind;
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
function durationOf(file: File) {
  const audio = new Audio();
  const url = URL.createObjectURL(file);
  return new Promise<number | undefined>((resolve) => {
    audio.onloadedmetadata = () =>
      resolve(Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) || undefined : undefined);
    audio.onerror = () => resolve(undefined);
    setTimeout(resolve, 5000);
    audio.preload = 'metadata';
    audio.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/** Lädt eine Datei hoch und wartet, bis der Worker sie geprüft und Bilder aufbereitet hat. Ergibt den Eintrag dazu. */
export async function uploadMedia(file: File, options: UploadOptions): Promise<UploadedMedia> {
  const { kind, purpose, signal } = options;
  const upload = await api<{ media_id: string; upload_url: string; headers: Record<string, string> }>(
    'POST',
    '/media',
    {
      kind,
      purpose,
      file_name: file.name.slice(-200) || 'bild',
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      duration_ms: kind === 'audio' ? await durationOf(file) : undefined,
    },
  );
  signal?.throwIfAborted();
  await send(upload.upload_url, upload.headers, file, options);

  let media = await api<UploadedMedia>('POST', `/media/${upload.media_id}/complete`);
  const deadline = Date.now() + (kind === 'image' ? 60_000 : 10 * 60_000);
  for (
    let pause = 300;
    media.status === 'processing' && Date.now() < deadline;
    pause = Math.min(pause * 1.5, 3000)
  ) {
    await wait(pause);
    media = await api<UploadedMedia>('GET', `/media/${media.id}`);
  }
  if (media.status === 'processing') throw new ApiError(0, 'upload_failed');
  if (media.status !== 'ready') {
    if (media.status === 'blocked') throw new ApiError(422, 'file_blocked');
    throw new ApiError(422, kind === 'image' ? 'image_unreadable' : 'upload_failed');
  }
  signal?.throwIfAborted();
  return media;
}
