import { readCode } from '@aera/core/watermark';
import { z } from 'zod';
import { notFound } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Findet zu einem Wasserzeichen die Person, die die Datei geladen hat (I-10). */
export async function downloadRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/creators/me/download-marks/:markCode',
    { config: { access: 'user' }, schema: { params: z.object({ markCode: z.string().max(40) }) } },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const code = readCode(request.params.markCode);
      const mark =
        code &&
        (await db.download_marks.findFirst({
          where: { code, creator_id: creatorId },
          include: { users: true, media_assets: true },
        }));
      if (!mark) throw notFound();
      return {
        code: mark.code,
        file_name: mark.media_assets.file_name,
        user_id: mark.user_id,
        display_name: mark.users.display_name,
        created_at: mark.created_at,
      };
    },
  );
}
