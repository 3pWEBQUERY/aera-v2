import { channel } from 'node:diagnostics_channel';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

// Nur im Messlauf des Webservers. Pro GET ein Byte, ohne URLs, Inhalte oder Sitzungsdaten.
const output = join(process.env.STUDIO_BENCHMARK, 'studio-requests');
channel('undici:request:create').subscribe(({ request }) => {
  if (request.origin === process.env.API_INTERNAL_URL && request.method === 'GET')
    appendFileSync(output, '.');
});
