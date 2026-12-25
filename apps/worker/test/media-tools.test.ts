import { HIGHLIGHTS_READY_KEY } from '@aera/core/highlights';
import { expect, it, vi } from 'vitest';
import { announceHighlights, missingFilters } from '../src/media-tools';

it('hat alle ffmpeg-Filter für Highlights und HDR', () => {
  expect(missingFilters(), 'ffmpeg mit libass und libzimg installieren').toEqual([]);
});

it('erneuert die Bereitschaft nur solange der Worker läuft und erholt sich nach Redis-Fehlern', async () => {
  vi.useFakeTimers();
  try {
    const stop = new AbortController();
    const set = vi.fn().mockResolvedValue('OK');
    const report = vi.fn();
    await announceHighlights({ set }, stop.signal, report);
    expect(set).toHaveBeenCalledWith(HIGHLIGHTS_READY_KEY, '1', 'EX', 45);
    set.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(report).toHaveBeenCalledOnce();
    expect(set).toHaveBeenCalledTimes(3);
    stop.abort();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(set).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});
