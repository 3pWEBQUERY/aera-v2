import { it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SocialSettings } from '../components/website/social-editor';
import { PAGE_LOCALES } from '@aera/core/translation';
import { publicationIssue, website, type EditorState, type Website } from '@aera/core/website';
import {
  findSocial,
  moveEditorBlock,
  nextSocialSlug,
  removeEditorBlock,
  removeSocial,
  socialDraft,
  socialIds,
  updateCrop,
  variantProfile,
  withTabs,
  type SocialChoice,
} from '../components/website/social-editor-model';
import { editorText } from '../components/website/social-editor-text';
import type { AreaData } from './area';

const data = { creator: { name: 'Mira', bio: 'Aus dem Studio' } } as AreaData;
const state: EditorState = {
  images: [],
  targets: [],
  revision: 0,
  basis: '',
  draft: null,
  live: null,
  history: [],
  templates: [],
};
const original: Website = {
  format: 1,
  type: 'portfolio',
  brand: 'Mira',
  style: { bg: '#ffffff', ink: '#121212', color: '#10254f', font: 'sans', r: 8, gap: 16 },
  pages: [
    {
      id: 'home',
      slug: '',
      name: 'Home',
      blocks: [
        { kind: 'hero', id: 'intro', visible: true, title: 'Mira', text: 'Meine Musik', level: 1 },
        { kind: 'posts', id: 'list', visible: true, title: 'Neu' },
        { kind: 'posts', id: 'linked', visible: true, title: 'Verlinkt' },
        { kind: 'posts', id: 'hidden', visible: false, title: 'Unsichtbar' },
      ],
    },
    {
      id: 'existing',
      slug: 'social',
      name: 'Archiv',
      blocks: [
        { id: 'list', kind: 'posts', visible: false, title: 'Archiv' },
        { id: 'bio', kind: 'bio', visible: true, title: 'Über uns' },
      ],
    },
  ],
  nav: [{ id: 'old', label: 'Neu', target: 'anchor:home:linked' }],
  foot: [{ id: 'archive', label: 'Archiv', target: 'page:existing' }],
};
const choice: SocialChoice = {
  variant: 'gallery',
  keepDesign: true,
  hideLists: true,
  newPage: false,
  name: 'Social',
  slug: nextSocialSlug(original),
};
const draft = (site = original, patch: Partial<SocialChoice> = {}) =>
  socialDraft(site, data, state, socialIds(), { ...choice, ...patch });

it('behält Seiten, Zielgruppen und Links und ersetzt nur die gewählte Liste vorübergehend', () => {
  const before = structuredClone(original);
  const { site, page, block } = draft();
  expect(website.parse(site)).toEqual(site);
  expect(publicationIssue(site, [])).toBeNull();
  expect(page.id).toBe('home');
  expect(block).toMatchObject({
    id: 'intro',
    level: 1,
    text: 'Meine Musik',
    social: { start: 'gallery', hiddenPosts: ['list'] },
  });
  expect(page.blocks.map((b) => b.visible)).toEqual([true, false, true, false]);
  expect(removeSocial(site)).toEqual(original);
  expect(original).toEqual(before);
  expect(draft(original, { hideLists: false }).page.blocks[1]?.visible).toBe(true);
});

it('erstellt eine neue, eindeutig adressierbare Unterseite mit eigenem Menüeintrag', () => {
  const { site, page } = draft(original, { newPage: true, variant: 'feed' });
  expect(page.slug).toBe('social-2');
  expect(site.pages.slice(0, -1)).toEqual(original.pages);
  expect(site.nav.at(-1)?.target).toBe('page:' + page.id);
  expect(site.foot).toEqual(original.foot);
  expect(site.style).toEqual(original.style);
  expect(website.safeParse(site).success).toBe(true);
  expect(publicationIssue(site, [])).toBeNull();
  const switched = draft(site, { variant: 'club', keepDesign: false });
  expect(switched.page.id).toBe(page.id);
  expect(switched.site.nav).toEqual(site.nav);
  expect(switched.site.style).not.toEqual(original.style);
  expect(switched.block.social?.start).toBe('club');
  expect(website.safeParse(switched.site).success).toBe(true);
  const duplicate = structuredClone(site);
  duplicate.pages[0]!.blocks[0]!.social = variantProfile('club');
  expect(website.safeParse(duplicate).success).toBe(false);
});

it('erhält Startreiter, Namen und Rechte beim Sortieren und wählt beim Entfernen einen sichtbaren Reiter', () => {
  const custom = withTabs(variantProfile('gallery'), [
    { key: 'feed', level: 2, label: 'Presse' },
    { key: 'gallery' },
  ]);
  expect(custom.start).toBe('gallery');
  const next = withTabs(custom, custom.tabs.slice(0, 1));
  expect(next.start).toBe('feed');
  expect(withTabs(next, [])).toBe(next);
  expect(variantProfile('club', next).tabs).toEqual([...next.tabs, { key: 'club' }]);
  expect(variantProfile('gallery', next).start).toBe('feed');
});

it('stellt Listen beim Verschieben und Entfernen nur auf der Ursprungsseite wieder her', () => {
  const { site, page, block } = draft();
  const moved = moveEditorBlock(site, page, block, site.pages[1]!);
  expect(moved.pages[0]?.blocks[0]?.visible).toBe(true);
  expect(findSocial(moved)?.page.id).toBe('existing');
  expect(removeSocial(moved).pages[1]?.blocks[0]?.visible).toBe(false);
  const removed = removeEditorBlock(site, page, block);
  expect(removed.pages[0]?.blocks.map((b) => b.visible)).toEqual([true, true, false]);
});

it('behält die Titelbildhöhen beim Vorlagenwechsel und prüft die Grenzen pro Gerät', () => {
  const { site, block } = draft();
  const sizes = { coverHeight: 800, phoneCoverHeight: 80 };
  block.social = { ...block.social!, ...sizes };
  expect(website.parse(site).pages[0]!.blocks[0]!.social).toMatchObject(sizes);
  expect(draft(site, { variant: 'feed' }).block.social).toMatchObject(sizes);
  for (const invalid of [
    { coverHeight: 95 },
    { coverHeight: 801 },
    { phoneCoverHeight: 79 },
    { phoneCoverHeight: 481 },
    { coverHeight: 240.5 },
  ]) {
    block.social = { ...block.social, ...sizes, ...invalid };
    expect(website.safeParse(site).success).toBe(false);
  }
});

it('speichert pro Beitrag einen Ausschnitt, löscht den Standard und verwirft ungültige Quellen', () => {
  const { site, block } = draft();
  const post = 'post:20ab9538-240a-43cc-b4cc-bf4d2dbdb59c';
  const crop = updateCrop(block.social!, post, 23, 45);
  block.social = updateCrop(crop, post, 63, 28);
  expect(block.social.crops).toEqual([{ post, x: 63, y: 28 }]);
  expect(website.safeParse(site).success).toBe(true);
  expect(updateCrop(crop, post, 50, 50).crops).toEqual([]);
  block.social = { ...crop, board: post };
  expect(website.safeParse(site).success).toBe(false);
  block.social = { ...crop, highlights: [post.replace('post:', 'collection:')] };
  expect(publicationIssue(site, [])).toContain('Linkziele');
});

it('enthält die neuen Editorbeschriftungen in allen Oberflächensprachen', () => {
  for (const row of Object.values(editorText))
    for (const locale of PAGE_LOCALES) expect(row[locale].trim()).not.toBe('');
});

it('begrenzt grosse Kataloge in der Auswahl und lädt nur die freigegebene Vorschau', () => {
  const { block } = draft(original, { variant: 'club' });
  const targets = Array.from({ length: 180 }, (_, i) => ({
    key: 'post:' + i,
    title: 'Bild ' + i,
    img: 'private-' + i,
    locked: true,
    blurredImg: 'blur-' + i,
    group: 'Beiträge',
    path: '/post/' + i,
  }));
  const html = renderToStaticMarkup(
    createElement(SocialSettings, {
      block,
      profile: block.social!,
      targets,
      change: () => {},
      template: () => {},
      classic: () => {},
    }),
  );
  expect(html).toContain('Richte ein Forum für deinen Club ein.');
  expect(html).toContain('Suchen · Beitrag auswählen');
  expect(html).toContain('blur-0/blur');
  expect(html).not.toContain('private-0');
  expect(html).not.toContain('Bild 115');
});
