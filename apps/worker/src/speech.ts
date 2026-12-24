import { fileURLToPath } from 'node:url';
import { wordsSchema, type Word } from '@aera/core/highlights';
import { z } from 'zod';
import { run, type VideoTools } from './video';

const part = z.object({ done_ms: z.number(), words: wordsSchema });

/** Schreibt mit, was in einer Tondatei gesprochen wird. */
export type Transcribe = (
  sound: string,
  tools: Pick<VideoTools, 'signal' | 'turns' | 'threads'>,
  /** Nach jedem Stück: bis wohin es reicht und die Wörter darin. */
  onPart: (doneMs: number, words: Word[]) => void,
) => Promise<void>;

/**
 * Spracherkennung auf dem eigenen Server (Parakeet, 25 Sprachen Europas). Der Ton verlässt ihn nicht. `program` ist sonst
 * transcribe.js neben diesem Programm; die Browser-Tests setzen eine Nachbildung ein.
 */
export function createTranscribe(model: string, program?: string): Transcribe {
  const own = new URL(
    import.meta.url.endsWith('.ts') ? './transcribe.ts' : './transcribe.js',
    import.meta.url,
  );
  return async (sound, tools, onPart) => {
    let rest = '';
    const args = [program ?? fileURLToPath(own), model, sound, String(tools.threads)];
    // Beim Entwickeln läuft der Worker mit tsx; ein Kind erbt das nur auf diesem Weg.
    await run(process.execPath, [...process.execArgv, ...args], tools, (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop()!;
      for (const line of lines) {
        const { done_ms, words } = part.parse(JSON.parse(line));
        onPart(done_ms, words);
      }
    });
  };
}
