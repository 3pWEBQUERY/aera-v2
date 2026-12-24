import {
  OWN_PACK_IMAGES_MAX,
  OWN_PACK_NAME_MAX,
  OWN_PACKS_MAX,
  PACK_IMAGE_MIN_SIZE,
} from '@aera/core/avatar-packs';
import type { DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { imageView, packImages } from '../lib/images';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const packBody = z.strictObject({
  name: z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(1).max(OWN_PACK_NAME_MAX)),
  media_ids: z
    .array(z.uuid())
    .min(1)
    .max(OWN_PACK_IMAGES_MAX)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Jedes Bild kommt einmal vor' }),
});
const params = z.object({ avatarPackId: z.uuid() });

/** Prüft die Bilder und ergibt die Zeilen dazu, in der Reihenfolge der Angabe. */
async function imageRows(tx: DbLike, creator_id: string, ids: string[]) {
  const found = await tx.media_assets.findMany({
    where: { id: { in: ids }, creator_id, purpose: 'avatar_pack', status: 'ready', deleted_at: null },
    select: { width: true, height: true },
  });
  if (found.length !== ids.length)
    throw invalidField('media_ids', 'not_found', 'Eines dieser Bilder gibt es nicht');
  if (found.some(({ width, height }) => Math.min(width ?? 0, height ?? 0) < PACK_IMAGE_MIN_SIZE))
    throw invalidField('media_ids', 'too_small', `Mindestens ${PACK_IMAGE_MIN_SIZE} Pixel je Seite`);
  return ids.map((media_id, position) => ({ media_id, position }));
}

/** Eigene Pakete mit Profilbildern für Mitglieder ohne eigenes Bild. Welches gilt, steht im Profil des Creators. */
export async function avatarPackRoutes(app: App) {
  const { db, env } = app.ctx;

  const view = (pack: Prisma.avatar_packsGetPayload<{ include: typeof packImages }>) => ({
    id: pack.id,
    name: pack.name,
    images: pack.avatar_pack_images.map((row) => imageView(env, row.media_assets)),
  });
  const own = async (tx: DbLike, id: string, creator_id: string) => {
    if (!(await tx.avatar_packs.count({ where: { id, creator_id } }))) throw notFound();
  };

  app.get('/creators/me/avatar-packs', { config: { access: 'user' } }, async (request) => {
    const packs = await db.avatar_packs.findMany({
      where: { creator_id: requireCreator(request).creatorId },
      include: packImages,
      orderBy: { id: 'desc' },
    });
    return { items: packs.map(view) };
  });

  app.post(
    '/creators/me/avatar-packs',
    { config: { access: 'user' }, schema: { body: packBody } },
    async (request, reply) => {
      const { name, media_ids } = request.body;
      const pack = await editing(request, async (tx, { id: creator_id }) => {
        if ((await tx.avatar_packs.count({ where: { creator_id } })) >= OWN_PACKS_MAX)
          throw new Problem(409, 'too_many_avatar_packs', `Höchstens ${OWN_PACKS_MAX} eigene Pakete`);
        const rows = await imageRows(tx, creator_id, media_ids);
        return tx.avatar_packs.create({
          data: { creator_id, name, avatar_pack_images: { createMany: { data: rows } } },
          include: packImages,
        });
      });
      return reply.code(201).send(view(pack));
    },
  );

  /** Ersetzt Name und Bilder. Wer sein Bild behält, behält auch sein Gesicht. */
  app.put(
    '/creators/me/avatar-packs/:avatarPackId',
    { config: { access: 'user' }, schema: { params, body: packBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { avatarPackId: id } = request.params;
        await own(tx, id, creator_id);
        const rows = await imageRows(tx, creator_id, request.body.media_ids);
        await tx.avatar_pack_images.deleteMany({ where: { pack_id: id } });
        return view(
          await tx.avatar_packs.update({
            where: { id },
            data: { name: request.body.name, avatar_pack_images: { createMany: { data: rows } } },
            include: packImages,
          }),
        );
      }),
  );

  /** War das Paket gewählt, stehen danach wieder die Anfangsbuchstaben. Die Bilder räumt der Cron weg. */
  app.delete(
    '/creators/me/avatar-packs/:avatarPackId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        await own(tx, request.params.avatarPackId, creator_id);
        await tx.avatar_packs.delete({ where: { id: request.params.avatarPackId } });
      });
      return reply.code(204).send();
    },
  );
}
