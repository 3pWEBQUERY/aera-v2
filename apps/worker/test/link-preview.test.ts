import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Db } from '@aera/db';
import { expect, it, vi } from 'vitest';
import { fetchLinkPreview, isPublic, loadPage, readPreview } from '../src/link-preview';

it('nimmt nur Adressen aus dem öffentlichen Netz', () => {
  for (const address of ['1.1.1.1', '93.184.216.34', '2606:4700::1111'])
    expect(isPublic(address), address).toBe(true);
  for (const address of [
    '0.0.0.0',
    '10.1.2.3',
    '100.100.1.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.17.0.1',
    '192.168.1.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
    'fd00::1',
    'fe80::1',
    'localhost',
  ])
    expect(isPublic(address), address).toBe(false);
});

it('fragt keine eigenen Dienste ab', async () => {
  const asked = vi.fn();
  const server = createServer((_request, response) => (asked(), response.end('<title>Intern</title>')));
  await new Promise<void>((done) => server.listen(0, done));
  const { port } = server.address() as AddressInfo;
  await expect(loadPage('http://127.0.0.1/')).rejects.toThrow('nicht öffentlich');
  await expect(loadPage('http://[::1]/')).rejects.toThrow('nicht öffentlich');
  // «localhost» löst erst beim Verbinden auf.
  await expect(loadPage('http://localhost/')).rejects.toThrow('nicht öffentlich');
  expect(await loadPage(`http://localhost:${port}/`)).toBeNull();
  expect(await loadPage('file:///etc/passwd')).toBeNull();
  expect(asked).not.toHaveBeenCalled();
  server.close();
});

it('liest Titel und Beschreibung als reinen Text', () => {
  expect(
    readPreview(`<title>Alt</title><meta content="Brot &amp; &#66;utter" property="og:title">
      <meta name='description' content='Ein "Rezept"\n &lt;b&gt;einfach&lt;/b&gt;'>`),
  ).toEqual({ title: 'Brot & Butter', description: 'Ein "Rezept" <b>einfach</b>' });
  expect(readPreview('<TITLE lang="de"> Nur der  Titel </TITLE>')).toEqual({
    title: 'Nur der Titel',
    description: null,
  });
  expect(readPreview(`<title>${'a'.repeat(500)}</title>`).title).toHaveLength(200);
  expect(readPreview('nichts')).toEqual({ title: null, description: null });
});

it('ergänzt das Thema nur, wenn die Seite einen Titel hat', async () => {
  const id = '01890000-0000-7000-8000-000000000001';
  const updateMany = vi.fn();
  const findFirst = vi.fn(async () => ({ id, link_url: 'https://brot.example/' }) as object | null);
  const db = { forum_threads: { findFirst, updateMany } } as unknown as Db;
  expect(await fetchLinkPreview({ db, load: async () => null }, { id })).toBe('nothing');
  expect(updateMany).not.toHaveBeenCalled();
  expect(await fetchLinkPreview({ db, load: async () => '<title>Brot</title>' }, { id })).toBe('ready');
  expect(updateMany).toHaveBeenCalledWith({
    where: { id, link_url: 'https://brot.example/' },
    data: { link_title: 'Brot', link_description: null },
  });
  findFirst.mockResolvedValueOnce(null);
  expect(await fetchLinkPreview({ db, load: async () => null }, { id })).toBe('obsolete');
});
