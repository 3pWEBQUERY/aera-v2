import { progressSchema } from '../../../packages/core/src/ecosystem.ts';
import { albumChange } from '../../api/src/lib/fm/album.ts';
import { contribution } from '../../../packages/core/src/fm.ts';
import { cartInput } from '../../../packages/core/src/shop.ts';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import {
  verifyRegistration,
  openFile,
  sealFile,
  openSeal,
  seal,
  directContext,
  importIdentity,
  backupIdentity,
  receiveIdentity,
  sendIdentity,
  pairingCode,
} from '../../../packages/core/src/group-seal.ts';

// Synthetic keys exist only in the two test processes. Exchange fixtures on anonymous pipes.
const child = spawn('dotnet', ['Tests/bin/Release/net10.0/Checks.dll', '--interop'], {
  stdio: ['pipe', 'pipe', 'inherit'],
});
const done = once(child, 'exit');
try {
  const [line] = await once(createInterface({ input: child.stdout }), 'line');
  const fixture = JSON.parse(line);
  assert.equal(progressSchema.parse(fixture.progress).servings, 3);
  assert.equal(albumChange.parse(fixture.collect).players.length, 1);
  assert.equal(contribution.parse(fixture.lineup.body).players.length, 11);
  assert.equal(cartInput.parse(fixture.cart).expected, 4000);
  console.error('OK  Windows-Warenkorb entspricht dem gemeinsamen API-Schema');
  const { registration, room, pass, request } = fixture;
  const owner = room.fan;
  await verifyRegistration(registration);
  const a = await importIdentity(fixture.backup, pass, registration.key);
  const b = await importIdentity(fixture.target, pass, room.peers[1]);
  assert.equal(await pairingCode(b.public), fixture.code);
  assert.equal(
    (await receiveIdentity(b, a.public, owner, request, fixture.transfer)).public.kid,
    a.public.kid,
  );
  const content = await openSeal(
    b,
    a.public,
    directContext(room, fixture.post, false, 'message'),
    fixture.message,
  );
  assert.equal(content.body, 'Grüezi 👋');
  const reaction = await openSeal(
    b,
    a.public,
    directContext(room, fixture.post, false, 'reaction'),
    fixture.reaction,
  );
  assert.equal(reaction.body, '👍');
  const question = await openSeal(
    b,
    a.public,
    directContext(room, fixture.paidId, false, 'paid'),
    fixture.paid,
  );
  assert.equal(question.body, 'Bezahlte Frage');
  const info = await openSeal(
    a,
    b.public,
    directContext(room, fixture.offerId, true, 'offer', null, 'CHF-150'),
    fixture.offer.seal,
  );
  assert.equal(info.files.length, 0);
  const delivery = await openSeal(
    a,
    b.public,
    directContext(room, fixture.offerId, true, 'files', null, 'CHF-150'),
    fixture.offer.file_seal,
  );
  assert.equal(delivery.files[0]?.id, content.files[0]?.id);
  console.error('OK  Web liest bezahlte Nachricht, Angebot und Freischaltung');
  const bytes = Buffer.from(fixture.attachment, 'base64');
  assert.equal(
    new TextDecoder().decode(await openFile(fixture.scope, content.files[0]!, Uint8Array.from(bytes).buffer)),
    'Hallo aus Windows',
  );
  const response = await sealFile(
    fixture.scope,
    randomUUID(),
    new File(['Hallo aus Web'], 'Message.txt', { type: 'text/plain' }),
  );
  const post = randomUUID();
  const message = await seal(a, [a.public, b.public], directContext(room, post, false, 'message'), {
    body: 'Hallo Windows',
    files: [response.secret],
  });
  const transfer = await sendIdentity(a, { owner, id: request, target: b.public });
  child.stdin.end(
    JSON.stringify({
      backup: await backupIdentity(a, pass),
      transfer,
      post,
      message,
      attachment: Buffer.from(response.bytes).toString('base64'),
    }) + '\n',
  );
  assert.equal((await done)[0], 0);
} finally {
  if (child.exitCode === null) child.kill();
}
