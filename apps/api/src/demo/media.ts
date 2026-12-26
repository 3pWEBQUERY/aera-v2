import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Storage } from '@aera/core/storage';
import { toSlug } from '@aera/core/page';
import type { DbLike } from '@aera/db';
import { imageFiles, variantRows } from '../../../worker/src/image';
import type { Profile } from './profiles';

export async function photoSource(file_name: string, album: 'wishes/' | '' = '') {
  const example = file_name.endsWith('.jpg');
  const folder = example ? '../../../web/public/beispiele/' : './photos/';
  const original = await readFile(new URL(folder + album + file_name, import.meta.url));
  return { file_name, original, mime_type: example ? 'image/jpeg' : 'image/webp' };
}

export function demoUploads(
  tx: DbLike,
  storage: Storage,
  uploaded: string[],
  creator_id: string,
  uploaded_by: string,
) {
  const owner = { creator_id, uploaded_by, status: 'ready' };
  const put = async (key: string, data: Buffer, mime: string) => {
    await storage.put(key, data, mime);
    uploaded.push(key);
  };
  const photo = async (
    { file_name, original, mime_type }: Awaited<ReturnType<typeof photoSource>>,
    alt_text: string,
    purpose: 'public_image' | 'content',
  ) => {
    const id = randomUUID();
    const files = await imageFiles(id, original, purpose);
    const { width, height } = files.find((f) => f.kind === 'display')!;
    for (const file of files) await put(file.key, file.body, file.type);
    await tx.media_assets.create({
      data: {
        ...owner,
        id,
        purpose,
        kind: 'image',
        file_name,
        alt_text,
        width,
        height,
        mime_type,
        size_bytes: original.length,
      },
    });
    await tx.media_variants.createMany({ data: variantRows(id, files) });
    return id;
  };
  const file = async (
    purpose: 'product' | 'content',
    data: { file_name: string; original: Buffer; mime_type: string },
    duration_ms?: number,
  ) => {
    const { file_name, original, mime_type } = data;
    const id = randomUUID();
    const storage_key = `demo/${id}/${file_name}`;
    await put(storage_key, original, mime_type);
    await tx.media_assets.create({
      data: {
        ...owner,
        id,
        purpose,
        kind: duration_ms ? 'audio' : 'file',
        duration_ms,
        storage_key,
        file_name,
        mime_type,
        size_bytes: original.length,
      },
    });
    return id;
  };
  return { photo, file };
}

export async function demoMedia(
  tx: DbLike,
  storage: Storage,
  uploaded: string[],
  creator_id: string,
  uploaded_by: string,
  p: Profile,
) {
  const { photo, file } = demoUploads(tx, storage, uploaded, creator_id, uploaded_by);
  const sheet = (title: string, text: string) => ({
    file_name: toSlug(title) + '.md',
    mime_type: 'text/markdown',
    original: Buffer.from(`# ${title}\n\n${p.name} · Demo\n\n${text}\n`),
  });
  const workbook = p.lessons
    .map(
      ([title, text], i) =>
        `## ${i + 1}. ${title}\n\n${text}\n\n- [ ] Erster Versuch\n- Beobachtung: …\n- Das ändere ich beim zweiten Versuch: …`,
    )
    .join('\n\n');
  const exercise = `${p.exercise[1]}\n\n| Versuch | Was fällt auf? | Was behalte ich bei? |\n| --- | --- | --- |\n| 1 | | |\n| 2 | | |\n| 3 | | |`;
  const portrait = await photoSource(p.portrait);
  const scene = await photoSource(p.scene);
  const audio =
    p.audio &&
    (await file(
      'content',
      {
        file_name: p.audio[0],
        mime_type: 'audio/mpeg',
        original: await readFile(new URL('./audio/' + p.audio[0], import.meta.url)),
      },
      15000,
    ));
  return {
    avatar: await photo(portrait, p.name, 'public_image'),
    cover: await photo(scene, p.motif, 'public_image'),
    story: await photo(scene, p.motif, 'content'),
    portrait: await photo(portrait, p.name, 'content'),
    workbook: await file('product', sheet(p.course, workbook)),
    exercise: await file('content', sheet(p.exercise[0], exercise)),
    pack: [await file('product', portrait), await file('product', scene)],
    audio,
  };
}

export type DemoMedia = Awaited<ReturnType<typeof demoMedia>>;
