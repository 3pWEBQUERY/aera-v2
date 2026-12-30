import { beforeEach, expect, it, vi } from 'vitest';
import { serverApi } from './server';
import { filterQuery, loadCollections, readFilter } from './site';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
}));
vi.mock('./server', () => ({ serverApi: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  const recent = Array.from({ length: 100 }, (_, i) => ({ id: String(i), slug: `werk-${i}` }));
  vi.mocked(serverApi).mockImplementation(async (path) => {
    const query = new URL(path, 'https://example.test').searchParams;
    const slug = query.get('slug');
    if (slug === null) return { items: recent, next_cursor: 'next' };
    return { items: slug === '0' ? [{ id: 'old', slug }] : [], next_cursor: null };
  });
});

it('löst auch die Zahl 0 als ältere Sammlung auf, ohne die erste Seite zu verändern', async () => {
  const filter = readFilter({ sammlung: '0' });
  const page = await loadCollections('mira', '0');
  expect(filterQuery(filter, page.items).query).toEqual({ collection: 'old' });
  expect(page.next_cursor).toBe('next');
  expect(vi.mocked(serverApi).mock.calls[1]?.[0]).toBe('/creators/mira/collections?slug=0&limit=1');
  expect((await loadCollections('mira')).items).toHaveLength(100);
});

it('nutzt bei aktuellen Sammlungen die erste Liste und behandelt unbekannte Ziele wie verborgene', async () => {
  const page = await loadCollections('mira', 'werk-3');
  expect(filterQuery({ sammlung: 'werk-3' }, page.items).query).toEqual({ collection: '3' });
  expect(serverApi).toHaveBeenCalledTimes(1);
  const slug = 'fremd&preview_as=follower';
  const missing = await loadCollections('mira', slug);
  expect(vi.mocked(serverApi).mock.calls.at(-1)?.[0]).toContain('slug=fremd%26preview_as%3Dfollower&');
  expect(() => filterQuery({ sammlung: slug }, missing.items)).toThrow('404');
});
