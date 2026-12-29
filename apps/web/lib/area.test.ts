import { beforeEach, expect, it, vi } from 'vitest';
import { loadArea } from './area';
import { allowedLists, editorLists, loadLists, viewLists } from './area-lists';
import { optionalApi, requireUser, serverApi } from './server';
import type { User } from './types';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: () => new Map() }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));
vi.mock('./server', () => ({ requireUser: vi.fn(), serverApi: vi.fn(), optionalApi: vi.fn() }));

const routes = () => vi.mocked(serverApi).mock.calls.map(([path]) => path);
function user(team: User['team'] = null) {
  vi.mocked(requireUser).mockResolvedValue({ team } as User);
}
beforeEach(() => {
  vi.resetAllMocks();
  user();
  vi.mocked(optionalApi).mockResolvedValue(null);
  vi.mocked(serverApi).mockImplementation(async (path) => {
    switch (path) {
      case '/onboarding':
        return { completed: true, guardian_consent_status: 'not_required' };
      case '/creators/me':
        return { status: 'published', plan_access: { highlights: false, team: false } };
      case '/creators/me/publish-state':
        return { checklist: [] };
      default:
        return { items: [], next_cursor: 'next' };
    }
  });
});

it.each([
  '/studio/auswertungen',
  '/studio/beitraege',
  '/studio/design',
  '/studio/kurzlinks',
  '/studio/auswertungen/123',
])('lädt für %s weder Angebotslisten noch Zahlungsdaten oder die Übersicht', async (path) => {
  const result = await loadArea(path);
  expect(result.loaded).toEqual([]);
  expect(routes()).not.toContain('/payout-account');
  expect(routes()).not.toContain('/pages/home');
  expect(vi.mocked(optionalApi).mock.calls.flat()).not.toContain('/studio/home');
  expect(result.unread).toBe(false);
  expect(result.notices).toBe(0);
  expect(routes().length + vi.mocked(optionalApi).mock.calls.length).toBeLessThanOrEqual(8);
});

it('lädt die Angebotslisten mit Fortsetzung und holt den Freigabestatus nach der Auszahlung', async () => {
  const area = await loadArea('/studio/angebote');
  expect(area.loaded).toEqual(['tiers', 'products', 'bundles', 'courses', 'passes']);
  expect(area.productsCursor).toBe('next');
  expect(area.bundlesCursor).toBe('next');
  expect(routes().indexOf('/payout-account')).toBeLessThan(routes().indexOf('/creators/me/publish-state'));
  expect(routes()).not.toContain('/tags?limit=100');
});

it('holt keine gesperrten Listen für Teammitglieder, auch nicht in Dialogen', async () => {
  const finance: User['team'] = { creator_id: 'a', name: 'Studio', roles: ['finance'] };
  user(finance);
  await expect(loadArea('/studio/angebote')).rejects.toThrow('/studio');
  expect(routes()).toEqual([]);
  const data = await loadArea('/studio');
  expect(data.loaded).toEqual(['tiers']);
  expect(allowedLists({ team: finance }, editorLists('post'))).toEqual(['tiers']);
  expect(vi.mocked(optionalApi).mock.calls.flat()).not.toContain('/community-notices?limit=1');
  user({ ...finance, roles: ['editorial'] });
  expect(allowedLists({ team: { ...finance, roles: ['editorial'] } }, editorLists('post'))).not.toContain(
    'passes',
  );
  await expect(loadArea('/studio/highlights')).rejects.toThrow('/studio');
  expect(routes()).not.toContain('/products?limit=100');
});

it('unterscheidet eine noch nicht geladene Liste von einer leeren und verschluckt keine Editorfehler', async () => {
  expect(viewLists('/studio/mitglieder/abc')).toContain('courses');
  expect(viewLists('/studio/kurse/abc')).toEqual(['tiers']);
  const empty = await loadLists(['tags'], async <T>() => ({ items: [], next_cursor: null }) as T);
  expect(empty.loaded).toEqual(['tags']);
  await expect(
    loadLists(editorLists('post'), async () => {
      throw new Error('offline');
    }),
  ).rejects.toThrow('offline');
});
