import {
  directContext,
  newIdentity,
  openSeal,
  seal,
  sealFile,
  type Direct,
  type Identity,
  type PublicPart,
  type SecretFile,
} from '@aera/core/group-seal';
import { creatorUsers } from '@aera/db/team';
import { addMessage, requireMessageFiles } from '../src/lib/inbox';
import type { Harness } from './harness';

const keys = new Map<string, Identity>();
type Client = { user: { id: string } };
type Target = string | { creator_id: string; user_id: string };
export async function enroll(h: Harness, id: string) {
  const existing = keys.get(id);
  if (existing) return existing;
  const key = await newIdentity();
  await h.db.inbox_keys.create({ data: { user_id: id, ...key.public } });
  keys.set(id, key);
  return key;
}
export async function wire(
  h: Harness,
  actor: Client,
  target: Target,
  body: string,
  kind: Direct['kind'] = 'message',
  post: string = crypto.randomUUID(),
  files: SecretFile[] = [],
  price: string | null = null,
) {
  const { creator_id, user_id } =
    typeof target === 'string'
      ? await h.db.conversations.findUniqueOrThrow({ where: { id: target } })
      : target;
  const creator = await h.db.creators.findUniqueOrThrow({ where: { id: creator_id } });
  const members = await creatorUsers(h.db, creator, 'inbox');
  const key = await enroll(h, actor.user.id);
  const peers = await Promise.all([...new Set([user_id, ...members])].map((id) => enroll(h, id)));
  const ctx = directContext(
    { creator: creator_id, fan: user_id },
    post,
    user_id !== actor.user.id,
    kind,
    null,
    price,
  );
  return {
    seal: await seal(
      key,
      peers.map((p) => p.public),
      ctx,
      { body, files },
    ),
  };
}
export async function clear(
  h: Harness,
  client: Client,
  talk: string,
  m: { seal: string; sender: PublicPart; id: string; from_creator: boolean },
  reactionTo?: string,
  paid = false,
) {
  const { creator_id, user_id } = await h.db.conversations.findUniqueOrThrow({ where: { id: talk } });
  const ctx = directContext(
    { creator: creator_id, fan: user_id },
    reactionTo ?? m.id,
    m.from_creator,
    reactionTo ? 'reaction' : paid ? 'paid' : 'message',
  );
  return (await openSeal(keys.get(client.user.id)!, m.sender, ctx, m.seal)).body;
}

export async function uploadPrivate(
  h: Harness,
  actor: Client,
  id: string,
  price?: { currency: string; amount_minor: number },
) {
  const file = new File(['pdf'], 'notizen.pdf', { type: 'application/pdf' });
  const { id: blob } = await h.db.inbox_blobs.create({
    data: { conversation_id: id, user_id: actor.user.id, bytes: file.size + 16 },
  });
  const { bytes, secret } = await sealFile('dm:' + id, blob, file);
  h.files.set('groups/sealed/' + blob, Buffer.from(bytes));
  const post = crypto.randomUUID();
  if (!price) return wire(h, actor, id, '', 'message', post, [secret]);
  const tag = price.currency + '-' + price.amount_minor;
  return {
    ...(await wire(h, actor, id, 'Anhang', 'offer', post, [], tag)),
    file_seal: (await wire(h, actor, id, '', 'files', post, [secret], tag)).seal,
    unlock_price: price,
  };
}

// Vor der Umstellung verschickte Medien müssen weiterhin abrufbar und bezahlbar sein.
export async function legacyMedia(
  h: Harness,
  id: string,
  from: Client,
  mediaIds: string[],
  price?: { currency: string; amount_minor: number },
  body: string | null = null,
) {
  const conversation = await h.db.conversations.findUniqueOrThrow({ where: { id } });
  const fan = conversation.user_id === from.user.id;
  const preparing = await requireMessageFiles(
    h.db,
    fan ? { uploaded_by: from.user.id } : { creator_id: conversation.creator_id },
    mediaIds,
  );
  return addMessage(h.db, {
    conversation,
    side: fan ? 'fan' : 'creator',
    userId: from.user.id,
    body,
    mediaIds,
    price,
    preparing,
  });
}
