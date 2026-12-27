import type { Route } from '@playwright/test';
import type { Signal } from '@aera/core/episodes';
import { test, expect } from './helpers';

const url = '/stream-shop/demo-mira';
const signalPath = '**/v1/episodes/signal?handle=demo-mira';
const start = Date.UTC(2026, 5, 15, 12);

function offer(route: Route, name: string, remaining: number, server = start) {
  const signal: Signal = {
    id: 'episode',
    title: 'Live',
    url: 'https://demo-mira.example/produkt/' + name,
    until: new Date(server + remaining).toISOString(),
    offer: {
      id: name,
      name,
      image: null,
      kind: 'product',
      price: 2400,
      currency: 'CHF',
      left: 2,
      path: '/produkt/' + name,
      fixed: true,
      from: false,
      restricted: false,
    },
  };
  return route.fulfill({
    json: { signal },
    headers: { date: new Date(server).toUTCString(), 'cache-control': 'no-store' },
  });
}

test('OBS holt nach einer hängenden Anfrage das aktuelle Angebot ohne Neuladen', async ({ page }) => {
  await page.clock.install({ time: start - 10000 });
  await page.clock.pauseAt(start);
  let calls = 0;
  await page.route(signalPath, async (route) => {
    calls++;
    if (calls === 2) return; // Der Server liefert weder Daten noch einen Fehler.
    await offer(route, calls === 1 ? 'Leinen' : 'Seide', 120000);
  });
  await page.goto(url);
  await expect(page.getByText('Leinen')).toBeVisible();
  await page.clock.fastForward(3100);
  await expect.poll(() => calls).toBe(2);
  await page.clock.fastForward(6100);
  await expect(page.getByText('Leinen')).toHaveCount(0);
  await expect(page.getByAltText('QR-Code')).toHaveCount(0);
  await page.clock.fastForward(3200);
  await expect(page.getByText('Seide')).toBeVisible();
  await expect(page.getByAltText('QR-Code')).toBeVisible();
});

test('OBS beendet eine Aktion auch bei falsch eingestellter Geräteuhr zur Serverzeit', async ({ page }) => {
  await page.clock.install({ time: start - 10000 });
  await page.clock.pauseAt(start);
  await page.route(signalPath, (route) => offer(route, 'Leinen', 2000, start + 300000));
  await page.goto(url);
  await expect(page.getByText('Leinen')).toBeVisible();
  await expect(page.getByAltText('QR-Code')).toBeVisible();
  await page.clock.fastForward(2200);
  await expect(page.getByText('Leinen')).toHaveCount(0);
  await expect(page.getByAltText('QR-Code')).toHaveCount(0);
});

test('Die Community-Quelle aktualisiert Zahlen, löscht alte Daten und bleibt transparent', async ({
  page,
}) => {
  await page.clock.install({ time: start - 10000 });
  await page.clock.pauseAt(start);
  const shared = {
    handle: 'demo-mira',
    title: 'Live aus der Werkstatt',
    id: 'a',
    url: 'https://demo-mira.example/serie/a',
  };
  const poll = {
    ...shared,
    mode: 'poll',
    question: 'Welche Farbe drucken wir als Nächstes?',
    closed: false,
    choices: ['Grün', 'Blau', 'Rot', 'Schwarz', 'Gelb', 'Gold'].map((label, i) => ({ label, votes: i })),
  };
  let calls = 0;
  await page.route('**/v1/episodes/panel?handle=demo-mira', async (route) => {
    calls++;
    if (calls === 2) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: {
        panel: calls === 1 ? poll : calls === 3 ? { ...shared, mode: 'goal', goal: 6, count: 7 } : null,
      },
    });
  });
  await page.goto(url + '?view=community');
  await expect(page.getByText('15 Stimmen')).toBeVisible();
  await expect(page.getByText('33%')).toBeVisible();
  await expect(page.getByAltText('QR-Code')).toBeVisible();
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.clock.fastForward(3100);
  await expect(page.getByText('15 Stimmen')).toHaveCount(0);
  await expect(page.getByAltText('QR-Code')).toHaveCount(0);
  await page.clock.fastForward(3100);
  await expect(page.getByText('Ziel erreicht!')).toBeVisible();
  await expect(page.getByText('7 / 6')).toBeVisible();
  await page.clock.fastForward(3100);
  await expect(page.getByText('Ziel erreicht!')).toHaveCount(0);
});
