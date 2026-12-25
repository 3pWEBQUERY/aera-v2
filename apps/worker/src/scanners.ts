import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect } from 'node:net';
import type { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { z } from 'zod';
import type { Env } from './env';

/** Der Dienst antwortet nicht oder lässt uns nicht hinein. Das sagt nichts über die Datei, sie kommt später nochmals dran. */
export class ScannerUnavailable extends Error {}

export interface Finding {
  result: 'clean' | 'flagged' | 'error';
  labels: string[];
}
export interface Scanners {
  /** Sucht Schadprogramme mit ClamAV auf dem eigenen Server. */
  virus?: (body: Readable) => Promise<Finding>;
  /** Vergleicht mit bekannten Missbrauchsdarstellungen (Shield von Project Arachnid). */
  prohibited_content?: (body: Readable, type: string, size: number) => Promise<Finding>;
}

/** So lange darf ein Dienst schweigen. Grosse Archive brauchen beim Prüfen ihre Zeit. */
const SILENCE_MS = 3 * 60_000;

/** Schickt die Datei stückweise an clamd (Befehl INSTREAM): vor jedem Stück seine Länge, am Ende eine Null. */
export async function scanWithClamd(host: string, port: number, body: Readable): Promise<Finding> {
  const socket = connect({ host, port });
  let reply = '';
  socket.setEncoding('utf8').on('data', (part: string) => {
    reply += part;
    // Das Nullbyte schliesst die Antwort ab, auch wenn clamd die Verbindung noch offen hält.
    if (reply.includes('\0')) socket.destroy();
  });
  socket.setTimeout(SILENCE_MS, () => socket.destroy(new Error('clamd antwortet nicht')));
  const closed = once(socket, 'close');
  // Ist die Datei zu gross, antwortet clamd und trennt mitten im Senden. Dann zählt die Antwort, nicht der Abbruch.
  const failure = pipeline(
    body,
    async function* (source: AsyncIterable<Buffer>) {
      yield Buffer.from('zINSTREAM\0');
      for await (const part of source) {
        if (part.length === 0) continue;
        const length = Buffer.alloc(4);
        length.writeUInt32BE(part.length);
        yield length;
        yield part;
        // Auch bei einer Quelle im Arbeitsspeicher die Gegenrichtung lesen, bevor weitere Daten
        // nach einer Ablehnung einen Schreibfehler auslösen und die Antwort verloren geht.
        await nextTurn();
        if (reply) return;
      }
      yield Buffer.alloc(4);
    },
    socket,
    { end: false },
  ).catch((err: unknown) => {
    // Was schon angekommen ist, noch lesen.
    socket.end();
    setTimeout(() => socket.destroy(), 1000).unref();
    return err;
  });
  const [err] = await Promise.all([failure, closed.catch((err: unknown) => err)]);
  const answer = reply.replace(/\0/g, '').trim();
  const found = /^stream: (.+) FOUND$/.exec(answer)?.[1];
  if (found) return { result: 'flagged', labels: [found] };
  if (answer === 'stream: OK') return { result: 'clean', labels: [] };
  if (answer.endsWith('ERROR')) return { result: 'error', labels: [answer.slice(0, 200)] };
  throw new ScannerUnavailable('clamd ist nicht erreichbar', { cause: err });
}

const shieldAnswer = z.object({
  classification: z.string().nullish(),
  match_type: z.string().nullish(),
});

/** Schnittstelle wie im SDK von Project Arachnid: die Datei selbst als Inhalt, Anmeldung mit Name und Passwort. */
export async function scanWithShield(
  { url, username, password }: { url: string; username: string; password: string },
  body: Readable,
  type: string,
  size: number,
): Promise<Finding> {
  const target = new URL('v1/media/', url);
  const request = (target.protocol === 'http:' ? httpRequest : httpsRequest)(target, {
    method: 'POST',
    auth: `${username}:${password}`,
    headers: { 'content-type': type, 'content-length': size },
    timeout: SILENCE_MS,
  });
  request.on('timeout', () => request.destroy(new Error('Shield antwortet nicht')));
  let status: number;
  let answer: string;
  try {
    const response = once(request, 'response') as Promise<[import('node:http').IncomingMessage]>;
    // Eine Ablehnung kann vor dem Ende des Sendens kommen.
    const sending = pipeline(body, request).catch(() => undefined);
    const [message] = await response;
    status = message.statusCode ?? 0;
    answer = await text(message);
    if (status >= 300) request.destroy();
    await sending;
  } catch (err) {
    body.destroy();
    throw new ScannerUnavailable('Shield ist nicht erreichbar', { cause: err });
  }
  // Umleitung, Anmeldung, zu viele Anfragen und Störungen betreffen den Dienst, alles andere diese Datei.
  if (
    status >= 500 ||
    status < 200 ||
    (status >= 300 && status < 400) ||
    [401, 403, 404, 408, 429].includes(status)
  ) {
    throw new ScannerUnavailable(`Shield antwortet mit ${status}`);
  }
  if (status >= 300) return { result: 'error', labels: [`Shield ${status}`] };
  const { classification, match_type } = shieldAnswer.parse(JSON.parse(answer));
  // Neue Arten von Treffern sind angekündigt und gelten darum auch als Treffer.
  if (!classification || classification === 'no-known-match') return { result: 'clean', labels: [] };
  return { result: 'flagged', labels: [classification, ...(match_type ? [match_type] : [])] };
}

/** Nur eingerichtete Dienste prüfen. Ohne sie bleibt es bei der Prüfung von Hand. */
export function createScanners(env: Env): Scanners {
  const { CLAMAV_HOST: host, CLAMAV_PORT: port, SHIELD_URL: url } = env;
  const { SHIELD_USERNAME: username, SHIELD_PASSWORD: password } = env;
  return {
    virus: host ? (body) => scanWithClamd(host, port, body) : undefined,
    prohibited_content:
      username && password
        ? (body, type, size) => scanWithShield({ url, username, password }, body, type, size)
        : undefined,
  };
}
