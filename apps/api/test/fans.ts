import { randomUUID } from 'node:crypto';
import type { Harness } from './harness';

export type Client = Awaited<ReturnType<Harness['signIn']>>;
let count = 0;

/** Veröffentlichte Seite mit einem Beitrag; die Regeln für den Weg dorthin prüft area.test.ts. */
export async function creator(h: Harness, access: 'public' | 'follower' = 'public', post: object = {}) {
  const handle = `seite${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_step: 6,
      onboarding_completed_at: new Date(),
      themes: { create: {} },
      creator_features: { create: { feature: 'posts', enabled: true } },
    },
  });
  await h.db.passkeys.create({
    data: { user_id: client.user.id, credential_id: Buffer.from(randomUUID()), public_key: Buffer.from('x') },
  });
  await h.db.sessions.updateMany({
    where: { user_id: client.user.id },
    data: { mfa_verified_at: new Date() },
  });
  const { id: postId } = await h.db.posts.create({
    data: {
      creator_id: id,
      type: 'text',
      title: 'Hallo',
      slug: 'hallo',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: access } },
      ...post,
    },
  });
  return { ...client, id, handle, postId, comments: `/v1/posts/${postId}/comments` };
}
export async function fan(h: Harness, name: string | null = 'Lea') {
  const client = await h.signIn(`fan${++count}@example.com`);
  await h.db.users.update({ where: { id: client.user.id }, data: { display_name: name } });
  return client;
}
