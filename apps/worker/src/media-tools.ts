import { execFileSync } from 'node:child_process';
import { HIGHLIGHTS_READY_KEY } from '@aera/core/highlights';
import type { Redis } from 'ioredis';

/** Ohne ass funktionieren Clips nicht, ohne zscale und tonemap fehlen die HDR-Farben. */
export function missingFilters() {
  const filters = execFileSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 10_000 });
  const names = new Set(filters.split('\n').map((line) => line.trim().split(/\s+/)[1]));
  return ['ass', 'zscale', 'tonemap'].filter((filter) => !names.has(filter));
}

/** Ein ausgefallener Worker darf Highlights nicht dauerhaft als verfügbar melden.
 * Andere Worker können denselben Schlüssel weiter erneuern. */
export async function announceHighlights(
  redis: Pick<Redis, 'set'>,
  signal: AbortSignal,
  report: (error: unknown) => void,
) {
  const renew = () => redis.set(HIGHLIGHTS_READY_KEY, '1', 'EX', 45);
  await renew();
  if (signal.aborted) return;
  const timer = setInterval(() => void renew().catch(report), 15_000);
  timer.unref();
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
}
