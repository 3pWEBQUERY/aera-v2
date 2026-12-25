import { toSlug } from '@aera/core/page';
import { fromLocal } from '@aera/core/time';
import type { DbLike, Prisma } from '@aera/db';
import type { Env } from '../env';
import type { DemoMedia } from './media';
import type { Profile } from './profiles';
import { shop } from './shop';

const currency = 'CHF';
const status = 'published';

export async function offers(
  tx: DbLike,
  env: Env,
  creator_id: string,
  p: Profile,
  media: DemoMedia,
  day: string,
) {
  const prices: Prisma.pricesCreateManyInput[] = [];
  const tiers = [];
  const benefits = [
    ['Alle Mitgliederbeiträge', 'Sieben Tage zum Ausprobieren'],
    ['Alle Mitgliederbeiträge', 'Übungsblätter zum Herunterladen'],
    ['Alle Beiträge und Übungsblätter', `Kurs «${p.course}»`, 'Monatliche Motivkarte'],
  ];
  for (const [i, name] of p.tiers.entries()) {
    const { id } = await tx.tiers.create({
      data: {
        creator_id,
        name,
        rank: i + 1,
        status,
        benefits: benefits[i]!,
        trial_days: i === 0 ? 7 : null,
        member_limit: i === 2 ? 20 : null,
        image_media_id: [media.cover, media.avatar, null][i],
      },
    });
    tiers.push(id);
    const monthly = [600, 1200, 2500][i]!;
    for (const billing_interval of ['month', 'year']) {
      prices.push({
        creator_id,
        currency,
        tier_id: id,
        billing_interval,
        amount_minor: monthly * (billing_interval === 'month' ? 1 : 10),
      });
    }
  }
  const single = { creator_id, currency, billing_interval: 'once' };
  for (const hours of [24, 168]) {
    const pass = await tx.passes.create({ data: { creator_id, hours, status } });
    prices.push({ ...single, pass_id: pass.id, amount_minor: hours === 24 ? 200 : 400 });
  }

  const base = { creator_id, status, cover_media_id: media.cover };
  const course = await tx.courses.create({
    data: {
      ...base,
      name: p.course,
      slug: toSlug(p.course),
      published_at: new Date(),
      description: p.lessons.map(([title]) => title).join(' · '),
    },
  });
  const course_id = course.id;
  prices.push({ ...single, course_id, amount_minor: 3500 });
  await tx.course_tiers.create({ data: { creator_id, course_id, tier_id: tiers[2]! } });
  const module = await tx.modules.create({ data: { creator_id, course_id, title: p.course, position: 0 } });
  await tx.lessons.createMany({
    data: p.lessons.map(([title, text], position) => ({
      creator_id,
      course_id,
      module_id: module.id,
      position,
      title,
      kind: 'text',
      blocks: [{ kind: 'paragraph', content: { text } }],
    })),
  });

  await tx.prices.createMany({ data: prices });
  await shop(tx, env, creator_id, p, media, course_id, tiers[2]!);

  await tx.funding_goals.create({
    data: { creator_id, currency, title: p.goal[0], text: p.goal[1], target_minor: 65000 },
  });
  await tx.stream_message_settings.create({
    data: { creator_id, approval: true, min_amounts: { CHF: 300 } },
  });
  await tx.inbox_settings.create({
    data: {
      creator_id,
      who_can_write: env.NODE_ENV === 'production' ? 'paid_only' : 'followers',
      paid_messages_enabled: true,
      reply_deadline_days: 3,
    },
  });
  await tx.inbox_prices.create({ data: { creator_id, currency, amount_minor: 500 } });
  const request = await tx.request_types.create({
    data: {
      creator_id,
      status,
      kind: 'feedback',
      title: p.feedback,
      delivery_days: 5,
      description:
        'Schick mir dein Projekt. Du bekommst drei konkrete Anregungen und einen Vorschlag für den nächsten Versuch.',
      fields: [
        { id: 'projekt', type: 'link', label: 'Link zu deinem Projekt', required: true },
        { id: 'frage', type: 'long', label: 'Worauf soll ich besonders achten?', required: true },
      ],
    },
  });
  await tx.request_type_prices.create({
    data: { creator_id, currency, request_type_id: request.id, amount_minor: 2200 },
  });
  const call = await tx.booking_types.create({
    data: {
      creator_id,
      status,
      title: `Einzelgespräch mit ${p.name}`,
      minutes: 30,
      description: `Wir schauen uns dein Projekt gemeinsam an. Bring eine konkrete Frage zu «${p.course}» mit.`,
    },
  });
  await tx.booking_type_prices.create({
    data: { creator_id, currency, booking_type_id: call.id, amount_minor: 4500 },
  });
  await tx.booking_settings.create({ data: { creator_id } });
  await tx.availability_rules.createMany({
    data: [2, 4, 6].map((weekday) => ({ creator_id, weekday, from_time: '14:00', to_time: '17:00' })),
  });
  const starts_at = fromLocal(day, '19:00', 'Europe/Zurich');
  const session = await tx.group_sessions.create({
    data: {
      creator_id,
      status,
      title: `Workshop · ${p.course}`,
      seats: 3,
      cancel_hours: 24,
      starts_at,
      ends_at: new Date(starts_at.getTime() + 3600000),
      description: `Wir probieren «${p.exercise[0]}» aus und vergleichen anschliessend unsere Ergebnisse.`,
    },
  });
  await tx.group_session_prices.create({
    data: { creator_id, currency, session_id: session.id, amount_minor: 1800 },
  });
  return tiers;
}
