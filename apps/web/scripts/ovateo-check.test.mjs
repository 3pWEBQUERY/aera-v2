import test from 'node:test';
import assert from 'node:assert/strict';
import { checkKey } from '../public/erweiterungen/ovateo-check.mjs';

test('prüft Rechte ohne Inhalt, Personen oder Schlüssel auszugeben', async () => {
  const response = await checkKey('probe', (url, options) => {
    assert.equal(url, 'https://ovateo.com/v1/extensions/feed');
    assert.equal(options.headers.Authorization, 'Bearer probe');
    assert.equal(options.redirect, 'error');
    return Response.json({
      version: 1,
      profile: { handle: 'privat' },
      episodes: [],
      activity: { completed: 6 },
      sponsoring: { packages: [] },
    });
  });
  assert.equal(response, 'Verbindung bestätigt · profile, episodes, activity, sponsoring');
  assert.match(
    await checkKey('probe', () => Response.json({ version: 1, sponsoring: null })),
    /Media-Kit ist privat/,
  );
});
test('meldet Einrichtungs-, Netzwerk- und Lesefehler ohne fremde Fehlertexte', async () => {
  await assert.rejects(
    checkKey('', () => assert.fail()),
    /OVATEO_KEY fehlt/,
  );
  await assert.rejects(
    checkKey('probe', () => {
      throw new Error('intern');
    }),
    /Feed nicht erreichbar/,
  );
  for (const [status, message] of [
    [401, /Kein Zugriff/],
    [429, /Zu viele/],
    [503, /HTTP 503/],
  ])
    await assert.rejects(
      checkKey('probe', () => new Response('intern', { status })),
      message,
    );
  await assert.rejects(
    checkKey('probe', () => Response.json({ version: 1, profile: {} })),
    /Unerwartete Feed/,
  );
});
