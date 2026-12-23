import type { media_assets } from '@aera/db';
import type { Context } from '../context';

/** Schema `Media` aus openapi.yaml. */
export const mediaView = (media: media_assets) => ({
  id: media.id,
  kind: media.kind,
  status: media.status,
  file_name: media.file_name,
  mime_type: media.mime_type,
  size_bytes: Number(media.size_bytes),
  width: media.width,
  height: media.height,
  duration_ms: media.duration_ms === null ? null : Number(media.duration_ms),
  alt_text: media.alt_text,
  chapters: media.chapters,
  captions: [],
  preview_seconds: media.preview_seconds,
  created_at: media.created_at,
});

/** Übergibt einen Upload dem Worker. Er prüft ihn, bereitet Bilder und Videos auf und gibt ihn frei. */
export const prepareUpload = (ctx: Context, { id, kind }: { id: string; kind: string }) =>
  (kind === 'image' ? ctx.processMedia : kind === 'video' ? ctx.processVideo : ctx.processFile)({ id });
