import { restoreIdentity, serializeIdentity, type PublicPart } from '@aera/core/group-seal';
import { api } from './api';
import { loadIdentity, saveIdentity } from './group-vault';
import { prepareInbox, syncEvent } from './inbox-identity';

const purpose = 'ovateo.inbox.passkey.v1';
const utf8 = new TextEncoder();
export const prfRequest = () => ({ prf: { eval: { first: utf8.encode(purpose) } } });

/** Strip the entire client-only extension before the credential goes to the RP. */
export function takeInboxSecret(extensions: { prf?: { results?: { first?: unknown } } }) {
  const first = extensions.prf?.results?.first;
  delete extensions.prf;
  return first instanceof ArrayBuffer && first.byteLength === 32 ? first : undefined;
}

type Copy = { owner: string; credential: string; key: PublicPart | null; envelope: string | null };
const path = '/inbox/passkey';

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export async function syncPasskeyInbox(credential: string, secret: ArrayBuffer, owner?: string) {
  const material = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt']);
  let copy = await api<Copy>('GET', path);
  if (copy.credential !== credential || (owner && copy.owner !== owner)) throw Error('account');
  if (copy.key === null) {
    await prepareInbox(copy.owner, null);
    const current = await api<Copy>('GET', path);
    if (current.owner !== copy.owner || current.credential !== credential) throw Error('account');
    copy = current;
  }
  const { key, envelope } = copy;
  if (!key) return;
  const local = await loadIdentity(copy.owner, key);
  const additionalData = utf8.encode(JSON.stringify([purpose, copy.owner, key.kid, credential]));
  if (local && !envelope) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const box = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData },
      material,
      await serializeIdentity(local),
    );
    await api('PUT', path, {
      owner: copy.owner,
      credential,
      kid: key.kid,
      envelope: encode(new Uint8Array([...iv, ...new Uint8Array(box)])),
    });
  } else if (!local && envelope) {
    const box = Uint8Array.from(atob(envelope.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    );
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: box.slice(0, 12), additionalData },
      material,
      box.slice(12),
    );
    const identity = await restoreIdentity(new Uint8Array(plain), key);
    await saveIdentity(copy.owner, identity);
    window.dispatchEvent(new Event(syncEvent));
  }
}
