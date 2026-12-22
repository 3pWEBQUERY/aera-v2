import { api, ApiError } from './api';

interface Media {
  id: string;
  status: 'awaiting_upload' | 'processing' | 'ready' | 'blocked' | 'failed';
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Lädt ein Bild direkt in den Bucket und wartet, bis der Worker es aufbereitet hat. Gibt seine ID zurück. */
export async function uploadImage(
  file: File,
  purpose: 'public_image' | 'content' = 'public_image',
): Promise<string> {
  const upload = await api<{ media_id: string; upload_url: string; headers: Record<string, string> }>(
    'POST',
    '/media',
    {
      kind: 'image',
      purpose,
      file_name: file.name.slice(-200) || 'bild',
      mime_type: file.type,
      size_bytes: file.size,
    },
  );
  const response = await fetch(upload.upload_url, {
    method: 'PUT',
    headers: upload.headers,
    body: file,
  }).catch(() => null);
  if (!response?.ok) throw new ApiError(response?.status ?? 0, 'upload_failed');

  let media = await api<Media>('POST', `/media/${upload.media_id}/complete`);
  const deadline = Date.now() + 60_000;
  for (
    let pause = 300;
    media.status === 'processing' && Date.now() < deadline;
    pause = Math.min(pause * 1.5, 3000)
  ) {
    await wait(pause);
    media = await api<Media>('GET', `/media/${media.id}`);
  }
  if (media.status === 'processing') throw new ApiError(0, 'upload_failed');
  if (media.status !== 'ready') throw new ApiError(422, 'image_unreadable');
  return media.id;
}
