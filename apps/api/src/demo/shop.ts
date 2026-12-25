import { randomUUID } from 'node:crypto';
import { emptyShop, goodsSchema, shopConfig } from '@aera/core/shop';
import type { DbLike, Prisma } from '@aera/db';
import type { Env } from '../env';
import { addLicenseKeys } from '../lib/license-keys';
import type { DemoMedia } from './media';
import type { Profile } from './profiles';

export async function shop(
  tx: DbLike,
  env: Env,
  creator_id: string,
  p: Profile,
  media: DemoMedia,
  course_id: string,
  topTier: string,
) {
  const base = { creator_id, status: 'published', cover_media_id: media.cover };
  const single = { creator_id, currency: 'CHF', billing_interval: 'once' };
  const prices: Prisma.pricesCreateManyInput[] = [];
  const workbook = await tx.products.create({
    data: {
      ...base,
      kind: 'file',
      name: `Arbeitsheft · ${p.course}`,
      slug: 'arbeitsheft',
      description:
        'Drei Übungen aus dem Kurs zum Mitnehmen. Die Markdown-Datei kannst du in jedem Texteditor ausfüllen.',
    },
  });
  const product_id = workbook.id;
  await tx.product_files.create({ data: { creator_id, product_id, media_id: media.workbook, position: 0 } });
  prices.push({ ...single, product_id, model: 'pay_what_you_want', amount_minor: 500, suggested_minor: 900 });

  const bundle = await tx.bundles.create({
    data: {
      ...base,
      cover_media_id: media.avatar,
      name: `Kurs und Heft · ${p.motif}`,
      slug: 'kurs-und-heft',
      description: `«${p.course}» mit allen drei Lektionen und dem ausfüllbaren Arbeitsheft.`,
    },
  });
  const bundle_id = bundle.id;
  await tx.bundle_items.create({
    data: { creator_id, bundle_id, product_id, product_creator_id: creator_id, position: 0 },
  });
  await tx.bundle_courses.create({ data: { creator_id, bundle_id, course_id, position: 0 } });
  prices.push({ ...single, bundle_id, amount_minor: 3800 });

  const settings = shopConfig.parse({
    ...emptyShop,
    member_free: true,
    rates: [
      {
        id: randomUUID(),
        name: 'Briefpost',
        countries: ['CH', 'DE', 'AT'],
        days: '3–5 Werktage',
        price: 350,
        free_from: 5000,
        per_kg: 0,
        pickup: false,
        express: false,
      },
    ],
  });
  await tx.shop_settings.create({ data: { creator_id, settings } });
  for (const personal of [false, true]) {
    const goods = goodsSchema.parse({
      mode: personal ? 'made' : 'stock',
      collection: 'Kleine Editionen',
      materials: 'Mattes Naturpapier, 300 g/m²',
      dimensions: personal ? '21 × 29,7 cm' : '10,5 × 14,8 cm',
      care: 'Trocken aufbewahren',
      grams: personal ? 95 : 20,
      days: personal ? 7 : 2,
      gallery: [media.cover, media.avatar],
      video: '',
      posts: [],
      release: null,
      box_tier: personal ? null : topTier,
      members_only: false,
      early_hours: 0,
      discount: 10,
      sale: null,
      variants: [
        {
          id: randomUUID(),
          name: personal ? 'A4' : 'A6',
          sku: personal ? 'PRINT' : 'KARTE',
          warehouse: '',
          capacity: 50,
          price: null,
          image: media.cover,
        },
      ],
      options: personal
        ? [
            {
              id: randomUUID(),
              label: 'Für wen ist der Druck?',
              kind: 'text',
              choices: [],
              required: true,
              extra: 0,
            },
          ]
        : [],
    });
    const product = await tx.products.create({
      data: {
        ...base,
        kind: personal ? 'custom' : 'physical',
        goods,
        name: `${personal ? 'Signierter Druck' : 'Motivkarte'} · ${p.motif}`,
        slug: personal ? 'widmung' : 'motivkarte',
        description: personal
          ? 'Einzeln gedruckt und von Hand mit deinem Wunschnamen signiert.'
          : 'Eine Postkarte aus der aktuellen Serie mit Platz für deine Nachricht auf der Rückseite.',
      },
    });
    prices.push({ ...single, product_id: product.id, amount_minor: personal ? 2900 : 450 });
  }
  const pack = await tx.products.create({
    data: {
      ...base,
      name: `Bildpaar · ${p.motif}`,
      kind: 'file_bundle',
      slug: 'bildpaar',
      cover_media_id: media.avatar,
      description: 'Porträt und Motiv im Originalformat, als zwei einzelne Bilddateien zum Herunterladen.',
    },
  });
  await tx.product_files.createMany({
    data: media.pack.map((media_id, position) => ({
      creator_id,
      product_id: pack.id,
      media_id,
      position,
    })),
  });
  const license = await tx.products.create({
    data: {
      ...base,
      name: `Motivlizenz · ${p.motif}`,
      kind: 'license_key',
      slug: 'motivlizenz',
      description:
        'Beispiel für die Auslieferung eines einzelnen Lizenzcodes. Der Demo-Code gewährt keine Nutzungsrechte.',
    },
  });
  await addLicenseKeys(
    tx,
    env,
    license,
    Array.from({ length: 5 }, () => 'DEMO-' + randomUUID()),
  );
  prices.push(
    { ...single, product_id: pack.id, amount_minor: 700 },
    { ...single, product_id: license.id, amount_minor: 1900 },
  );
  await tx.prices.createMany({ data: prices });
}
