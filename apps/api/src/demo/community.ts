import { randomUUID } from 'node:crypto';
import { CHAT_DEFAULTS, FORUM_DEFAULTS } from '@aera/core/forum';
import { toSlug } from '@aera/core/page';
import type { DbLike } from '@aera/db';
import { joinForum } from '@aera/db/forum';
import type { DemoMedia } from './media';
import type { Profile } from './profiles';

const paragraph = (text: string) => ({ kind: 'paragraph', content: { text } });
interface Post {
  entry: [string, string];
  access: 'public' | 'follower' | 'tier' | 'purchase';
  image?: string;
  file?: string;
  poll?: boolean;
  days: number;
}

export async function posts(
  tx: DbLike,
  creator_id: string,
  p: Profile,
  media: DemoMedia,
  tiers: string[],
  now: Date,
) {
  const [question, ...options] = p.poll;
  const entries: Post[] = [
    { entry: p.story, access: 'public', image: media.story, days: 1 },
    { entry: p.notebook, access: 'tier', image: media.portrait, days: 3 },
    {
      entry: [question, 'Stimmt ab und schreibt mir in den Kommentaren, warum ihr euch so entschieden habt.'],
      access: 'public',
      poll: true,
      days: 5,
    },
    { entry: p.exercise, access: 'purchase', file: media.exercise, days: 8 },
    { entry: p.tip, access: 'follower', days: 11 },
    {
      entry: [
        p.goal[0],
        p.goal[1] + ' Was würdet ihr euch für das Projekt wünschen? Ich sammle eure Ideen im Forum.',
      ],
      access: 'public',
      days: 15,
    },
  ];
  const collection = await tx.collections.create({
    data: { creator_id, title: p.course, slug: toSlug(p.course), kind: 'series' },
  });
  const tag = await tx.tags.create({ data: { creator_id, name: p.motif } });
  const ids = [];
  for (const [position, entry] of entries.entries()) {
    const {
      entry: [title, text],
      access,
      image,
      file,
      poll,
      days,
    } = entry;
    const published_at = new Date(now.getTime() - days * 86400000);
    const is_locked = access !== 'public';
    const post = await tx.posts.create({
      data: {
        creator_id,
        title,
        slug: toSlug(title),
        status: 'published',
        type: poll ? 'poll' : image ? 'image' : file ? 'file' : 'text',
        created_at: published_at,
        published_at,
        push_sent_at: published_at,
        pinned_at: position === 0 ? published_at : null,
        search_text: is_locked ? '' : text,
      },
    });
    ids.push(post.id);
    const key = { creator_id, post_id: post.id };
    await tx.post_blocks.create({
      data: { ...key, ...paragraph(text), position: 0, is_locked, char_count: text.length },
    });
    const media_id = image ?? file;
    if (media_id) await tx.post_media.create({ data: { ...key, media_id, position: 0, is_locked } });
    if (position === 0 && media.audio && p.audio) {
      await tx.post_media.create({
        data: { ...key, media_id: media.audio, title: p.audio[1], position: 1, is_locked: false },
      });
    }
    if (access !== 'tier') await tx.post_access_rules.create({ data: { ...key, kind: access } });
    if (access === 'tier' || access === 'purchase') {
      await tx.post_access_rules.createMany({
        data: tiers.slice(access === 'tier' ? 0 : 1).map((tier_id) => ({
          ...key,
          kind: 'tier',
          tier_id,
        })),
      });
      await tx.collection_posts.create({
        data: { ...key, collection_id: collection.id, position: access === 'tier' ? 1 : 2 },
      });
    }
    if (access === 'purchase') {
      await tx.prices.create({
        data: { ...key, amount_minor: 200, currency: 'CHF', billing_interval: 'once' },
      });
    }
    if (poll) {
      await tx.polls.create({ data: { ...key, question } });
      await tx.poll_options.createMany({
        data: options.map((label, position) => ({ post_id: post.id, label, position })),
      });
    } else {
      await tx.post_tags.create({ data: { ...key, tag_id: tag.id } });
    }
  }
  await tx.collection_posts.create({
    data: { creator_id, post_id: ids[0]!, collection_id: collection.id, position: 0 },
  });
  return { story: ids[0]!, poll: ids[2]! };
}

export async function community(tx: DbLike, creator_id: string, user_id: string, p: Profile, now: Date) {
  for (const kind of ['forum', 'chat']) {
    const chat = kind === 'chat';
    const defaults = chat ? CHAT_DEFAULTS : FORUM_DEFAULTS;
    const name = chat ? 'Pausenraum' : 'Ideen und Fragen';
    const { id: forum_id } = await tx.forums.create({
      data: {
        creator_id,
        kind,
        name,
        slug: toSlug(name),
        description: `Austausch mit ${p.name}`,
        forum_auto_rules: { create: defaults.auto },
      },
    });
    await tx.forum_access_rules.createMany({
      data: defaults.access.map((rule) => ({ ...rule, creator_id, forum_id })),
    });
    const author = { creator_id, forum_id, user_id };
    await joinForum(tx, author, true);
    const title = chat ? name : `Fragerunde · ${p.course}`;
    const text = `Was wollt ihr zu «${p.lessons[0][0]}» wissen? Schreibt eure Fragen hier rein. Beispiele sind willkommen!`;
    const { id: thread_id } = await tx.forum_threads.create({
      data: {
        ...author,
        type: chat ? 'chat' : 'questions',
        title,
        slug: chat ? 'chat' : toSlug(title),
        blocks: chat ? [] : [paragraph(text)],
        search_text: chat ? '' : text,
      },
    });
    if (chat) {
      const id = randomUUID();
      const welcome = `Schön, dass ihr da seid! ${p.poll[0]} Ich bin gespannt auf eure Ideen.`;
      await tx.forum_comments.create({
        data: {
          ...author,
          thread_id,
          id,
          path: [id],
          blocks: [paragraph(welcome)],
          search_text: welcome,
        },
      });
    } else {
      await tx.forum_question_rounds.create({
        data: {
          creator_id,
          thread_id,
          starts_at: now,
          ends_at: new Date(now.getTime() + 10 * 86400000),
        },
      });
      await tx.forum_question_prices.create({ data: { thread_id, currency: 'CHF', amount_minor: 500 } });
    }
  }
}
