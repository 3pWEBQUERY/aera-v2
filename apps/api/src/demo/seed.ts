import { AVATAR_PACKS } from '@aera/core/avatar-packs';
import { DEMO_CREATORS } from '@aera/core/demo';
import { FIRST_BLOCKS } from '@aera/core/link-page';
import { FEATURES } from '@aera/core/onboarding';
import type { Storage } from '@aera/core/storage';
import { addDays, toLocal } from '@aera/core/time';
import type { Db, DbLike, Prisma } from '@aera/db';
import { giveAccess } from '@aera/db/access';
import type { Env } from '../env';
import { community, posts } from './community';
import { demoMedia } from './media';
import { offers } from './offers';
import { profiles, type Profile } from './profiles';
import { seedWishlist } from './wishlists';

const email = (p: Profile) => p.handle + '@example.test';

async function pages(tx: DbLike, creator_id: string, p: Profile, day: string) {
  const home = await tx.pages.create({
    data: { creator_id, kind: 'home', seo_title: p.name, seo_description: p.bio },
  });
  const sections: [string, Prisma.InputJsonObject][] = [
    ['header', {}],
    ['posts', {}],
    ['offers', {}],
    ['shop', {}],
    ['courses', {}],
    ['events', { items: [{ title: `Workshop · ${p.course}`, date: day }] }],
    [
      'about',
      {
        title: 'Über diese Seite',
        text: p.bio + ' Dies ist ein fiktives Demo-Profil. Bestellungen und Termine sind Beispiele.',
      },
    ],
    [
      'faq',
      {
        items: [
          {
            question: 'Was kann ich kostenlos lesen?',
            answer: `«${p.story[0]}» ist frei zugänglich. Wenn du folgst, öffnet sich auch «${p.tip[0]}».`,
          },
          {
            question: 'In welcher Stufe ist der Kurs enthalten?',
            answer: `«${p.tiers[2]}» enthält den Kurs «${p.course}» mit allen drei Lektionen.`,
          },
        ],
      },
    ],
  ];
  await tx.page_sections.createMany({
    data: sections.map(([kind, content], position) => ({
      creator_id,
      page_id: home.id,
      kind,
      content,
      position,
    })),
  });
  const links = await tx.pages.create({ data: { creator_id, kind: 'links' } });
  await tx.page_sections.createMany({
    data: FIRST_BLOCKS.map((kind, position) => ({ creator_id, page_id: links.id, kind, position })),
  });
}

async function createProfile(
  tx: DbLike,
  storage: Storage,
  env: Env,
  uploaded: string[],
  p: Profile,
  index: number,
  now: Date,
) {
  const published_at = new Date(now.getTime() - (21 + index) * 86400000);
  const live = env.NODE_ENV === 'production';
  const name = p.name + ' · Demo';
  const { id: owner_user_id } = await tx.users.create({
    data: {
      email: email(p),
      display_name: name,
      status: live ? 'suspended' : 'active',
      country: 'CH',
      email_verified_at: live ? null : published_at,
      birth_date: new Date('1991-04-17'),
      age_confirmed_at: published_at,
      created_at: published_at,
    },
  });
  const { id: creator_id } = await tx.creators.create({
    data: {
      id: DEMO_CREATORS[p.handle],
      owner_user_id,
      name,
      handle: p.handle,
      bio: p.bio,
      creator_types: p.types,
      podcast_enabled: !!p.audio,
      created_at: published_at,
      published_at,
      status: 'published',
      onboarding_step: 6,
      onboarding_completed_at: published_at,
      avatar_pack: AVATAR_PACKS[index % AVATAR_PACKS.length],
      creator_features: { create: FEATURES.map((feature) => ({ feature, enabled: true })) },
      themes: {
        create: {
          accent_color: p.color,
          layout: index % 3 === 1 ? 'split' : 'banner',
          post_display: { view: ['magazine', 'grid', 'list'][index % 3]!, columns: 3 },
        },
      },
    },
  });
  const media = await demoMedia(tx, storage, uploaded, creator_id, owner_user_id, p);
  await tx.creators.update({
    where: { id: creator_id },
    data: { avatar_media_id: media.avatar, cover_media_id: media.cover },
  });
  const day = addDays(toLocal(now, 'Europe/Zurich').day, 14 + index);
  await pages(tx, creator_id, { ...p, name }, day);
  const tiers = await offers(tx, env, creator_id, p, media, day);
  const { story, poll } = await posts(tx, creator_id, p, media, tiers, now);
  await tx.fan_referral_programs.create({ data: { creator_id, enabled: true, reward_kind: 'free_month' } });
  await community(tx, creator_id, owner_user_id, p, now);
  await seedWishlist(tx, storage, uploaded, creator_id, owner_user_id, p.handle);
  return { creator_id, owner_user_id, story, poll, tier: tiers[2]!, comment: p.comment };
}

type Created = Awaited<ReturnType<typeof createProfile>>;

async function connectProfiles(tx: DbLike, created: Created[], now: Date) {
  for (const [i, profile] of created.entries()) {
    const { creator_id, story: post_id, poll, comment, tier } = profile;
    const next = created[(i + 1) % created.length]!;
    const other = created[(i + 2) % created.length]!;
    const user_id = next.owner_user_id;
    await tx.creator_recommendations.create({
      data: { creator_id, partner_id: next.creator_id, status: 'active', answered_at: now },
    });
    await tx.follows.createMany({
      data: [user_id, other.owner_user_id].map((user_id) => ({ creator_id, user_id })),
    });
    // Zugang zum Testen der Mitgliederansicht ohne Abo, Zahlung oder Versand.
    await giveAccess(tx, { creator_id, user_id, resource_type: 'tier', resource_id: tier, ends_at: null });
    await tx.comments.create({ data: { creator_id, post_id, user_id, body: comment } });
    await tx.reactions.createMany({
      data: [
        { creator_id, post_id, user_id, emoji: '❤️' },
        { creator_id, post_id, user_id: other.owner_user_id, emoji: '👏' },
      ],
    });
    const options = await tx.poll_options.findMany({
      where: { post_id: poll },
      orderBy: { position: 'asc' },
    });
    await tx.poll_votes.createMany({
      data: [user_id, other.owner_user_id].map((user_id, j) => ({
        post_id: poll,
        option_id: options[(i + j) % options.length]!.id,
        user_id,
      })),
    });
  }
}

/** Ein gemeinsamer Import. Vorhandene Konten und spätere Änderungen an den Demos bleiben unangetastet. */
export async function seedDemo(db: Db, storage: Storage, env: Env) {
  const uploaded: string[] = [];
  try {
    return await db.$transaction(
      async (tx) => {
        const existing = await tx.creators.findMany({
          select: { id: true, handle: true, owner_user_id: true },
          where: {
            OR: profiles.map((p) => ({
              handle: p.handle,
              OR: [
                { id: DEMO_CREATORS[p.handle] },
                // Frühere lokale Importe hatten zufällige IDs und ein simuliertes Auszahlungskonto.
                ...(env.NODE_ENV === 'production'
                  ? []
                  : [{ payout_accounts: { stripe_account_id: 'demo_' + p.handle } }]),
              ],
              users_creators_owner_user_idTousers: { email: email(p) },
            })),
          },
        });
        if (existing.length === profiles.length) {
          // Nur die verifizierten Demo-Konten von vor Einführung der Wunschlisten ergänzen.
          for (const p of profiles) {
            const c = existing.find((row) => row.handle === p.handle)!;
            await seedWishlist(tx, storage, uploaded, c.id, c.owner_user_id, p.handle);
          }
          return 0;
        }
        const occupied = await tx.creators.count({
          where: { handle: { in: profiles.map((p) => p.handle) } },
        });
        if (occupied || (await tx.users.count({ where: { email: { in: profiles.map(email) } } }))) {
          throw new Error('Eine Demo-Adresse ist bereits belegt. Der Import hat nichts geändert.');
        }
        const now = new Date();
        const created = [];
        for (const [index, profile] of profiles.entries()) {
          created.push(await createProfile(tx, storage, env, uploaded, profile, index, now));
        }
        await connectProfiles(tx, created, now);
        return created.length;
      },
      { timeout: 120000 },
    );
  } catch (error) {
    // Im Bucket gibt es keine Transaktion. Nur die neu erzeugten Dateien entfernen.
    if (uploaded.length) await storage.remove(uploaded);
    throw error;
  }
}
