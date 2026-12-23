import { IMAGE_MAX_BYTES, IMAGE_TYPES } from './onboarding';

export type UploadKind = 'image' | 'video' | 'audio' | 'file';
const MB = 1024 * 1024;

/** Was Browser abspielen. Manche nennen dieselbe Art anders, darum mehrere Namen. */
export const AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/flac',
  'audio/x-flac',
];
/** Was der Worker umwandelt. Ob wirklich ein Video darin steckt, prüft er am Inhalt. */
export const VIDEO_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/x-m4v',
  'video/webm',
  'video/x-matroska',
  'video/matroska',
];
/** Dateien zum Herunterladen. Programme und Webseiten fehlen mit Absicht. */
export const FILE_ENDINGS =
  'pdf epub txt md rtf csv doc docx xls xlsx ppt pptx odt ods odp zip jpg jpeg png webp gif tif tiff psd ai eps indd sketch fig procreate mp3 m4a wav flac aif aiff ogg mid midi als logicx mp4 mov webm srt vtt stl obj fbx blend glb gltf step 3mf ttf otf woff2 cube lrtemplate xmp json'.split(
    ' ',
  );
export const UPLOAD_MAX_BYTES: Record<UploadKind, number> = {
  image: IMAGE_MAX_BYTES,
  /** Mehr nimmt der Server in einem Stück nicht an. */
  video: 500 * MB,
  audio: 200 * MB,
  file: 500 * MB,
};

/** Prüft Art und Grösse, im Browser vor dem Hochladen und in der API. */
export function uploadProblem(kind: UploadKind, file: { name: string; type: string; size: number }) {
  const known =
    kind === 'file'
      ? FILE_ENDINGS.includes(/\.([^.]+)$/.exec(file.name.toLowerCase())?.[1] ?? '')
      : { image: IMAGE_TYPES, video: VIDEO_TYPES, audio: AUDIO_TYPES }[kind].includes(file.type);
  if (!known) return 'unsupported';
  return file.size > UPLOAD_MAX_BYTES[kind] ? 'too_large' : null;
}

export const POLL_QUESTION_MAX = 200;
export const POLL_OPTION_MAX = 100;
export const POLL_OPTIONS_MAX = 10;

export const MEDIA_TITLE_MAX = 200;
const ENDING = /\.[^.\s/]{1,10}$/;
/** «demo-final.wav» heisst am Anfang «demo-final». */
export const titleFrom = (fileName: string) => fileName.replace(ENDING, '') || fileName;
/** Name beim Herunterladen: der Titel mit der Endung der Datei. */
export const downloadName = (title: string | null, fileName: string) => {
  const ending = ENDING.exec(fileName)?.[0] ?? '';
  if (!title || title === fileName) return fileName;
  return title.toLowerCase().endsWith(ending.toLowerCase()) ? title : title + ending;
};
