import { expect, it, vi } from 'vitest';
import { GET } from '../app/.well-known/apple-app-site-association/route';

vi.mock('@/lib/config', () => ({ webOrigin: () => 'https://ovateo.com' }));

const association = (host: string) =>
  GET(new Request('https://' + host + '/.well-known/apple-app-site-association', { headers: { host } }));

it('liefert die App-Zuordnung nur für die Plattformdomain aus', () => {
  expect(association('ovateo.com').status).toBe(200);
  expect(association('lina.ovateo.com').status).toBe(404);
  expect(association('example.com').status).toBe(404);
});

it('trennt Universal Links für die Mac-Arbeitsbereiche vom mobilen Zugang', async () => {
  const data = await association('ovateo.com').json();
  const [mobile, mac] = data.applinks.details;
  expect(mac.appIDs).toEqual(['CY2659G6Q3.com.ovateo.mac']);
  expect(data.webcredentials.apps).toContain(mac.appIDs[0]);
  for (const path of [
    '/studio/*',
    '/admin/*',
    '/hilfe/*',
    '/seite/ansicht',
    '/e/*',
    '/l/*',
    '/w/*',
    '/registrieren',
    '/sponsoring',
  ]) {
    expect(mac.components).toContainEqual({ '/': path });
    expect(mobile.components).not.toContainEqual({ '/': path });
  }
  for (const item of [mobile, mac]) {
    expect(item.components[0]).toEqual({ '/': '/konto/seite*', exclude: true });
    expect(item.components).toContainEqual({ '/': '/anmelden/link' });
    expect(
      item.components.some((entry: { '/': string }) => entry['/'].startsWith('/v1') || entry['/'] === '/*'),
    ).toBe(false);
  }
});
