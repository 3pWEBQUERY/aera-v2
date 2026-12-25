import type { PageLocale } from '@aera/core/translation';
import { spawn } from 'node:child_process';

/** Vorlesen darf den Alert nicht aufhalten. */
const TIMEOUT_MS = 5000;
const VOICES = { de: 'de', en: 'en-gb', es: 'es', fr: 'fr-fr', it: 'it', nl: 'nl', pt: 'pt-br' };
const HEADER_BYTES = 44;

/**
 * Liest einen Text mit espeak-ng als WAV vor (SW-3). Null heisst: Es ist auf diesem Rechner nicht eingerichtet oder
 * antwortet nicht. Die Quelle nimmt dann die Stimme des Browsers, falls er eine hat.
 */
export const speak = (text: string, locale: PageLocale) =>
  new Promise<Buffer | null>((resolve) => {
    const parts: Buffer[] = [];
    // Der Text kommt über die Eingabe, sonst läse das Programm einen Bindestrich am Anfang als Option.
    const child = spawn('espeak-ng', ['-v', VOICES[locale], '-s', '155', '--stdin', '--stdout'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: TIMEOUT_MS,
    });
    child.on('error', () => resolve(null));
    child.stdin.on('error', () => {});
    child.stdout.on('data', (part: Buffer) => parts.push(part));
    child.on('close', (code) => {
      const wav = Buffer.concat(parts);
      if (code !== 0 || wav.length <= HEADER_BYTES) return resolve(null);
      // Beim Schreiben in die Ausgabe kennt das Programm die Länge noch nicht und trägt einen Platzhalter ein.
      wav.writeUInt32LE(wav.length - 8, 4);
      wav.writeUInt32LE(wav.length - HEADER_BYTES, 40);
      resolve(wav);
    });
    child.stdin.end(text);
  });
