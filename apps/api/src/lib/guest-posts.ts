import { randomUUID } from 'node:crypto';
import { toSlug } from '@aera/core/page';
import type { creators, DbLike, Prisma } from '@aera/db';
import type { Env } from '../env';
import { enableFeature } from './page';
import { partnerView } from './partners';
import { requireComplete, textOf } from './post-content';
import { type PostRow } from './posts';
import { invalidField, Problem } from './problem';
import { siteUrl } from './site-url';
import { uniqueSlug } from './slug';
import { videoUsage } from './video';

export const guestPostInclude = {
  creators_guest_posts_creator_idTocreators: true,
  creators_guest_posts_guest_idTocreators: true,
  posts_guest_posts_creator_id_post_idToposts: true,
} satisfies Prisma.guest_postsInclude;
type Row = Prisma.guest_postsGetPayload<{ include: typeof guestPostInclude }>;

/** Schema `GuestPost`. `host` ist die Sicht der Seite, die einlädt, `guest` jene des Gasts. */
export async function guestPostView(db: DbLike, env: Env, row: Row, side: 'host' | 'guest') {
  const host = row.creators_guest_posts_creator_idTocreators;
  const post = row.posts_guest_posts_creator_id_post_idToposts;
  const live = post?.status === 'published' && !post.deleted_at;
  return {
    id: row.id,
    status:
      row.status !== 'submitted'
        ? row.status
        : post!.deleted_at
          ? 'removed'
          : post!.published_at
            ? 'published'
            : 'submitted',
    share_bps: row.share_bps,
    topic: row.topic,
    note: row.note,
    partner: await partnerView(db, env, side === 'host' ? row.creators_guest_posts_guest_idTocreators : host),
    post: post && {
      // Mit der Kopie auf der anderen Seite kann der Gast nichts anfangen, mit seinem eigenen Beitrag schon.
      id: side === 'host' ? post.id : row.source_post_id!,
      title: post.title,
      url:
        live && host.status === 'published'
          ? `${await siteUrl(db, env.WEB_ORIGIN, host)}/beitrag/${post.slug}`
          : null,
    },
    invited_at: row.invited_at,
    submitted_at: row.submitted_at,
  };
}

/** Von wem ein Beitrag stammt, je Beitrag. Hat der Gast sein Konto gelöscht, steht nichts mehr da. */
export async function guestsOf(db: DbLike, env: Env, postIds: string[]) {
  const rows = postIds.length
    ? await db.guest_posts.findMany({
        where: {
          post_id: { in: postIds },
          creators_guest_posts_guest_idTocreators: { status: { not: 'deleted' } },
        },
        include: { creators_guest_posts_guest_idTocreators: true },
      })
    : [];
  return new Map(
    await Promise.all(
      rows.map(
        async (row) =>
          [row.post_id!, await partnerView(db, env, row.creators_guest_posts_guest_idTocreators)] as const,
      ),
    ),
  );
}

/** Einreichen lässt sich nur, was so auch erscheinen könnte. Preis und Zugang wählt die andere Seite. */
function requireReady(source: PostRow) {
  const files = source.post_media.map((m) => m.media_assets);
  if (files.some((file) => file.status === 'processing'))
    throw invalidField('post_id', 'processing', 'Eine Datei ist noch nicht bereit');
  try {
    requireComplete({
      ...source,
      post_access_rules: [{ ...source.post_access_rules[0]!, kind: 'public', available_from: null }],
    });
  } catch (err) {
    if (!(err instanceof Problem)) throw err;
    throw invalidField('post_id', 'incomplete', 'Dieser Beitrag ist noch nicht fertig');
  }
  if (files.some((file) => file.status !== 'ready' || file.deleted_at))
    throw invalidField('post_id', 'incomplete', 'Eine Datei fehlt');
}

/**
 * Legt einen Beitrag als Entwurf auf einer anderen Seite an. Er gehört danach ganz ihr, samt eigener Kopie jeder Datei:
 * So gelten Zugang, Speicher und Löschen wie bei jedem anderen. Ergibt die Dateien, die der Worker noch kopiert.
 */
export async function copyPost(tx: DbLike, source: PostRow, host: creators) {
  requireReady(source);
  const slug = await uniqueSlug(toSlug(source.title) || 'beitrag', (startsWith) =>
    tx.posts.findMany({ where: { creator_id: host.id, slug: { startsWith } }, select: { slug: true } }),
  );
  const ids = [
    ...new Set(
      source.post_media.flatMap((m) => [m.media_id, ...(m.cover_media_id ? [m.cover_media_id] : [])]),
    ),
  ];
  const files = await tx.media_assets.findMany({
    where: { id: { in: ids } },
    include: { media_variants: true, media_captions: true, content_scans: true },
    orderBy: { id: 'asc' },
  });
  const minutes = files.reduce(
    (sum, file) => sum + (file.kind === 'video' ? Number(file.duration_ms ?? 0) / 60_000 : 0),
    0,
  );
  if (minutes) {
    const usage = await videoUsage(tx, host.id);
    if (usage.stored_minutes + minutes > usage.storage_limit_minutes)
      throw new Problem(409, 'host_storage_full', 'Der Videospeicher der anderen Seite ist voll');
  }

  const copies = new Map(files.map((file) => [file.id, randomUUID() as string]));
  for (const file of files) {
    const id = copies.get(file.id)!;
    // Aufbereitetes liegt unter der Kennung der Datei, ein Original unter einem zufälligen Namen.
    const key = (old: string) =>
      old.includes(file.id) ? old.replaceAll(file.id, id) : `uploads/${host.id}/${randomUUID()}`;
    await tx.media_assets.create({
      data: {
        id,
        creator_id: host.id,
        uploaded_by: host.owner_user_id,
        copied_from: file.id,
        status: 'processing',
        kind: file.kind,
        purpose: file.purpose,
        storage_key: file.storage_key && key(file.storage_key),
        file_name: file.file_name,
        mime_type: file.mime_type,
        size_bytes: file.size_bytes,
        checksum_sha256: file.checksum_sha256,
        width: file.width,
        height: file.height,
        duration_ms: file.duration_ms,
        alt_text: file.alt_text,
        chapters: file.chapters ?? [],
        preview_seconds: file.preview_seconds,
        media_variants: {
          create: file.media_variants.map(({ kind, storage_key, mime_type, width, height }) => ({
            kind,
            storage_key: key(storage_key),
            mime_type,
            width,
            height,
          })),
        },
        media_captions: {
          create: file.media_captions.map(({ language, label, storage_key }) => ({
            language,
            label,
            storage_key: key(storage_key),
          })),
        },
        // Was schon geprüft ist, bleibt es; was noch wartet, wartet auch hier.
        content_scans: {
          create: file.content_scans.map(({ kind, result, labels, reviewed_by, reviewed_at }) => ({
            kind,
            result,
            labels: labels ?? [],
            reviewed_by,
            reviewed_at,
          })),
        },
      },
    });
  }

  const texts = source.post_blocks;
  const { id } = await tx.posts.create({
    data: {
      creator_id: host.id,
      type: source.type,
      title: source.title,
      slug,
      link_url: source.link_url,
      search_text: texts.map(textOf).filter(Boolean).join('\n'),
      post_access_rules: { create: { kind: 'public' } },
    },
  });
  await tx.post_blocks.createMany({
    data: texts.map(({ position, kind, content, char_count }) => ({
      creator_id: host.id,
      post_id: id,
      position,
      kind,
      content: content ?? {},
      is_locked: false,
      char_count,
    })),
  });
  await tx.post_media.createMany({
    data: source.post_media.map(({ position, media_id, cover_media_id, show_file_details, title }) => ({
      creator_id: host.id,
      post_id: id,
      position,
      media_id: copies.get(media_id)!,
      cover_media_id: cover_media_id && copies.get(cover_media_id)!,
      is_locked: false,
      show_file_details,
      title,
    })),
  });
  if (source.polls)
    await tx.polls.create({
      data: {
        post_id: id,
        creator_id: host.id,
        question: source.polls.question,
        multiple_choice: source.polls.multiple_choice,
        closes_at: source.polls.closes_at,
        poll_options: {
          create: source.polls.poll_options.map(({ label, position }) => ({ label, position })),
        },
      },
    });
  await enableFeature(tx, host.id, 'posts');
  return { id, files: [...copies.values()] };
}
