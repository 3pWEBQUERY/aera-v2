import { textBlocks, textLines } from '@aera/core/rich-text';
import type { Locale, Messages } from '@/messages';
import { duration, fileSize } from './files';
import type { PostBlock, PostView } from './types';

/** Text ohne Auszeichnungen, Zeile um Zeile. Verdecktes bleibt weg, bis jemand den Beitrag öffnet. */
export const plainText = (blocks: PostBlock[]) =>
  textBlocks(blocks)
    .flatMap(({ kind, content }) =>
      kind === 'code'
        ? content.text
        : textLines(content).map((runs) => runs.map((run) => (run.spoiler ? '…' : run.text)).join('')),
    )
    .filter((line) => line.trim())
    .join('\n');

const WORDS_PER_MINUTE = 200;

type Facts = Pick<PostView, 'type' | 'blocks' | 'poll'> & {
  media: {
    kind: string;
    duration_ms: number | null;
    file_name?: string | null;
    size_bytes?: number | null;
  }[];
  locked?: PostView['locked'];
};
/** Was einen im Beitrag erwartet: «12:48», «4 Bilder», «PDF, 2,4 MB», «3 Min.». Leer, wenn es nichts zu sagen gibt. */
export function postFact({ type, blocks, poll, media, locked }: Facts, t: Messages, locale: Locale) {
  const { fact } = t.postDisplay;
  // Neben «Umfrage» läse sich die Länge eines angehängten Audios wie eine Restzeit.
  if (type === 'video' || type === 'audio') {
    const longest = Math.max(locked?.duration_ms ?? 0, ...media.map((m) => m.duration_ms ?? 0));
    return longest > 0 ? duration(longest) : '';
  }
  if (type === 'image') {
    const images = media.filter((m) => m.kind === 'image').length + (locked?.hidden_media_count ?? 0);
    return images > 1 ? fact.images(images) : '';
  }
  if (type === 'file') {
    const files = [
      ...media.filter((m) => m.kind === 'file').map((m) => ({ name: m.file_name, size_bytes: m.size_bytes })),
      ...(locked?.files ?? []),
    ];
    if (files.length !== 1) return files.length ? fact.files(files.length) : '';
    const [{ name, size_bytes }] = files as [(typeof files)[0]];
    const ending = name?.match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toUpperCase();
    return [ending, size_bytes && fileSize(size_bytes, locale)].filter(Boolean).join(', ');
  }
  if (type === 'poll') {
    const votes = poll?.options.reduce((sum, option) => sum + (option.votes ?? 0), 0);
    return votes ? t.site.votes(votes) : '';
  }
  // Von einem gesperrten Text kennen Besucher nur den Anfang, daraus lässt sich keine Lesezeit rechnen.
  const minutes = locked ? 0 : Math.round(plainText(blocks).split(/\s+/).length / WORDS_PER_MINUTE);
  return minutes ? fact.minutes(minutes) : '';
}
