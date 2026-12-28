import { expect, it, vi } from 'vitest';
import { searchPreview, shorten } from './search-preview';
import { languageUrls, translatedPath } from './search-urls';
import { postData, postMetadata } from './seo';
import type { PostView, PublicPage, SitePage } from './types';

vi.mock('server-only', () => ({}));

const page = {
  kind: 'home',
  id: 'one',
  updated_at: '',
  seo_title: null,
  seo_description: null,
  og_image: null,
  sections: [{ kind: 'about', is_visible: false, content: { text: 'Privater Entwurf' } }],
} satisfies SitePage;
const creator = { name: 'Mira', bio: null };

it('zeigt bei leeren Suchfeldern nur die sichtbare Biografie oder den öffentlichen Über-mich-Text', () => {
  const home = { ...page, settings: {} };
  expect(searchPreview(creator, home)).toMatchObject({ title: 'Mira', description: undefined });
  const visible = { ...page, sections: page.sections.map((s) => ({ ...s, is_visible: true })) };
  expect(searchPreview(creator, visible).description).toBe('Privater Entwurf');
  expect(searchPreview({ ...creator, bio: 'Meine  Musik' }, visible).description).toBe('Meine Musik');
  expect(searchPreview(creator, { ...visible, seo_description: '  Eigener Text  ' }).description).toBe(
    'Eigener Text',
  );
  expect(shorten('🎵'.repeat(180))).toBe('🎵'.repeat(158) + ' …');
});

it('verknüpft nur Sprachfassungen tatsächlich übersetzbarer Seiten', () => {
  const url = 'https://mira.example/links/tour';
  expect(languageUrls(url, 'fr', ['de'])).toEqual({ canonical: url });
  expect(languageUrls(url, 'de', ['de', 'it'])).toEqual({
    canonical: url + '?sprache=de',
    languages: { de: url + '?sprache=de', it: url + '?sprache=it', 'x-default': url },
  });
  expect(
    ['/', '/links', '/links/tour', '/produkt/album', '/kurs/winter', '/bundle/duo'].every(translatedPath),
  ).toBe(true);
  expect(['/beitrag/tour', '/forum/musik', '/serie/a', '/aktion/sommer'].some(translatedPath)).toBe(false);
});

it('übernimmt aus freigeschalteten Beiträgen keine exklusiven Texte oder Bilder in Vorschauen', () => {
  const home = 'https://mira.example';
  const head = {
    page,
    creator: { ...creator, handle: 'mira' },
    theme: {},
    locale: 'de',
    locales: ['de', 'fr'],
  } as unknown as PublicPage;
  const post = {
    title: 'Mein Konzert',
    slug: 'live',
    has_access: true,
    access_reason: 'tier',
    blocks: [{ content: { text: 'Nur für Mitglieder' } }],
    media: [{ kind: 'image', id: 'privates-bild' }],
    locked: null,
  } as unknown as PostView;
  const url = home + '/beitrag/live';
  const metadata = postMetadata(head, post, home, url);
  const data = postData(head, post, home, url);
  expect(JSON.stringify([metadata, data])).not.toMatch(/Nur für Mitglieder|privates-bild/);
  expect(data.isAccessibleForFree).toBe(false);
  expect(metadata.alternates).toEqual({ canonical: url });
});
