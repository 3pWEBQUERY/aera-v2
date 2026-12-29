import { api } from './api';

/** Auch eine hängende Anfrage muss die Warteschlange wieder freigeben. */
export async function autosaveApi<T>(
  method: 'GET' | 'PATCH' | 'PUT',
  path: string,
  body?: object,
  headers?: Record<string, string>,
) {
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), 15_000);
  try {
    return await api<T>(method, path, body, headers, false, request.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** Nur vom Server bestätigte Änderungen dürfen aus dem Browser verschwinden. */
export interface Draft<T> {
  token: string;
  time: number;
  stage: string;
  version: string;
  value: T;
}

export const draftKey = (user: string, creator: string, document: string) =>
  'ovateo:draft:1:' + [user, creator, document].map(encodeURIComponent).join(':');

const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/** Auch bei gesperrtem oder vollem Browserspeicher bleibt die normale Sicherung im Speicher aktiv. */
export function draftStore<T>(key: string, temporary = false) {
  const storage = () => (temporary ? sessionStorage : localStorage);
  function read(): Draft<T> | null {
    try {
      const raw = storage().getItem(key);
      if (!raw) return null;
      let item;
      try {
        item = JSON.parse(raw);
      } catch {
        // Beschädigte Kopien wie abgelaufene Einträge entfernen.
      }
      if (
        item &&
        typeof item.token === 'string' &&
        item.token &&
        typeof item.version === 'string' &&
        typeof item.stage === 'string' &&
        Number.isFinite(item.time) &&
        item.time <= Date.now() &&
        Date.now() - item.time < MAX_AGE &&
        item.value &&
        typeof item.value === 'object'
      )
        return item;
      if (storage().getItem(key) === raw) storage().removeItem(key);
    } catch {
      // Speicher nicht verfügbar oder unlesbarer Inhalt.
    }
    return null;
  }
  function write(item: Draft<T> | null, expected?: string) {
    try {
      // Eine späte Antwort aus einem zweiten Fenster darf keine neuere Kopie entfernen.
      if (expected && read()?.token !== expected) return;
      if (item) storage().setItem(key, JSON.stringify(item));
      else storage().removeItem(key);
    } catch {
      // Der Schliessschutz bleibt auch ohne lokale Kopie bestehen.
    }
  }
  return { read, write };
}

export type SaveStatus = 'saved' | 'saving' | 'error';
export type Recovery = 'restore' | 'conflict' | null;
export interface SaveOptions<T> {
  key: string;
  stage: string;
  version: string;
  delay?: number;
  temporary?: boolean;
  /** Bei Wiederholungen auch dann prüfen, wenn der erste Versuch keine Antwort lieferte. */
  check?: (version: string) => Promise<string>;
  send: (value: T, version: string, isLatest: () => boolean) => Promise<string>;
}

export function createSaver<T>(key: string, temporary = false) {
  const store = draftStore<T>(key, temporary);
  let options: SaveOptions<T>;
  let version: string;
  let pending: Draft<T> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let retry = false;
  let fromDisk = false;
  let notify = () => {};
  let state: { status: SaveStatus; recovery: Recovery } = { status: 'saved', recovery: null };
  function update(status: SaveStatus, recovery: Recovery = state.recovery) {
    state = { status, recovery };
    notify();
  }
  function configure(next: SaveOptions<T>) {
    options = next;
    version ??= next.version;
  }
  function start(callback: () => void) {
    notify = callback;
    if (!pending) {
      const stored = store.read();
      // Ein Entwurf von vor der Freigabe gehört nicht auf die jetzt öffentliche Seite.
      if (stored && stored.stage !== options.stage) store.write(null, stored.token);
      else if (stored) {
        pending = stored;
        fromDisk = true;
        retry = true;
        update('error', stored.version === version ? 'restore' : 'conflict');
      }
    }
    return () => {
      notify = () => {};
      clearTimeout(timer);
      if (state.status === 'saving') void settle().catch(() => {});
    };
  }

  async function flush() {
    while (pending) {
      const sent = pending;
      update('saving');
      try {
        if (
          sent.stage !== options.stage ||
          (retry && options.check && (await options.check(sent.version)) !== sent.version) ||
          (fromDisk && store.read()?.token !== sent.token)
        )
          throw new Error('page_changed');
        version = await options.send(sent.value, sent.version, () => pending === sent);
        retry = false;
        fromDisk = false;
        if (pending === sent) {
          pending = null;
          store.write(null, sent.token);
        } else {
          // Während der Anfrage kam eine weitere Eingabe. Sie beruht jetzt auf der bestätigten Version.
          pending.version = version;
          store.write(pending, pending.token);
        }
      } catch (error) {
        clearTimeout(timer);
        retry = true;
        const conflict =
          error instanceof Error &&
          ['page_changed', 'onboarding_completed', 'workspace_changed'].includes(error.message);
        update('error', conflict ? 'conflict' : state.recovery);
        throw error;
      }
    }
    update('saved', null);
  }

  function settle(restore = false) {
    clearTimeout(timer);
    if (state.recovery === 'conflict' || (state.recovery && !restore))
      return Promise.reject(new Error('page_changed'));
    if (!running && pending)
      running = flush().finally(() => {
        running = null;
      });
    return running ?? Promise.resolve();
  }

  function later(value: T) {
    // Nach Escape ersetzt eine neue Eingabe die zurückgestellte Browserkopie.
    // Bei einem laufenden Konflikt bleibt die Bearbeitung lokal, bis er aufgelöst ist.
    const conflict = state.recovery === 'conflict' && !fromDisk;
    fromDisk = false;
    pending = {
      token: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      time: Date.now(),
      stage: options.stage,
      version,
      value,
    };
    store.write(pending);
    if (conflict) return update('error', 'conflict');
    update('saving', null);
    clearTimeout(timer);
    timer = setTimeout(() => void settle().catch(() => {}), options.delay ?? 400);
  }
  function discard() {
    if (running || !pending) return;
    clearTimeout(timer);
    store.write(null, pending.token);
    pending = null;
    retry = false;
    fromDisk = false;
    update('saved', null);
  }
  return {
    configure,
    start,
    later,
    settle,
    discard,
    snapshot: () => state,
    draft: () => pending,
    adopt: (next: string) => {
      if (!pending) version = next;
    },
    changedElsewhere: () => {
      retry = true;
    },
    dirty: () => !!pending && (!fromDisk || state.status === 'saving'),
  };
}
