import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

const text = (value: string, styles?: object[]) => [
  { kind: 'paragraph', content: { text: value, ...(styles && { styles }) } },
];
const OPEN = { auto: { links: 'allowed', seconds_between: 0 } };
type Owner = Awaited<ReturnType<typeof creator>>;

async function call(
  client: Client | null,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
) {
  const response = await (client ?? h.browser()).request(method, `/v1${path}`, body);
  return { status: response.statusCode, json: response.body ? response.json() : null };
}
async function ok(...args: Parameters<typeof call>) {
  const { status, json } = await call(...args);
  expect(status, JSON.stringify(json)).toBeLessThan(300);
  return json;
}
const codeOf = async (...args: Parameters<typeof call>) => {
  const { status, json } = await call(...args);
  return `${status} ${json?.errors?.[0]?.code ?? json?.code}`;
};

async function follower(c: Owner, name: string) {
  const client = await fan(h, name);
  await h.db.follows.create({ data: { creator_id: c.id, user_id: client.user.id } });
  return client;
}
async function setup(settings: object = {}) {
  const c = await creator(h);
  const forum = await ok(c, 'POST', '/forums', { name: 'Küche & Keller', ...OPEN, ...settings });
  return { c, forum };
}
async function join(c: Owner, client: Client, rank = 1) {
  const tier = await h.db.tiers.create({
    data: { creator_id: c.id, name: `Stufe ${rank}`, rank, status: 'published' },
  });
  await h.db.entitlements.create({
    data: {
      user_id: client.user.id,
      creator_id: c.id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'manual',
      starts_at: new Date(Date.now() - 100 * 86_400_000),
    },
  });
  return tier;
}
const post = (client: Client, forum: { id: string }, title: string, more: object = {}) =>
  ok(client, 'POST', `/forums/${forum.id}/threads`, { type: 'text', title, ...more });
const answer = (client: Client, thread: { id: string }, value: string, parent_id?: string) =>
  ok(client, 'POST', `/threads/${thread.id}/comments`, { blocks: text(value), parent_id });
const titles = (list: { items: { title: string }[] }) => list.items.map((t) => t.title);

it('richtet Foren ein, ordnet sie und schaltet den Bereich ein (FO-1, FO-2)', async () => {
  const { c, forum } = await setup({
    icon: '🍳',
    flairs: [{ kind: 'thread', label: 'Frage', color: '#112233' }],
  });
  expect(forum).toMatchObject({ slug: 'kueche-keller', icon: '🍳', flairs: [{ label: 'Frage' }] });
  expect(forum.access).toHaveLength(3);
  const second = await ok(c, 'POST', '/forums', { name: 'Küche & Keller' });
  expect(second.slug).toBe('kueche-keller-2');
  await ok(c, 'PUT', '/forums/order', { forum_ids: [second.id, forum.id] });
  expect((await ok(c, 'GET', '/forums')).items.map((f: { id: string }) => f.id)).toEqual([
    second.id,
    forum.id,
  ]);
  expect(await codeOf(c, 'PUT', '/forums/order', { forum_ids: [forum.id] })).toBe('422 not_found');

  const [flair] = forum.flairs;
  const changed = await ok(c, 'PATCH', `/forums/${forum.id}`, {
    name: 'Küche',
    flairs: [{ ...flair, label: 'Hilfe' }],
    access: [
      { action: 'read', kind: 'public' },
      { action: 'thread', kind: 'follower' },
      { action: 'comment', kind: 'public' },
    ],
  });
  expect(changed).toMatchObject({ slug: 'kueche-keller', flairs: [{ id: flair.id, label: 'Hilfe' }] });
  expect(
    await codeOf(c, 'PATCH', `/forums/${forum.id}`, { access: [{ action: 'read', kind: 'public' }] }),
  ).toMatch(/^422/);

  const visitor = await ok(null, 'GET', `/creators/${c.handle}/forums`);
  expect(visitor.items[1]).toMatchObject({
    can_read: true,
    can_comment: false,
    offers: { thread: { kind: 'follow' } },
  });
  expect(visitor.viewer).toMatchObject({ role: 'visitor', user_id: null });
  await ok(c, 'DELETE', `/forums/${second.id}`);
  expect((await ok(null, 'GET', `/creators/${c.handle}/forums`)).items).toHaveLength(1);
  await h.db.creator_features.updateMany({
    where: { creator_id: c.id, feature: 'forum' },
    data: { enabled: false },
  });
  expect((await ok(null, 'GET', `/creators/${c.handle}/forums`)).items).toEqual([]);
  expect((await ok(c, 'GET', `/creators/${c.handle}/forums`)).items).toHaveLength(1);
  expect((await call(null, 'GET', `/forums/${forum.id}/threads`)).status).toBe(404);
});

it('zeigt in gesperrten Foren nur Titel und Milchglas (FO-2, FO-17, M-13)', async () => {
  const { c, forum } = await setup();
  const member = await fan(h, 'Nora');
  const tier = await join(c, member);
  const only = (action: string) => ({ action, kind: 'tier', tier_id: tier.id });
  await ok(c, 'PATCH', `/forums/${forum.id}`, { access: ['read', 'thread', 'comment'].map(only) });
  const thread = await post(member, forum, 'Mein Trick', {
    blocks: text('Das Geheimnis ist Zitrone. '.repeat(5)),
  });
  await answer(c, thread, 'Verraten!');
  expect(thread.author.badge).toEqual({ tier: 'Stufe 1', months: 3 });

  for (const client of [null, await follower(c, 'Tom')]) {
    const list = await call(client, 'GET', `/forums/${forum.id}/threads`);
    expect(list.json.items[0]).toMatchObject({
      title: 'Mein Trick',
      locked: true,
      author: null,
      blocks: null,
    });
    expect(list.json.items[0].placeholder_line_lengths.length).toBeGreaterThan(1);
    const wall = await ok(client, 'GET', `/forums/${forum.id}/threads?view=wall`);
    expect(wall.items[0]).toMatchObject({ locked: true, blocks: null, author: null, poll: null });
    expect(JSON.stringify(wall)).not.toMatch(/Zitrone|Verraten|Nora/);
    const one = await call(
      client,
      'GET',
      `/creators/${c.handle}/forums/${forum.slug}/threads/${thread.slug}`,
    );
    expect(one.json.thread.locked).toBe(true);
    expect(one.json.forum.offers.read).toMatchObject({ kind: 'tier', tier: { name: 'Stufe 1' } });
    expect(JSON.stringify([list.json, one.json])).not.toMatch(/Zitrone|Verraten|Nora/);
    expect((await call(client, 'GET', `/threads/${thread.id}/comments`)).status).toBe(404);
    const search = await call(client, 'GET', `/creators/${c.handle}/threads?query=trick`);
    expect(search.json.items).toEqual([]);
  }
  const tom = await follower(c, 'Tim');
  expect(await codeOf(tom, 'POST', `/forums/${forum.id}/threads`, { type: 'text', title: 'x' })).toBe(
    '403 forum_locked',
  );
  for (const notifications of ['personal', 'announcements', 'topics', 'all']) {
    expect(await codeOf(tom, 'PUT', `/forums/${forum.id}/notifications`, { notifications })).toBe(
      '404 not_found',
    );
  }
  expect(await codeOf(tom, 'PUT', '/votes', { thread_id: thread.id, value: 1 })).toBe('404 not_found');
  expect(
    await codeOf(tom, 'POST', '/reports', {
      target_type: 'forum_thread',
      target_id: thread.id,
      category: 'spam',
    }),
  ).toBe('422 not_found');
  // Ohne öffentliche Titel bleibt auch der Titel verborgen.
  await ok(c, 'PATCH', `/forums/${forum.id}`, { titles_public: false });
  expect(await codeOf(tom, 'GET', `/forums/${forum.id}/threads`)).toBe('403 forum_locked');
  expect(await codeOf(tom, 'GET', `/forums/${forum.id}/threads?view=wall`)).toBe('403 forum_locked');
  expect(
    (await call(tom, 'GET', `/creators/${c.handle}/forums/${forum.slug}/threads/${thread.slug}`)).status,
  ).toBe(404);
  // Endet die Mitgliedschaft, schliesst sich das Forum sofort.
  await h.db.entitlements.updateMany({
    where: { user_id: member.user.id },
    data: { revoked_at: new Date(), revoke_reason: 'manual' },
  });
  expect((await call(member, 'GET', `/threads/${thread.id}/comments`)).status).toBe(404);
});

it('zeigt auf der Club-Pinnwand nur veröffentlichte Themen mit Text und persönlicher Umfrage', async () => {
  const { c, forum } = await setup({ auto: { approve_first: 1, seconds_between: 0 } });
  const lea = await follower(c, 'Lea');
  const tom = await follower(c, 'Tom');
  const path = `/forums/${forum.id}/threads`;
  const wall = (client: Client | null) => ok(client, 'GET', `${path}?view=wall&sort=new&limit=1`);
  const note = await post(c, forum, 'Regeln', { blocks: text('Bitte freundlich bleiben') });
  await ok(c, 'PATCH', `/threads/${note.id}`, { pinned: true });
  const poll = await post(lea, forum, 'Saison', {
    type: 'poll',
    blocks: text('Welches Rezept darf es sein?'),
    poll: { options: ['Kürbis', 'Pilze'], multiple_choice: false },
  });
  const decision = (action: string) =>
    ok(c, 'POST', `/creators/${c.handle}/moderation/decisions`, {
      action,
      thread_ids: [poll.id],
      reason: 'Test',
    });
  expect(poll.status).toBe('pending');
  const option = poll.poll.options[0].id;
  const vote = () => codeOf(lea, 'PUT', `/threads/${poll.id}/poll-vote`, { option_ids: [option] });
  expect(await vote()).toBe('409 poll_closed');
  for (const reader of [c, lea, tom, null]) expect(titles(await wall(reader))).toEqual(['Regeln']);
  await decision('approve');
  await ok(tom, 'PUT', `/threads/${poll.id}/poll-vote`, { option_ids: [option] });
  const page = await wall(tom);
  expect(page.items).toMatchObject([
    { id: note.id, pinned: true, blocks: text('Bitte freundlich bleiben') },
    {
      id: poll.id,
      author: { name: 'Lea' },
      blocks: text('Welches Rezept darf es sein?'),
      poll: { my_option_ids: [option] },
    },
  ]);
  expect((await wall(null)).items[1].poll.my_option_ids).toEqual([]);
  expect((await ok(tom, 'GET', path)).items[0].blocks).toBeNull();
  await decision('remove');
  expect(await vote()).toBe('409 poll_closed');
  await ok(c, 'DELETE', `/threads/${note.id}`);
  for (const reader of [c, lea, tom, null]) expect((await wall(reader)).items).toEqual([]);
});

it('sortiert Themen und zählt Stimmen (FO-4, FO-6, FO-10)', async () => {
  const { c, forum } = await setup({ show_ranking: true });
  const [lea, tom, ida] = [await follower(c, 'Lea'), await follower(c, 'Tom'), await follower(c, 'Ida')];
  const old = await post(lea, forum, 'Alt und beliebt');
  await h.db.forum_threads.update({
    where: { id: old.id },
    data: { created_at: new Date(Date.now() - 3 * 86_400_000) },
  });
  const split = await post(lea, forum, 'Umstritten');
  await post(tom, forum, 'Frisch');
  const vote = (client: Client, id: string, value: number) =>
    ok(client, 'PUT', '/votes', { thread_id: id, value });
  expect(await vote(tom, old.id, 1)).toEqual({ score: 1, vote: 1 });
  expect((await vote(ida, old.id, 1)).score).toBe(2);
  expect((await vote(tom, split.id, -1)).score).toBe(-1);
  expect((await vote(ida, split.id, 1)).score).toBe(0);
  expect((await vote(ida, split.id, 1)).score).toBe(0);
  expect(await codeOf(lea, 'PUT', '/votes', { thread_id: old.id, value: 1 })).toBe('409 own_entry');

  const list = async (query: string) => titles(await ok(null, 'GET', `/forums/${forum.id}/threads?${query}`));
  expect(await list('sort=new')).toEqual(['Frisch', 'Umstritten', 'Alt und beliebt']);
  expect(await list('sort=top')).toEqual(['Alt und beliebt', 'Frisch', 'Umstritten']);
  expect(await list('sort=top&period=day')).toEqual(['Frisch', 'Umstritten']);
  expect(await list('sort=controversial')).toEqual(['Umstritten']);
  expect((await list('sort=hot')).at(-1)).toBe('Alt und beliebt');
  // Angepinntes steht zuoberst, Seiten schliessen ohne Lücke an.
  await ok(c, 'PATCH', `/threads/${old.id}`, { pinned: true, announcement: true });
  const first = await ok(null, 'GET', `/forums/${forum.id}/threads?limit=1`);
  const second = await ok(null, 'GET', `/forums/${forum.id}/threads?limit=1&cursor=${first.next_cursor}`);
  expect(titles(first)[0]).toBe('Alt und beliebt');
  expect([...titles(first).slice(1), ...titles(second)].sort()).toEqual(['Frisch', 'Umstritten']);
  expect(second.next_cursor).toBeNull();

  const ranking = await ok(null, 'GET', `/forums/${forum.id}/ranking`);
  expect(ranking.items).toMatchObject([{ name: 'Lea', reputation: 2 }]);
  // Die Stimme eines gesperrten Kontos zählt nicht mehr, nach dem Freigeben wieder.
  await h.db.users.update({ where: { id: ida.user.id }, data: { status: 'suspended' } });
  expect((await h.db.forum_threads.findUniqueOrThrow({ where: { id: old.id } })).score).toBe(1);
  await h.db.users.update({ where: { id: ida.user.id }, data: { status: 'active' } });
  expect((await h.db.forum_threads.findUniqueOrThrow({ where: { id: old.id } })).score).toBe(2);
  expect((await vote(tom, old.id, 0)).score).toBe(1);
});

it('verschachtelt Antworten und lässt Gelöschtes als Platzhalter stehen (FO-5, FO-6, FO-8, FO-9)', async () => {
  const { c, forum } = await setup();
  const [lea, tom] = [await follower(c, 'Lea'), await follower(c, 'Tom')];
  const thread = await post(lea, forum, 'Frage');
  const a = await answer(tom, thread, 'A');
  const b = await answer(c, thread, 'B');
  const a1 = await answer(lea, thread, 'A1', a.id);
  let deep = a1;
  for (let i = 0; i < 5; i++) deep = await answer(i % 2 ? lea : tom, thread, `tief ${i}`, deep.id);
  await ok(lea, 'PUT', '/votes', { comment_id: b.id, value: 1 });
  const read = async (query = '') => (await ok(lea, 'GET', `/threads/${thread.id}/comments${query}`)).items;
  const all = await read();
  expect(all.map((x: { blocks: { content: { text: string } }[] }) => x.blocks[0]!.content.text)).toEqual([
    'B',
    'A',
    'A1',
    'tief 0',
    'tief 1',
    'tief 2',
  ]);
  expect(all[0]).toMatchObject({ author: { role: 'creator', name: 'Mira Vale' }, score: 1, vote: 1 });
  expect(all.at(-1)).toMatchObject({ depth: 5, reply_count: 1 });
  const branch = await read(`?parent_id=${all.at(-1).id}`);
  expect(branch.map((x: { depth: number }) => x.depth)).toEqual([5, 6, 7]);
  expect((await read('?sort=old'))[0].id).toBe(a.id);

  await ok(tom, 'DELETE', `/forum-comments/${a.id}`);
  const after = await read('?sort=old');
  expect(after[0]).toMatchObject({ id: a.id, status: 'deleted', author: null, blocks: [], reply_count: 1 });
  await ok(c, 'PATCH', `/threads/${thread.id}`, { answer_comment_id: b.id });
  const page = await ok(lea, 'GET', `/creators/${c.handle}/forums/${forum.slug}/threads/${thread.slug}`);
  expect(page.thread).toMatchObject({
    answered: true,
    answer_comment_id: b.id,
    comment_count: 7,
    following: true,
  });
  await ok(c, 'DELETE', `/forum-comments/${b.id}`);
  expect((await read('?sort=new')).some((x: { id: string }) => x.id === b.id)).toBe(false);

  await ok(c, 'PATCH', `/threads/${thread.id}`, { closed: true });
  expect(await codeOf(tom, 'POST', `/threads/${thread.id}/comments`, { blocks: text('zu spät') })).toBe(
    '409 thread_closed',
  );
  expect(await codeOf(tom, 'PATCH', `/threads/${thread.id}`, { title: 'Fremd' })).toBe('403 forbidden');
  expect(await codeOf(lea, 'PATCH', `/threads/${thread.id}`, { pinned: true })).toBe('403 forbidden');
  expect(await codeOf(tom, 'PATCH', `/forum-comments/${a1.id}`, { blocks: text('Fremd') })).toBe(
    '403 forbidden',
  );
});

it('kennt Umfragen, Links, Bilder und Videos (FO-3)', async () => {
  const { c, forum } = await setup();
  const [lea, tom] = [await follower(c, 'Lea'), await follower(c, 'Tom')];
  const poll = await post(lea, forum, 'Was kochen?', {
    type: 'poll',
    poll: { options: ['Suppe', 'Salat'], multiple_choice: false },
  });
  expect(poll.poll.options[0].votes).toBeNull();
  const [soup, salad] = poll.poll.options;
  const voted = await ok(tom, 'PUT', `/threads/${poll.id}/poll-vote`, { option_ids: [soup.id] });
  expect(voted.poll).toMatchObject({ my_option_ids: [soup.id], options: [{ votes: 1 }, { votes: 0 }] });
  expect(await codeOf(tom, 'PUT', `/threads/${poll.id}/poll-vote`, { option_ids: [soup.id, salad.id] })).toBe(
    '422 too_many',
  );

  const link = await post(lea, forum, 'Lesenswert', { type: 'link', link_url: 'https://example.com/a' });
  expect(link.link).toEqual({ url: 'https://example.com/a', title: null, description: null });
  expect(h.jobs).toContainEqual(['link_preview', link.id]);

  const upload = (client: Client, kind = 'image') =>
    call(client, 'POST', '/media', {
      kind,
      purpose: 'community',
      forum_id: forum.id,
      file_name: 'a.png',
      mime_type: 'image/png',
      size_bytes: 10,
    });
  const { json } = await upload(lea);
  expect((await upload(await fan(h, 'Fremd'))).status).toBe(404);
  await h.db.media_assets.update({ where: { id: json.media_id }, data: { status: 'ready' } });
  await h.db.media_variants.createMany({
    data: ['display', 'blur_medium'].map((kind) => ({
      media_id: json.media_id,
      kind,
      storage_key: `x/${kind}`,
      mime_type: 'image/webp',
    })),
  });
  h.files.set('x/display', Buffer.from('klar'));
  h.files.set('x/blur_medium', Buffer.from('trüb'));
  expect(
    await codeOf(tom, 'POST', `/forums/${forum.id}/threads`, {
      type: 'image',
      title: 'Geklaut',
      media_ids: [json.media_id],
    }),
  ).toBe('422 not_found');
  const picture = await post(lea, forum, 'Bild', { type: 'image', media_ids: [json.media_id] });
  expect(picture.media).toHaveLength(1);
  const image = async (client: Client | null, variant: string) =>
    (await (client ?? h.browser()).request('GET', `/v1/images/${json.media_id}/${variant}`)).statusCode;
  expect(await image(null, 'display')).toBe(200);
  await ok(c, 'PATCH', `/forums/${forum.id}`, {
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'follower' })),
  });
  expect(await image(null, 'display')).toBe(404);
  expect(await image(null, 'blur')).toBe(200);
  expect(await image(tom, 'display')).toBe(200);
  await ok(c, 'POST', `/creators/${c.handle}/moderation/decisions`, {
    action: 'remove',
    thread_ids: [picture.id],
    reason: 'Falsches Forum',
  });
  expect(await image(tom, 'display')).toBe(404);
  expect(await image(null, 'blur')).toBe(404);
});

it('verkauft ein Thema über den Beitrag dahinter (FO-16)', async () => {
  const { c, forum } = await setup();
  const [lea, tom] = [await follower(c, 'Lea'), await follower(c, 'Tom')];
  await h.db.post_access_rules.deleteMany({ where: { post_id: c.postId } });
  await h.db.post_access_rules.create({
    data: { creator_id: c.id, post_id: c.postId, kind: 'purchase' },
  });
  await h.db.prices.create({
    data: {
      creator_id: c.id,
      post_id: c.postId,
      currency: 'CHF',
      amount_minor: 500,
      billing_interval: 'once',
    },
  });
  await h.db.post_blocks.create({
    data: {
      creator_id: c.id,
      post_id: c.postId,
      position: 0,
      kind: 'paragraph',
      content: { text: 'Das Rezept' },
      is_locked: true,
      char_count: 10,
    },
  });
  const body = { type: 'post', title: 'Mein Rezept', post_id: c.postId };
  expect(await codeOf(lea, 'POST', `/forums/${forum.id}/threads`, body)).toBe('422 not_found');
  const thread = await ok(c, 'POST', `/forums/${forum.id}/threads`, body);
  expect(await codeOf(c, 'POST', `/forums/${forum.id}/threads`, body)).toBe('409 already_exists');
  await h.db.entitlements.create({
    data: {
      user_id: tom.user.id,
      creator_id: c.id,
      resource_type: 'post',
      resource_id: c.postId,
      source_type: 'manual',
    },
  });
  const path = `/creators/${c.handle}/forums/${forum.slug}/threads/${thread.slug}`;
  const locked = await ok(lea, 'GET', path);
  expect(locked.thread.post).toMatchObject({
    has_access: false,
    locked: { cheapest_offer: { kind: 'purchase' } },
  });
  expect(JSON.stringify(locked)).not.toContain('Das Rezept');
  expect((await call(lea, 'GET', `/threads/${thread.id}/comments`)).status).toBe(404);
  expect(JSON.stringify(await ok(tom, 'GET', path))).toContain('Das Rezept');
  await answer(tom, thread, 'Köstlich');
  expect((await ok(lea, 'GET', `/creators/${c.handle}/threads?query=köstlich`)).items).toEqual([]);
  expect((await ok(tom, 'GET', `/creators/${c.handle}/threads?query=köst`)).items).toHaveLength(1);
  await h.db.posts.update({ where: { id: c.postId }, data: { status: 'draft' } });
  expect((await call(lea, 'GET', path)).status).toBe(404);
});

it('hält Neues nach den automatischen Regeln zurück (FO-14, FO-15)', async () => {
  const { c, forum } = await setup({
    auto: { approve_first: 1, min_account_days: 2, links: 'blocked', seconds_between: 0, min_reputation: 1 },
  });
  const lea = await follower(c, 'Lea');
  const create = (body: object = {}) =>
    codeOf(lea, 'POST', `/forums/${forum.id}/threads`, { type: 'text', title: 'Hallo', ...body });
  expect(await create()).toBe('403 account_too_new');
  await h.db.users.update({
    where: { id: lea.user.id },
    data: { created_at: new Date(Date.now() - 5 * 86_400_000) },
  });
  expect(await create()).toBe('403 reputation_too_low');
  await ok(c, 'PATCH', `/forums/${forum.id}`, { auto: { min_reputation: 0 } });
  expect(await create({ blocks: text('Schau: www.example.com') })).toBe('422 links_blocked');
  await ok(c, 'PUT', `/creators/${c.handle}/moderation/word-filters`, {
    items: [
      { word: 'Casino', action: 'block' },
      { word: 'gratis', action: 'hold' },
    ],
  });
  expect(await create({ title: 'Casinos hier' })).toBe('422 word_blocked');

  const tom = await follower(c, 'Tom');
  const waiting = await post(lea, forum, 'Erstes', {
    blocks: text('@Mira Vale hallo', [{ type: 'mention', from: 0, to: 10, user_id: c.user.id }]),
  });
  expect(waiting.status).toBe('pending');
  expect(titles(await ok(tom, 'GET', `/forums/${forum.id}/threads`))).toEqual([]);
  expect(titles(await ok(lea, 'GET', `/forums/${forum.id}/threads`))).toEqual(['Erstes']);
  expect((await ok(c, 'GET', '/community-notices')).items).toEqual([]);
  const queue = await ok(c, 'GET', `/creators/${c.handle}/moderation/queue`);
  expect(queue.items).toMatchObject([{ type: 'thread', id: waiting.id, author: { name: 'Lea' } }]);
  await ok(c, 'POST', `/creators/${c.handle}/moderation/decisions`, {
    action: 'approve',
    thread_ids: [waiting.id],
  });
  expect(titles(await ok(tom, 'GET', `/forums/${forum.id}/threads`))).toEqual(['Erstes']);
  expect((await ok(c, 'GET', '/community-notices')).items).toMatchObject([{ kind: 'mention', actor: 'Lea' }]);
  expect((await ok(lea, 'GET', '/community-notices')).items).toMatchObject([{ kind: 'approved' }]);

  // Ab jetzt erscheint alles gleich, ausser der Wortfilter hält es an, auch bei einer Änderung.
  expect((await post(lea, forum, 'Zweites')).status).toBe('visible');
  const edited = await ok(lea, 'PATCH', `/threads/${waiting.id}`, { title: 'Alles gratis' });
  expect(edited.status).toBe('pending');
  await ok(c, 'PATCH', `/forums/${forum.id}`, { auto: { seconds_between: 600 } });
  await post(lea, forum, 'Drittes');
  expect(await create()).toBe('429 too_fast');
});

it('moderiert mit Moderatoren, Gründen, Stummschalten und Sperren (C-3, FO-14)', async () => {
  const { c, forum } = await setup();
  const [lea, tom, mod] = [await follower(c, 'Lea'), await follower(c, 'Tom'), await follower(c, 'Max')];
  const at = `/creators/${c.handle}/moderation`;
  const thread = await post(lea, forum, 'Streit');
  const rude = await answer(tom, thread, 'Frech');
  await answer(mod, thread, 'Ruhig bitte');
  expect((await call(mod, 'GET', `${at}/queue`)).status).toBe(403);
  expect(await codeOf(mod, 'PUT', `${at}/moderators/${mod.user.id}`, { moderator: true })).toBe(
    '403 forbidden',
  );
  await ok(c, 'PUT', `${at}/moderators/${mod.user.id}`, { moderator: true });
  expect((await ok(mod, 'GET', `${at}/moderators`)).items).toMatchObject([{ name: 'Max' }]);
  expect(await codeOf(mod, 'PUT', `${at}/moderators/${tom.user.id}`, { moderator: true })).toBe(
    '403 forbidden',
  );

  await ok(lea, 'POST', '/community-reports', { comment_id: rude.id, reason: 'Beleidigung' });
  expect(await codeOf(lea, 'POST', '/community-reports', { comment_id: rude.id })).toBe(
    '409 already_reported',
  );
  expect((await ok(mod, 'GET', at + '/queue?status=reported&channel=chat')).items).toEqual([]);
  const queue = await ok(mod, 'GET', at + '/queue?status=reported&channel=forum');
  expect(queue.items).toMatchObject([{ id: rude.id, reports: [{ reason: 'Beleidigung', reporter: 'Lea' }] }]);
  expect(await codeOf(mod, 'POST', `${at}/decisions`, { action: 'remove', comment_ids: [rude.id] })).toMatch(
    /^422/,
  );
  await ok(mod, 'POST', `${at}/decisions`, {
    action: 'remove',
    comment_ids: [rude.id],
    reason: 'Bitte freundlich',
  });
  expect((await ok(mod, 'GET', `${at}/queue?status=reported`)).items).toEqual([]);
  expect((await ok(tom, 'GET', '/community-notices')).items).toMatchObject([
    { kind: 'removed', actor: null, actor_avatar: null, reason: 'Bitte freundlich' },
  ]);
  const seen = async (client: Client) =>
    (await ok(client, 'GET', `/threads/${thread.id}/comments`)).items.map((x: { id: string }) => x.id);
  expect(await seen(lea)).not.toContain(rude.id);
  expect(await seen(tom)).toContain(rude.id);

  await ok(tom, 'PUT', '/votes', { thread_id: thread.id, value: 1 });
  await ok(mod, 'POST', `${at}/bans`, { user_id: tom.user.id, kind: 'mute', reason: 'Pause', days: 3 });
  expect(await codeOf(tom, 'POST', `/threads/${thread.id}/comments`, { blocks: text('x') })).toBe(
    '403 muted',
  );
  expect((await call(tom, 'GET', `/threads/${thread.id}/comments`)).status).toBe(200);
  await ok(c, 'PATCH', `/forums/${forum.id}`, {
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'follower' })),
  });
  await ok(mod, 'POST', `${at}/bans`, { user_id: tom.user.id, kind: 'ban', reason: 'Genug', days: null });
  expect((await call(tom, 'GET', `/threads/${thread.id}/comments`)).status).toBe(404);
  expect((await h.db.forum_threads.findUniqueOrThrow({ where: { id: thread.id } })).score).toBe(0);
  expect((await ok(tom, 'GET', `/creators/${c.handle}/forums`)).viewer.ban).toMatchObject({
    kind: 'ban',
    reason: 'Genug',
  });
  const bans = await ok(c, 'GET', `${at}/bans`);
  expect(bans.items).toMatchObject([{ kind: 'ban', name: 'Tom' }]);
  await ok(c, 'DELETE', `${at}/bans/${bans.items[0].id}`);
  expect((await call(tom, 'GET', `/threads/${thread.id}/comments`)).status).toBe(200);
  expect((await h.db.forum_threads.findUniqueOrThrow({ where: { id: thread.id } })).score).toBe(1);
  // Gegen den Creator richtet die Moderation nichts aus.
  const own = await answer(c, thread, 'Von mir');
  expect(
    await codeOf(mod, 'POST', `${at}/decisions`, { action: 'remove', comment_ids: [own.id], reason: 'x' }),
  ).toBe('409 target_is_staff');
  expect((await ok(c, 'GET', `${at}/log`)).items.map((x: { action: string }) => x.action)).toEqual([
    'lift',
    'ban',
    'mute',
    'remove',
    'moderator',
  ]);
  // Was die Plattform sperrt, gibt die Community nicht frei.
  await h.db.forum_threads.update({ where: { id: thread.id }, data: { status: 'blocked' } });
  await ok(c, 'POST', `${at}/decisions`, { action: 'approve', thread_ids: [thread.id] });
  expect((await call(c, 'GET', `/threads/${thread.id}/comments`)).status).toBe(404);
});

it('lässt auch das Team moderieren, solange der Tarif es enthält (ST-9)', async () => {
  const { c, forum } = await setup({
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'follower' })),
  });
  const [lea, helper] = [await follower(c, 'Lea'), await fan(h, 'Tom')];
  const at = `/creators/${c.handle}/moderation`;
  const thread = await post(lea, forum, 'Streit');
  await h.db.creator_members.create({
    data: {
      creator_id: c.id,
      user_id: helper.user.id,
      email: helper.user.email!,
      roles: ['moderation'],
      invited_by: c.user.id,
      accepted_at: new Date(),
    },
  });
  // Ohne passenden Tarif zählt die Rolle nichts.
  expect((await call(helper, 'GET', `/threads/${thread.id}/comments`)).status).toBe(404);
  const plan = await h.db.creator_plans.create({
    data: { creator_id: c.id, plan_code: 'pro', status: 'active', stripe_subscription_id: 'sub_forum' },
  });
  expect(await codeOf(helper, 'GET', `${at}/queue`)).toBe('403 forbidden');
  await h.db.sessions.updateMany({
    where: { user_id: helper.user.id },
    data: { mfa_verified_at: new Date() },
  });
  const notifications = `/forums/${forum.id}/notifications`;
  await ok(lea, 'PUT', notifications, { notifications: 'topics' });
  await ok(helper, 'PUT', notifications, { notifications: 'announcements' });
  await ok(helper, 'PUT', notifications, { notifications: 'personal' });
  const preference = (client: Client) =>
    h.db.forum_members.findUniqueOrThrow({
      where: { forum_id_user_id: { forum_id: forum.id, user_id: client.user.id } },
      select: { notifications: true },
    });
  expect(await preference(helper)).toEqual({ notifications: 'personal' });
  expect(await preference(lea)).toEqual({ notifications: 'topics' });
  const said = await answer(helper, thread, 'Ruhig bitte');
  expect(said.author).toMatchObject({ name: 'Tom', role: 'moderator' });
  await ok(helper, 'POST', `${at}/decisions`, {
    action: 'remove',
    thread_ids: [thread.id],
    reason: 'Streit',
  });
  expect(await codeOf(helper, 'PATCH', `/forums/${forum.id}`, { name: 'Neu' })).toMatch(/^40[34]/);
  await h.db.creator_plans.update({ where: { id: plan.id }, data: { ended_at: new Date() } });
  expect(await codeOf(helper, 'PUT', notifications, { notifications: 'all' })).toBe('404 not_found');
  expect(await preference(helper)).toEqual({ notifications: 'personal' });
  expect(await codeOf(helper, 'GET', `${at}/queue`)).toBe('403 forbidden');
});

it('zeigt in Mitteilungen zu Creator-Antworten das zugeschnittene Seitenbild', async () => {
  const { c, forum } = await setup();
  const lea = await follower(c, 'Lea');
  const thread = await post(lea, forum, 'Kameras');
  await answer(c, thread, 'Hier ist mein Tipp.');
  const avatar = await h.db.media_assets.create({
    data: {
      creator_id: c.id,
      uploaded_by: c.user.id,
      kind: 'image',
      purpose: 'public_image',
      status: 'ready',
      file_name: 'avatar.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1,
      avatar_crop: { x: 20, y: 30, zoom: 210, version: 'abc', size: 160 },
    },
  });
  await h.db.creators.update({ where: { id: c.id }, data: { avatar_media_id: avatar.id } });
  expect((await ok(lea, 'GET', '/community-notices')).items).toMatchObject([
    {
      kind: 'reply',
      actor: 'Mira Vale',
      actor_avatar: { media_id: avatar.id, url: expect.stringContaining('/avatar?v=abc'), width: 160 },
    },
  ]);
});

it('verschiebt Themen, sucht, speichert und benachrichtigt (FO-7, FO-12, FO-13, FO-14)', async () => {
  const { c, forum } = await setup({ flairs: [{ kind: 'member', label: 'Profi', color: '#112233' }] });
  const other = await ok(c, 'POST', '/forums', { name: 'Anderes', ...OPEN });
  const [lea, tom, ida] = [await follower(c, 'Lea'), await follower(c, 'Tom'), await follower(c, 'Ida')];
  const thread = await post(lea, forum, 'Kameras im Test');
  await ok(ida, 'PUT', `/threads/${thread.id}/subscription`, { saved: true, following: true });
  const first = await answer(tom, thread, 'Objektiv ist wichtiger');
  const styles = [
    { type: 'mention', from: 0, to: 4, user_id: tom.user.id },
    // Der Text nennt jemand anderen: Das ist keine Erwähnung.
    { type: 'mention', from: 5, to: 8, user_id: ida.user.id },
  ];
  const reply = await ok(lea, 'POST', `/threads/${thread.id}/comments`, {
    blocks: text('@Tom und Stativ', styles),
    parent_id: first.id,
  });
  expect(reply.blocks[0].content.styles).toHaveLength(1);
  const kinds = async (client: Client) =>
    (await ok(client, 'GET', '/community-notices')).items.map((n: { kind: string }) => n.kind);
  expect(await kinds(tom)).toEqual(['mention']);
  expect(await kinds(ida)).toEqual(['reply', 'reply']);
  expect(await kinds(lea)).toEqual(['reply']);
  expect(h.jobs.filter(([name]) => name === 'community').length).toBeGreaterThanOrEqual(4);
  expect(await ok(lea, 'GET', '/community-notices?status=read')).toMatchObject({ unread: 1, items: [] });
  expect((await ok(lea, 'GET', '/community-notices?status=unread')).items).toMatchObject([{ read: false }]);
  await ok(lea, 'POST', '/community-notices/read', { thread_id: thread.id });
  expect(await ok(lea, 'GET', '/community-notices?status=unread')).toMatchObject({ unread: 0, items: [] });
  expect((await ok(lea, 'GET', '/community-notices?status=read')).items).toMatchObject([{ read: true }]);

  const search = async (query: string) =>
    (await ok(null, 'GET', `/creators/${c.handle}/threads?${query}`)).items;
  expect(await search('query=kamera')).toMatchObject([{ thread: { id: thread.id }, comment: null }]);
  expect(await search('query=objektiv')).toMatchObject([{ comment: { id: first.id } }]);
  expect(await search(`query=objektiv&forum_id=${other.id}`)).toEqual([]);
  expect(await search(`query=${encodeURIComponent("'); drop & |")}`)).toEqual([]);
  expect((await ok(ida, 'GET', `/creators/${c.handle}/threads?saved=true`)).items).toHaveLength(1);

  expect((await ok(lea, 'GET', `/forums/${forum.id}/members?query=t`)).items).toMatchObject([
    { name: 'Tom' },
  ]);
  await ok(c, 'PUT', `/forums/${forum.id}/members/${tom.user.id}/flair`, { flair_id: forum.flairs[0].id });
  const [shown] = (await ok(null, 'GET', `/threads/${thread.id}/comments`)).items;
  expect(shown.author.flair).toEqual({ id: forum.flairs[0].id, label: 'Profi', color: '#112233' });
  await ok(ida, 'PUT', '/votes', { comment_id: first.id, value: 1 });
  const moved = await ok(c, 'PATCH', `/threads/${thread.id}`, { forum_id: other.id });
  expect(moved.forum.id).toBe(other.id);
  const member = await h.db.forum_members.findMany({
    where: { user_id: tom.user.id },
    orderBy: { reputation: 'asc' },
  });
  expect(member.map((m) => [m.forum_id, m.reputation])).toEqual([
    [forum.id, 0],
    [other.id, 1],
  ]);
  await ok(lea, 'DELETE', `/threads/${thread.id}`);
  expect(await search('query=kamera')).toEqual([]);
});

it('nennt offene Foren auf der Seite und in der Sitemap (FO-17)', async () => {
  const c = await creator(h);
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
  const state = async () => {
    const page = await ok(null, 'GET', `/creators/${c.handle}`);
    const { items } = await ok(null, 'GET', `/creators/${c.handle}/sitemap`);
    const paths = items.map((entry: { path: string }) => entry.path);
    return [page.forum_enabled, paths.filter((path: string) => path.startsWith('/forum'))];
  };
  expect(await state()).toEqual([false, []]);
  const forum = await ok(c, 'POST', '/forums', { name: 'Offen', ...OPEN });
  const read = { action: 'read', kind: 'follower' };
  const rest = ['thread', 'comment'].map((action) => ({ action, kind: 'follower' }));
  await ok(c, 'POST', '/forums', { name: 'Zu', titles_public: false, access: [read, ...rest] });
  const thread = await post(await follower(c, 'Lea'), forum, 'Hallo');
  expect(await state()).toEqual([true, ['/forum/offen', `/forum/offen/${thread.slug}`]]);
});

it('gibt Gemeldetes der Plattform weiter und sperrt es (A-3)', async () => {
  const { c, forum } = await setup();
  const lea = await follower(c, 'Lea');
  const thread = await post(lea, forum, 'Verboten', { blocks: text('Schlimmer Text') });
  await ok(null, 'POST', '/reports', {
    target_type: 'forum_thread',
    target_id: thread.id,
    category: 'illegal',
    email: 'a@example.com',
  });
  const report = await h.db.reports.findFirstOrThrow({ where: { target_id: thread.id } });
  const staff = await h.signIn('team@example.com');
  await h.db.platform_roles.create({ data: { user_id: staff.user.id, role: 'admin' } });
  await h.db.sessions.updateMany({
    where: { user_id: staff.user.id },
    data: { mfa_verified_at: new Date() },
  });
  const detail = await ok(staff, 'GET', `/admin/reports/${report.id}`);
  expect(detail.text).toBe('Schlimmer Text');
  await ok(staff, 'POST', '/admin/moderation-actions', {
    report_id: report.id,
    target_type: 'forum_thread',
    target_id: thread.id,
    action: 'block_content',
    reason: 'Rechtswidrig',
  });
  expect(titles(await ok(null, 'GET', `/forums/${forum.id}/threads`))).toEqual([]);
  expect((await call(lea, 'GET', `/threads/${thread.id}/comments`)).status).toBe(404);
});

it('meldet dem Forum neue Themen, Antworten oder nur Ankündigungen nach persönlicher Wahl', async () => {
  const { c, forum } = await setup();
  const lea = await follower(c, 'Lea');
  const tom = await follower(c, 'Tom');
  const watch = (user: Client, notifications: string) =>
    ok(user, 'PUT', '/forums/' + forum.id + '/notifications', { notifications });
  const notices = async (user: Client) =>
    (await ok(user, 'GET', '/community-notices')).items.map((item: { kind: string }) => item.kind);
  await watch(lea, 'announcements');
  await watch(tom, 'all');
  expect(
    await codeOf(lea, 'POST', '/forums/' + forum.id + '/threads', {
      type: 'text',
      title: 'Nicht erlaubt',
      announcement: true,
    }),
  ).toBe('403 forbidden');
  const thread = await post(c, forum, 'Neues Thema');
  await ok(tom, 'PUT', '/threads/' + thread.id + '/subscription', { following: true });
  await answer(c, thread, 'Noch eine Info');
  expect(await notices(lea)).toEqual([]);
  expect(await notices(tom)).toEqual(['reply', 'topic']);
  const news = await post(c, forum, 'Termin', { announcement: true });
  expect(news.announcement).toBe(true);
  expect(await notices(lea)).toEqual(['announcement']);
  await watch(lea, 'personal');
  await watch(tom, 'topics');
  await answer(c, news, 'Termin bestätigt');
  await post(c, forum, 'Neue Runde', { announcement: true });
  expect(await notices(lea)).toEqual(['announcement']);
  expect(await notices(tom)).toEqual(['announcement', 'announcement', 'reply', 'topic']);
});
