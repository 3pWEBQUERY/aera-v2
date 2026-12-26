import {
  base64url,
  CompactSign,
  compactVerify,
  GeneralEncrypt,
  flattenedDecrypt,
  CompactEncrypt,
  compactDecrypt,
  decodeProtectedHeader,
} from 'jose';
import { z } from 'zod';
import { ATTACHMENTS_MAX, FAN_FILE_MAX_BYTES, MESSAGE_MAX, MESSAGE_REACTIONS } from './inbox';

const utf8 = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const pack = (x: unknown) => utf8.encode(JSON.stringify(x));
const unpack = (x: Uint8Array): unknown => JSON.parse(decoder.decode(x));
const b64 = base64url.encode,
  raw = (s: string) => new Uint8Array(base64url.decode(s));
const curve = 'P-256';
const ecdh = { name: 'ECDH', namedCurve: curve },
  ecdsa = { name: 'ECDSA', namedCurve: curve };
const wrap = 'ECDH-ES+A256KW',
  enc = 'A256GCM',
  sig = 'ES256';
const wireType = 'ovateo.group.v1';
const binary = z.string().regex(/^[A-Za-z0-9_-]+$/);
export const kid = binary.length(43);
export const publicPart = z.strictObject({ kid, enc: binary.length(87), sign: binary.length(87) });
export type PublicPart = z.infer<typeof publicPart>;
export interface Peer extends PublicPart {
  admin: boolean;
  me: boolean;
  name: string | null;
  start: number;
}
export type Directory = { peers: Peer[]; waiting: number };
export type Identity = Awaited<ReturnType<typeof newIdentity>>;
const keyId = async (encryption: string, signing: string) =>
  b64(new Uint8Array(await crypto.subtle.digest('SHA-256', pack([wireType, encryption, signing]))));
export async function checkKey(value: PublicPart) {
  const p = publicPart.parse({ kid: value.kid, enc: value.enc, sign: value.sign });
  if (p.kid !== (await keyId(p.enc, p.sign)) || p.enc === p.sign) throw Error('identity');
  return {
    enc: await crypto.subtle.importKey('raw', raw(p.enc), ecdh, true, []),
    sign: await crypto.subtle.importKey('raw', raw(p.sign), ecdsa, false, ['verify']),
  };
}

export async function newIdentity() {
  const e = await crypto.subtle.generateKey(ecdh, true, ['deriveBits']);
  const s = await crypto.subtle.generateKey(ecdsa, true, ['sign', 'verify']);
  const encryption = b64(new Uint8Array(await crypto.subtle.exportKey('raw', e.publicKey)));
  const signing = b64(new Uint8Array(await crypto.subtle.exportKey('raw', s.publicKey)));
  return {
    public: { kid: await keyId(encryption, signing), enc: encryption, sign: signing },
    enc: e.privateKey,
    sign: s.privateKey,
  };
}
const signPayload = async (identity: Identity, payload: unknown, typ: string) =>
  new CompactSign(pack(payload))
    .setProtectedHeader({ alg: sig, typ, kid: identity.public.kid })
    .sign(identity.sign);
async function verifyPayload(value: string, sender: PublicPart, typ: string) {
  const { payload, protectedHeader: h } = await compactVerify(value, (await checkKey(sender)).sign, {
    algorithms: [sig],
  });
  if (h.typ !== typ || h.kid !== sender.kid) throw Error('signer');
  return unpack(payload);
}
export const registration = async (identity: Identity, owner: string, previous: string | null) => ({
  owner,
  previous,
  key: identity.public,
  proof: await signPayload(identity, [owner, previous, identity.public.kid], wireType + '.register'),
});
export async function verifyRegistration({
  owner,
  previous,
  key,
  proof,
}: Awaited<ReturnType<typeof registration>>) {
  const claim = await verifyPayload(proof, key, wireType + '.register');
  if (JSON.stringify(claim) !== JSON.stringify([owner, previous, key.kid])) throw Error('registration');
}

const fileSchema = z.strictObject({
  id: z.uuid(),
  key: binary.length(43),
  iv: binary.length(16),
  name: z.string().min(1).max(200),
  type: z.string().max(100),
  bytes: z.number().int().positive().max(FAN_FILE_MAX_BYTES),
});
export type SecretFile = z.infer<typeof fileSchema>;
const content = z.strictObject({
  body: z.string().max(MESSAGE_MAX),
  files: z.array(fileSchema).max(ATTACHMENTS_MAX),
});
export type Content = z.infer<typeof content>;
const ephemeral = z.strictObject({
  kty: z.literal('EC'),
  crv: z.literal(curve),
  x: binary.length(43),
  y: binary.length(43),
});
const direct = z.strictObject({
  fan: z.uuid(),
  kind: z.enum(['message', 'paid', 'offer', 'files', 'reaction']),
  reply: z.uuid().nullable(),
  price: z.string().max(24).nullable(),
});
export type Direct = z.infer<typeof direct>;
export type DirectDirectory = Directory & { owner: string; creator: string; fan: string; admin: boolean };
export const directContext = (
  room: Pick<DirectDirectory, 'creator' | 'fan'>,
  post: string,
  creator: boolean,
  kind: Direct['kind'],
  reply: string | null = null,
  price: string | null = null,
): Binding => ({
  group: room.creator,
  post,
  creator,
  revision: 0,
  reply: null,
  action: kind === 'reaction' ? 'reaction' : 'post',
  direct: { fan: room.fan, kind, reply, price },
});
const header = z.strictObject({
  direct: direct.optional(),
  epk: ephemeral.optional(),
  enc: z.literal(enc),
  typ: z.literal(wireType),
  group: z.uuid(),
  post: z.uuid(),
  sender: kid,
  creator: z.boolean(),
  revision: z.number().int().nonnegative(),
  reply: z.number().int().positive().nullable(),
  action: z.enum(['post', 'reaction']),
  files: z.array(z.uuid()).max(ATTACHMENTS_MAX),
});
export type Binding = Pick<
  z.infer<typeof header>,
  'group' | 'post' | 'creator' | 'revision' | 'reply' | 'action' | 'direct'
>;
const recipient = z.strictObject({
  encrypted_key: binary.length(54),
  header: z.strictObject({ kid, alg: z.literal(wrap), epk: ephemeral.optional() }),
});
const envelope = z.strictObject({
  protected: binary.max(2400),
  iv: binary.length(16),
  ciphertext: binary.max(36000),
  tag: binary.length(22),
  recipients: z.array(recipient).min(1).max(256),
});
export const sealed = z
  .string()
  .max(160000)
  .regex(/^[\w-]+\.[\w-]+\.[\w-]+$/);
export async function seal(identity: Identity, peers: PublicPart[], binding: Binding, plain: Content) {
  const payload = content.parse(plain);
  if (!payload.body.trim() && !payload.files.length && binding.direct?.kind !== 'offer') throw Error('empty');
  if (binding.action === 'reaction') z.enum(MESSAGE_REACTIONS).parse(payload.body);
  const h = header.parse({
    ...binding,
    enc,
    typ: wireType,
    sender: identity.public.kid,
    files: payload.files.map((f) => f.id),
  });
  const builder = new GeneralEncrypt(pack(payload)).setProtectedHeader(h);
  for (const peer of peers)
    builder.addRecipient((await checkKey(peer)).enc).setUnprotectedHeader({ alg: wrap, kid: peer.kid });
  // Die äussere Signatur deckt auch sämtliche Empfänger und den verschlüsselten Inhalt ab.
  return signPayload(identity, await builder.encrypt(), wireType);
}
export async function verifySeal(value: string, signer: PublicPart) {
  const jwe = envelope.parse(await verifyPayload(sealed.parse(value), signer, wireType));
  const h = header.parse(unpack(raw(jwe.protected)));
  if (jwe.recipients.some((r) => !!r.header.epk === !!h.epk) || (jwe.recipients.length > 1 && h.epk))
    throw Error('epk');
  const recipients = jwe.recipients.map((r) => r.header.kid);
  if (
    h.sender !== signer.kid ||
    !recipients.includes(signer.kid) ||
    new Set(recipients).size !== recipients.length ||
    new Set(h.files).size !== h.files.length
  )
    throw Error('recipients');
  return { h, recipients, jwe };
}
export async function openSeal(identity: Identity, signer: PublicPart, binding: Binding, value: string) {
  const { h, jwe, recipients } = await verifySeal(value, signer);
  if (
    h.group !== binding.group ||
    h.post !== binding.post ||
    h.creator !== binding.creator ||
    h.action !== binding.action ||
    h.revision !== binding.revision ||
    h.reply !== binding.reply ||
    JSON.stringify(h.direct) !== JSON.stringify(binding.direct)
  )
    throw Error('context');
  const recipient = jwe.recipients.find((r) => r.header.kid === identity.public.kid);
  if (!recipient) throw Error('recipient');
  const { plaintext } = await flattenedDecrypt(
    { protected: jwe.protected, ciphertext: jwe.ciphertext, iv: jwe.iv, tag: jwe.tag, ...recipient },
    identity.enc,
    { keyManagementAlgorithms: [wrap], contentEncryptionAlgorithms: [enc] },
  );
  const plain = content.parse(unpack(plaintext));
  if (JSON.stringify(plain.files.map((f) => f.id)) !== JSON.stringify(h.files)) throw Error('attachments');
  if (h.action === 'reaction') z.enum(MESSAGE_REACTIONS).parse(plain.body);
  return { ...plain, recipients };
}

// Jeder Anhang hat einen eigenen Zufallsschlüssel. Nur die versiegelte Nachricht enthält ihn und den Dateinamen.
export async function sealFile(group: string, id: string, file: File) {
  const key = crypto.getRandomValues(new Uint8Array(32)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const secret = fileSchema.parse({
    id,
    key: b64(key),
    iv: b64(iv),
    name: file.name,
    type: file.type,
    bytes: file.size,
  });
  const material = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const bytes = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: pack([wireType, group, id]) },
    material,
    await file.arrayBuffer(),
  );
  return { secret, bytes };
}
export async function openFile(group: string, file: SecretFile, bytes: ArrayBuffer) {
  if (bytes.byteLength !== file.bytes + 16) throw Error('size');
  const material = await crypto.subtle.importKey('raw', raw(file.key), 'AES-GCM', false, ['decrypt']);
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: raw(file.iv), additionalData: pack([wireType, group, file.id]) },
    material,
    bytes,
  );
}

const backupAlg = 'PBES2-HS512+A256KW';
const rounds = 220000;
export async function serializeIdentity(identity: Identity) {
  return pack({
    public: identity.public,
    enc: await crypto.subtle.exportKey('jwk', identity.enc),
    sign: await crypto.subtle.exportKey('jwk', identity.sign),
  });
}
export async function restoreIdentity(data: Uint8Array, expected: PublicPart) {
  const keys = z
    .strictObject({
      public: publicPart,
      enc: z.record(z.string(), z.unknown()),
      sign: z.record(z.string(), z.unknown()),
    })
    .parse(unpack(data));
  if (keys.public.kid !== expected.kid) throw Error('wrong key');
  await checkKey(expected);
  const read = async (entry: { x?: string; y?: string }, kind: 'enc' | 'sign') => {
    const point = raw(expected[kind]);
    if (entry.x !== b64(point.slice(1, 33)) || entry.y !== b64(point.slice(33))) throw Error('key');
    return crypto.subtle.importKey('jwk', entry, kind === 'sign' ? ecdsa : ecdh, true, [
      kind === 'sign' ? 'sign' : 'deriveBits',
    ]);
  };
  return { public: expected, enc: await read(keys.enc, 'enc'), sign: await read(keys.sign, 'sign') };
}
export async function backupIdentity(identity: Identity, password: string) {
  if (password.length < 14) throw Error('password');
  return new CompactEncrypt(await serializeIdentity(identity))
    .setProtectedHeader({ typ: wireType + '.backup', alg: backupAlg, enc })
    .setKeyManagementParameters({ p2c: rounds })
    .encrypt(utf8.encode(password));
}
export async function importIdentity(backup: string, password: string, expected: PublicPart) {
  const h = decodeProtectedHeader(backup);
  if (h.typ !== wireType + '.backup' || h.p2c !== rounds) throw Error('backup');
  const { plaintext } = await compactDecrypt(backup, utf8.encode(password), {
    maxPBES2Count: rounds,
    keyManagementAlgorithms: [backupAlg],
    contentEncryptionAlgorithms: [enc],
  });
  return restoreIdentity(plaintext, expected);
}

const syncType = 'ovateo.inbox.sync.v1';
const syncClaim = z.strictObject({
  owner: z.uuid(),
  request: z.uuid(),
  target: kid,
  box: z
    .string()
    .max(4096)
    .regex(/^[\w-]+(?:\.[\w-]+){4}$/),
});
export type InboxPairing = { owner: string; id: string; target: PublicPart };

/** Derived from the temporary device keys on both screens, never supplied by the relay. */
export async function pairingCode(target: PublicPart) {
  await checkKey(target);
  const hex = Array.from(raw(target.kid).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0'));
  return hex.join('').toUpperCase().match(/.{4}/g)!.join(' ');
}

export async function sendIdentity(identity: Identity, { owner, id, target }: InboxPairing) {
  const box = await new CompactEncrypt(await serializeIdentity(identity))
    .setProtectedHeader({ alg: wrap, enc, typ: syncType, kid: target.kid })
    .encrypt((await checkKey(target)).enc);
  return signPayload(identity, { owner, request: id, target: target.kid, box }, syncType);
}

export async function verifyTransfer(wire: string, sender: PublicPart, { owner, id, target }: InboxPairing) {
  const claim = syncClaim.parse(await verifyPayload(wire, sender, syncType));
  const h = decodeProtectedHeader(claim.box);
  if (
    claim.owner !== owner ||
    claim.request !== id ||
    claim.target !== target.kid ||
    h.typ !== syncType ||
    h.kid !== target.kid ||
    h.alg !== wrap ||
    h.enc !== enc
  )
    throw Error('pairing');
  ephemeral.parse(h.epk);
  return claim.box;
}

export async function receiveIdentity(
  device: Identity,
  sender: PublicPart,
  owner: string,
  id: string,
  wire: string,
) {
  const box = await verifyTransfer(wire, sender, { owner, id, target: device.public });
  const { plaintext } = await compactDecrypt(box, device.enc, {
    keyManagementAlgorithms: [wrap],
    contentEncryptionAlgorithms: [enc],
  });
  return restoreIdentity(plaintext, sender);
}
