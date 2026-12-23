// Nachbildung von clamd und Shield: Wer «EICAR» enthält, hat einen Virus, wer «SHIELD» enthält, ist verboten.
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { buffer } from 'node:stream/consumers';

const { CLAMAV_PORT, SHIELD_URL } = process.env;
createServer((socket) => {
  let data = Buffer.alloc(0);
  socket.on('error', () => {});
  socket.on('data', (part) => {
    data = Buffer.concat([data, part]);
    // Zuerst der Befehl, dann Stücke mit ihrer Länge davor, zuletzt die Länge null.
    for (let at = 'zINSTREAM\0'.length; at + 4 <= data.length; at += 4 + data.readUInt32BE(at)) {
      if (data.readUInt32BE(at) === 0) {
        socket.end(data.includes('EICAR') ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0');
        return;
      }
    }
  });
}).listen(Number(CLAMAV_PORT));

createHttpServer(async (request, response) => {
  const hit = (await buffer(request)).includes('SHIELD');
  response.setHeader('content-type', 'application/json');
  response.end(
    JSON.stringify(
      hit
        ? { classification: 'csam', match_type: 'exact' }
        : { classification: 'no-known-match', match_type: null },
    ),
  );
}).listen(new URL(SHIELD_URL).port, () => console.log('Prüfdienste laufen'));
