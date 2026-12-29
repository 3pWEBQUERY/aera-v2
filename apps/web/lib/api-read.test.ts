import { afterEach, expect, it, vi } from 'vitest';
import { readApi } from './api-read';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('wiederholt vorübergehende Ausfälle innerhalb desselben Zeitbudgets', async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  const read = readApi('https://api.test', {}, false);
  await vi.advanceTimersByTimeAsync(1000);
  await expect(read).resolves.toEqual({ status: 200, data: { ok: true } });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[0]![1].signal).toBe(fetch.mock.calls[2]![1].signal);
});

it.each([401, 403, 404, 429, 500])('wiederholt Status %i nicht', async (status) => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal('fetch', fetch);
  await expect(readApi('https://api.test', {}, false)).resolves.toEqual({ status });
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([true, false])('bricht auch nach Empfang der Kopfzeilen ab (optional %s)', async (optional) => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
  const json = vi.fn(
    () =>
      new Promise((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason)),
      ),
  );
  const fetch = vi.fn().mockResolvedValue({ ok: true, json });
  vi.stubGlobal('fetch', fetch);
  const read = readApi('https://api.test', {}, optional);
  await vi.waitFor(() => expect(json).toHaveBeenCalledOnce());
  expect(timeout).toHaveBeenCalledWith(optional ? 1500 : 15000);
  expect(fetch.mock.calls[0]![1].signal).toBe(controller.signal);
  controller.abort(new Error('abgebrochen'));
  await expect(read).rejects.toThrow('abgebrochen');
  expect(fetch).toHaveBeenCalledOnce();
});

it('wartet bei einem optionalen Modul nicht auf einen erneuten Versuch', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 502 }));
  vi.stubGlobal('fetch', fetch);
  await expect(readApi('https://api.test', {}, true)).resolves.toEqual({ status: 502 });
  expect(fetch).toHaveBeenCalledOnce();
});
