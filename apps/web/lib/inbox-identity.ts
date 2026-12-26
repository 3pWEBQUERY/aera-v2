import { newIdentity, registration, type PublicPart } from '@aera/core/group-seal';
import { api, ApiError } from './api';
import { loadIdentity, saveIdentity } from './group-vault';

export const syncEvent = 'ovateo-inbox-synced';
export const inboxAccount = () => api<{ owner: string; key: PublicPart | null }>('GET', '/inbox/key');

const preparing = new Map<string, Promise<void>>();

/** Share registration between the navigation, mailbox and first contact. Never cache private keys. */
export function prepareInbox(owner: string, key: PublicPart | null, group = 'dm:'): Promise<void> {
  const slot = owner + '/' + (key?.kid ?? '');
  const pending = preparing.get(slot);
  if (pending) return pending;
  const run = () => prepare(owner, key, group);
  // Tabs on the same origin share IndexedDB. The server also serializes writes across devices.
  const job = (navigator.locks ? navigator.locks.request('ovateo-inbox:' + owner, run) : run()).finally(() =>
    preparing.delete(slot),
  );
  preparing.set(slot, job);
  return job;
}

async function prepare(owner: string, key: PublicPart | null, group: string): Promise<void> {
  if (!owner || !window.isSecureContext || !crypto.subtle) throw Error('identity');
  if (key) {
    if (await loadIdentity(owner, key)) return;
    const setup = await api<{ owner: string; eligible: string | null }>('GET', '/inbox/setup');
    if (setup.owner !== owner) throw Error('account');
    if (setup.eligible !== key.kid) return;
    // A device transfer or restore may have finished while we awaited the server.
    if (await loadIdentity(owner, key)) return;
  } else {
    // Another tab may have registered the first identity while this tab waited for its lock.
    const current = await inboxAccount();
    if (current.owner !== owner) throw Error('account');
    if (current.key !== null) return;
  }

  const fresh = await newIdentity();
  // Persist before publishing so a lost response cannot leave us without the registered key.
  await saveIdentity(owner, fresh);
  const path = key
    ? '/inbox/setup'
    : group.startsWith('dm:')
      ? '/inbox/key'
      : '/inbox/groups/' + group + '/key';
  const proof = await registration(fresh, owner, key?.kid ?? null);
  try {
    await api('PUT', path, proof);
  } catch (error) {
    // Another device or the first conversation won the race. Never retry via the manual reset route.
    if (!(error instanceof ApiError && error.status === 409)) throw error;
  }
  window.dispatchEvent(new Event(syncEvent));
}
