import assert from 'node:assert/strict';
import test from 'node:test';
import { liveTitle } from '../public/erweiterungen/ovateo-live.mjs';

test('sendet den Schlüssel nur als Header und zeigt die laufende Folge', async () => {
  const title = await liveTitle('test-key', (url, options) => {
    assert.equal(url, 'https://ovateo.com/v1/extensions/feed');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    return Response.json({
      version: 1,
      episodes: [
        { title: 'Alte Folge', live: false },
        { title: 'Risotto\nmit Salbei', live: true },
      ],
    });
  });
  assert.equal(title, 'Risotto mit Salbei');
});
test('unterscheidet Sendepause, fehlendes Recht und Widerruf', async () => {
  assert.equal(await liveTitle('key', () => Response.json({ version: 1, episodes: [] })), '');
  assert.equal(await liveTitle('key', () => Response.json({ version: 1, profile: {} })), null);
  assert.equal(await liveTitle('key', () => new Response(null, { status: 401 })), null);
  await assert.rejects(liveTitle('key', () => new Response(null, { status: 503 })));
});
