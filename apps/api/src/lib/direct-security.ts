import { verifySeal, type Direct, type DirectDirectory } from '@aera/core/group-seal';
import type { creators, DbLike } from '@aera/db';
import { changed, invalid, recipientKeys } from './group-security';

export async function directDirectory(
  db: DbLike,
  creator: creators,
  fan: string,
  actor: string,
  lock = false,
): Promise<DirectDirectory> {
  if (fan === creator.owner_user_id) throw changed();
  const keys = await recipientKeys(
    db,
    { creator, participants: [{ user_id: fan, start_seq: 1 }] },
    actor,
    lock,
    fan,
  );
  return { ...keys, creator: creator.id, fan, owner: actor, admin: actor !== fan };
}

export async function verifyDirect(
  db: DbLike,
  creator: creators,
  fan: string,
  actor: string,
  seal: string,
  kind: Direct['kind'],
  options: { post?: string; reply?: string; price?: { currency: string; amount_minor: number } } = {},
) {
  const room = await directDirectory(db, creator, fan, actor, true);
  const sender = room.peers.find((p) => p.me);
  if (!sender || room.waiting || room.admin !== sender.admin) throw changed();
  const { h, recipients } = await verifySeal(seal, sender).catch(() => {
    throw invalid();
  });
  const { post, price, reply } = options;
  if (
    !h.direct ||
    h.group !== creator.id ||
    h.direct.fan !== fan ||
    h.direct.kind !== kind ||
    h.creator !== room.admin ||
    h.action !== (kind === 'reaction' ? 'reaction' : 'post') ||
    h.revision !== 0 ||
    h.reply !== null ||
    h.direct.reply !== (reply ?? null) ||
    h.direct.price !== (price ? price.currency + '-' + price.amount_minor : null) ||
    (post && post !== h.post) ||
    (kind !== 'message' && kind !== 'files' && h.files.length) ||
    (kind === 'files' && !h.files.length)
  )
    throw invalid();
  if (room.peers.length !== recipients.length || room.peers.some((p) => !recipients.includes(p.kid)))
    throw changed();
  if (!post && (await db.messages.count({ where: { id: h.post } }))) throw changed();
  return { id: h.post, seal, key_id: h.sender, files: h.files };
}
