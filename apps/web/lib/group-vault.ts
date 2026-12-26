import { restoreIdentity, serializeIdentity, type Identity, type PublicPart } from '@aera/core/group-seal';

// Eigener Speicher je Konto und Schlüsselgeneration. Kein privater Schlüssel in Cookies, URLs oder Server Actions.
async function store<T>(
  mode: IDBTransactionMode,
  action: (records: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('ovateo-private-chats', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('keys', mode);
      const req = action(tx.objectStore('keys'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
const slot = (owner: string, kid: string) => 'device:' + owner + ':' + kid;
export async function saveIdentity(owner: string, key: Identity) {
  const id = slot(owner, key.public.kid);
  const device = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) },
    device,
    await serializeIdentity(key),
  );
  await store('readwrite', (s) => s.put({ iv, device, data }, id));
}
export async function loadIdentity(owner: string, expected: PublicPart) {
  const id = slot(owner, expected.kid);
  const entry = await store('readonly', (s) => s.get(id));
  if (!entry) return null;
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: entry.iv, additionalData: new TextEncoder().encode(id) },
    entry.device,
    entry.data,
  );
  return restoreIdentity(new Uint8Array(bytes), expected);
}
export type Trust = { current: string[]; past: string[] };
export const loadTrust = async (slot: string): Promise<Trust> =>
  (await store('readonly', (s) => s.get(slot))) ?? { current: [], past: [] };
export const saveTrust = (slot: string, pins: Trust) => store('readwrite', (s) => s.put(pins, slot));
