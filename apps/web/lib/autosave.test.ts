import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autosaveApi, createSaver, draftKey, draftStore, type SaveOptions } from './autosave';

type Change = { text: string };
const key = draftKey('anna', 'atelier', 'seo');
const store = draftStore<Change>(key);
function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (id: string) => map.get(id) ?? null,
    setItem: (id: string, value: string) => map.set(id, value),
    removeItem: (id: string) => map.delete(id),
  };
}
function editor(config: Partial<SaveOptions<Change>> = {}) {
  const options: SaveOptions<Change> = {
    key,
    stage: 'draft',
    version: 'v1',
    send: async () => 'v2',
    ...config,
  };
  const saver = createSaver<Change>(options.key, options.temporary);
  saver.configure(options);
  const close = saver.start(() => {});
  return { ...saver, close };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', memory());
  vi.stubGlobal('sessionStorage', memory());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Automatische Sicherung', () => {
  it('behält auch laufende Anfragen und reiht die neueste Eingabe mit der bestätigten Version dahinter ein', async () => {
    let finish!: (value: string) => void;
    const first = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const send = vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce('v3');
    const saver = editor({ send });
    saver.later({ text: 'eins' });
    const done = saver.settle();
    expect(saver.dirty()).toBe(true);
    expect(store.read()?.value.text).toBe('eins');
    saver.later({ text: 'zwei' });
    saver.later({ text: 'drei' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![2]()).toBe(false);
    finish('v2');
    await done;
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith({ text: 'drei' }, 'v2', expect.any(Function));
    expect(saver.dirty()).toBe(false);
    expect(store.read()).toBeNull();
  });

  it('bewahrt bei Netzfehlern die letzte Eingabe und schreibt sie nach einem Neustart nur auf Wunsch', async () => {
    const old = editor({
      send: async () => {
        throw new Error('offline');
      },
    });
    old.later({ text: 'Nur im Browser' });
    await expect(old.settle()).rejects.toThrow('offline');
    old.close();
    const send = vi.fn().mockResolvedValue('v2');
    const fresh = editor({ send, check: async () => 'v1' });
    expect(fresh.snapshot().recovery).toBe('restore');
    await expect(fresh.settle()).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    await fresh.settle(true);
    expect(send).toHaveBeenCalledWith({ text: 'Nur im Browser' }, 'v1', expect.any(Function));
    expect(store.read()).toBeNull();
  });

  it('prüft unmittelbar vor dem Wiederherstellen erneut und blockiert stilles Überschreiben', async () => {
    editor().later({ text: 'lokal' });
    const send = vi.fn();
    const fresh = editor({ send, check: async () => 'v2' });
    await expect(fresh.settle(true)).rejects.toThrow('page_changed');
    expect(fresh.snapshot().recovery).toBe('conflict');
    expect(send).not.toHaveBeenCalled();
    expect(store.read()?.value.text).toBe('lokal');
    fresh.discard();
    expect(store.read()).toBeNull();
  });

  it('lässt nach einem Serverkonflikt auch beim Schliessen den lokalen Stand unangetastet', async () => {
    const send = vi.fn().mockRejectedValue(new Error('page_changed'));
    const saver = editor({ send });
    saver.later({ text: 'mein Text' });
    await expect(saver.settle()).rejects.toThrow('page_changed');
    expect(saver.snapshot().recovery).toBe('conflict');
    saver.close();
    const fresh = editor({ version: 'v2', send });
    await expect(fresh.settle(true)).rejects.toThrow('page_changed');
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.read()?.value.text).toBe('mein Text');
  });

  it('entfernt bei einer verspäteten Antwort keinen neueren Entwurf eines anderen Fensters', async () => {
    const first = editor();
    const second = editor();
    first.later({ text: 'alt' });
    const done = first.settle();
    second.later({ text: 'neu' });
    await done;
    expect(store.read()?.value.text).toBe('neu');
  });

  it('spielt eine in einem anderen Fenster bereits erledigte Kopie nicht erneut ein', async () => {
    const author = editor();
    author.later({ text: 'gemeinsam' });
    const send = vi.fn();
    const second = editor({ send });
    await author.settle();
    await expect(second.settle(true)).rejects.toThrow('page_changed');
    expect(send).not.toHaveBeenCalled();
  });

  it('prüft vor der nächsten Änderung, wenn ein anderes Fenster dasselbe Dokument bearbeitet hat', async () => {
    const send = vi.fn();
    const saver = editor({ send, check: async () => 'v2' });
    saver.changedElsewhere();
    saver.later({ text: 'im alten Fenster' });
    await expect(saver.settle()).rejects.toThrow('page_changed');
    expect(send).not.toHaveBeenCalled();
    saver.later({ text: 'weitere Korrektur' });
    expect(store.read()?.value.text).toBe('weitere Korrektur');
    expect(saver.snapshot().recovery).toBe('conflict');
  });

  it('trennt Benutzer, Arbeitsbereich und Dokument und reaktiviert nach der Veröffentlichung keinen alten Stand', () => {
    editor().later({ text: 'privat' });
    for (const other of [
      draftKey('bea', 'atelier', 'seo'),
      draftKey('anna', 'studio', 'seo'),
      draftKey('anna', 'atelier', 'profil'),
    ]) {
      expect(editor({ key: other }).snapshot().recovery).toBeNull();
    }
    expect(store.read()?.value.text).toBe('privat');
    expect(editor({ stage: 'published' }).snapshot().recovery).toBeNull();
    expect(store.read()).toBeNull();
  });

  it('speichert sensible Inhalte nur im Tab und ignoriert beschädigte oder abgelaufene Kopien', () => {
    editor({ temporary: true }).later({ text: 'Code' });
    expect(store.read()).toBeNull();
    expect(draftStore<Change>(key, true).read()?.value.text).toBe('Code');
    localStorage.setItem(key, '{');
    expect(store.read()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    editor().later({ text: 'gestern' });
    vi.setSystemTime(Date.now() + 8 * 86400000);
    expect(store.read()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('bricht eine hängende Anfrage ab und erlaubt danach einen erneuten Versuch', async () => {
    vi.stubGlobal('document', { cookie: '' });
    const fetch = vi
      .fn()
      .mockImplementationOnce(
        (_url, { signal }: { signal: AbortSignal }) =>
          new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
          }),
      )
      .mockResolvedValueOnce(Response.json('v2'));
    vi.stubGlobal('fetch', fetch);
    const saver = editor({ send: (value) => autosaveApi<string>('PATCH', '/pages/home', value) });
    saver.later({ text: 'weiter tippen' });
    const failed = expect(saver.settle()).rejects.toThrow('offline');
    await vi.advanceTimersByTimeAsync(15_000);
    await failed;
    expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(saver.snapshot().status).toBe('error');
    expect(store.read()?.value.text).toBe('weiter tippen');
    await saver.settle();
    expect(saver.snapshot().status).toBe('saved');
    expect(store.read()).toBeNull();
  });

  it('speichert trotz gesperrtem Browserspeicher regulär auf dem Server', async () => {
    vi.stubGlobal('localStorage', null);
    const send = vi.fn().mockResolvedValue('v2');
    const saver = editor({ send });
    saver.later({ text: 'nur im Arbeitsspeicher' });
    expect(saver.dirty()).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(send).toHaveBeenCalledTimes(1);
    expect(saver.snapshot().status).toBe('saved');
  });
});
