import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import type { Storage } from './storage';

/** Bucket im Arbeitsspeicher. Nur für Tests. */
export function createMemoryStorage() {
  const files = new Map<string, Buffer>();
  const storage: Storage = {
    uploadUrl: async ({ key }) => `https://bucket.example/${key}`,
    downloadUrl: async ({ key, download }) =>
      `https://bucket.example/${key}${download ? `?name=${encodeURIComponent(download)}` : ''}`,
    size: async (key) => files.get(key)?.length ?? null,
    async get(key) {
      const file = files.get(key);
      if (!file) throw new Error(`${key} fehlt`);
      return file;
    },
    getStream: async (key, end, start) => Readable.from([(await storage.get(key)).subarray(start, end)]),
    putStream: async (key, body) => void files.set(key, await buffer(body)),
    put: async (key, body) => void files.set(key, body),
    remove: async (keys) => keys.forEach((key) => files.delete(key)),
    removeFolder: async (prefix) =>
      [...files.keys()].forEach((key) => key.startsWith(prefix) && files.delete(key)),
    setUp: async () => {},
  };
  return { files, storage };
}
