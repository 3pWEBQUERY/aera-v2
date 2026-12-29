import { DEMO_CREATORS } from '@aera/core/demo';
import { imageIds, publicationIssue, website, type Block, type Website } from '@aera/core/website';
import type { Db, Prisma } from '@aera/db';
import type { Env } from '../env';
import { destinations } from '../lib/website';
import { profiles, type Profile } from './profiles';

type Section = 'posts' | 'post' | 'shop' | 'club' | 'courses' | 'forum' | 'rooms';
type Design = {
  type: Website['type'];
  arrange: NonNullable<Block['arrange']>;
  style: Website['style'];
  kicker: string;
  action: [string, string];
  journal: string;
  sections: Section[];
};

// Die Beispielseiten nutzen dieselben bearbeitbaren Bausteine wie der Website-Editor.
const designs: Record<Profile['handle'], Design> = {
  'demo-mira': {
    type: 'classic',
    arrange: 'banner',
    style: { bg: '#fffaf7', ink: '#291b24', color: '#963855', font: 'sans', r: 14, gap: 26 },
    kicker: 'Field Recording · Zürich',
    action: ['Ins Studio', 'posts'],
    journal: 'Aus dem Studio',
    sections: ['posts', 'club', 'shop', 'courses'],
  },
  'demo-yuna': {
    type: 'portfolio',
    arrange: 'right',
    style: { bg: '#f5f3eb', ink: '#182924', color: '#24645e', font: 'news', r: 2, gap: 40 },
    kicker: 'Analogfotografie · Basel',
    action: ['Zur Bildserie', 'posts'],
    journal: 'Kontaktabzüge',
    sections: ['post', 'shop', 'club', 'courses'],
  },
  'demo-kobalt': {
    type: 'shop',
    arrange: 'top',
    style: { bg: '#fff1e7', ink: '#152560', color: '#244dc3', font: 'archivo', r: 4, gap: 24 },
    kicker: 'Siebdruck · Bern',
    action: ['Drucke entdecken', 'shop'],
    journal: 'Frisch gedruckt',
    sections: ['shop', 'posts', 'courses', 'club'],
  },
  'demo-zimmer': {
    type: 'podcast',
    arrange: 'record',
    style: { bg: '#102e2d', ink: '#f4f5e6', color: '#f7cb87', font: 'grotesk', r: 22, gap: 34 },
    kicker: 'Backstage-Podcast · Hamburg',
    action: ['Folgen anhören', 'posts'],
    journal: 'Hinter der Bühne',
    sections: ['post', 'forum', 'club', 'shop'],
  },
  'demo-kika': {
    type: 'split',
    arrange: 'split',
    style: {
      bg: '#171323',
      ink: '#fffafd',
      color: '#d5b1ff',
      font: 'grotesk',
      r: 14,
      gap: 26,
      buttons: 'pill',
    },
    kicker: 'Indie-Games & Koop',
    action: ['Zum Spieleabend', 'chat'],
    journal: 'Neues vom Spieltisch',
    sections: ['posts', 'rooms', 'forum', 'club', 'shop'],
  },
  'demo-elias': {
    type: 'column',
    arrange: 'letter',
    style: { bg: '#faf5eb', ink: '#342622', color: '#80441d', font: 'news', r: 3, gap: 36 },
    kicker: 'Notizbuch · Luzern',
    action: ['Geschichten lesen', 'posts'],
    journal: 'Aus meinem Notizbuch',
    sections: ['post', 'courses', 'club', 'shop'],
  },
  'demo-amina': {
    type: 'agenda',
    arrange: 'poster',
    style: { bg: '#f7f7ee', ink: '#1d2920', color: '#b04822', font: 'archivo', r: 8, gap: 28 },
    kicker: 'Trailrunning · Thun',
    action: ['Lauftreff öffnen', 'forum'],
    journal: 'Unterwegs am Thunersee',
    sections: ['forum', 'posts', 'courses', 'club', 'shop'],
  },
  'demo-kruste': {
    type: 'academy',
    arrange: 'inset',
    style: { bg: '#fff6e7', ink: '#3b251c', color: '#894424', font: 'news', r: 18, gap: 36 },
    kicker: 'Backstube · Winterthur',
    action: ['Zum Backkurs', 'courses'],
    journal: 'Das Backtagebuch',
    sections: ['courses', 'posts', 'shop', 'club'],
  },
  'demo-noel': {
    type: 'cinema',
    arrange: 'cinema',
    style: { bg: '#101517', ink: '#f7f7f3', color: '#8addd8', font: 'grotesk', r: 6, gap: 34 },
    kicker: 'Dokumentarfilm · Zentralschweiz',
    action: ['Drehtagebuch lesen', 'posts'],
    journal: 'Das Drehtagebuch',
    sections: ['posts', 'club', 'courses', 'shop'],
  },
  'demo-dachbeet': {
    type: 'community',
    arrange: 'circle',
    style: { bg: '#eef4e7', ink: '#193923', color: '#34633c', font: 'sans', r: 24, gap: 30, buttons: 'pill' },
    kicker: 'Stadtgarten · Basel',
    action: ['Zum Gartentreff', 'forum'],
    journal: 'Auf dem Dach',
    sections: ['forum', 'posts', 'club', 'courses', 'shop'],
  },
};

function demoSite(p: Profile, cover: string, avatar: string): Website {
  const { type, arrange, style, kicker, action, journal, sections } = designs[p.handle];
  const split = type === 'split';
  const cols = split ? 2 : 3;
  const slider = { view: 'slider', sliderNav: 'title', sliderSize: 32, sliderRadius: 16 } as const;
  const blocks: Block[] = [
    {
      id: 'titel',
      kind: 'hero',
      title: p.name,
      visible: true,
      arrange,
      text: p.bio,
      kicker,
      img: cover,
      alt: p.motif,
      avatar: split || type === 'classic' ? avatar : undefined,
      button: action[0],
      target: 'hub:' + action[1],
      titleSize: type === 'podcast' ? 46 : undefined,
    },
  ];
  const content: Record<Section, Partial<Block> & Pick<Block, 'title'>> = {
    posts: {
      title: journal,
      ...slider,
      cols,
      limit: 6,
      postStyle: 'magazine',
      dateStyle: 'written',
      cardBackground: false,
    },
    post: { title: journal, order: 'new', dateStyle: 'written', cardBackground: false },
    shop: {
      title: type === 'shop' ? 'Kleine Auflagen' : 'Shop',
      ...slider,
      cols,
      limit: 5,
      cardBackground: false,
    },
    club: {
      title: 'Mitgliedschaft',
      offers: 'memberships',
      ...(split ? slider : { view: 'grid' }),
      cols: split ? 1 : 3,
    },
    courses: { title: 'Kurse', view: 'list', cardBackground: false },
    forum: { title: 'Im Forum', view: 'list', limit: 3 },
    rooms: { title: 'Chat', view: 'list', limit: 2 },
  };
  for (const kind of sections) {
    blocks.push({ id: kind, kind, visible: true, linkPosition: 'title', ...content[kind] });
  }
  blocks.push(
    { id: 'wishlist', kind: 'wishlist', title: 'Wunschliste', visible: true, ...slider, cols: 2 },
    {
      id: 'faq',
      kind: 'faq',
      title: 'Q & A',
      visible: true,
      view: 'list',
      entries: [
        { heading: 'Wo kann ich anfangen?', body: 'Der Beitrag «' + p.story[0] + '» ist frei zugänglich.' },
        {
          heading: 'Welche Mitgliedschaft beinhaltet den Kurs?',
          body: 'Mit «' + p.tiers[2] + '» bekommst du Zugang zu «' + p.course + '».',
        },
      ],
    },
  );
  const link = (id: string, label: string) => ({ id, label, target: 'hub:' + id });
  return website.parse({
    format: 1,
    type,
    style,
    brand: p.name + ' · Demo',
    sticky: true,
    pages: [{ id: 'home', slug: '', name: 'Startseite', blocks }],
    nav: [
      link('posts', 'Beiträge'),
      link('shop', 'Shop'),
      link('courses', 'Kurse'),
      link('club', 'Mitgliedschaft'),
    ],
    foot: [link('forum', 'Forum'), link('chat', 'Chat'), link('links', 'Links')],
    footerText: 'Fiktives Demo-Profil. Alle Angebote und Termine sind Beispiele.',
  });
}

/** Eigener Import ohne Änderungen an klassischen Profilen, Entwürfen oder bestehenden Websites. */
export async function seedDemoWebsites(db: Db, env: Pick<Env, 'NODE_ENV'>) {
  const production = env.NODE_ENV === 'production';
  return db.$transaction(
    async (tx) => {
      const rows: Prisma.creator_websitesCreateManyInput[] = [];
      for (const p of profiles) {
        const creator = await tx.creators.findFirstOrThrow({
          where: {
            handle: p.handle,
            status: 'published',
            users_creators_owner_user_idTousers: {
              email: p.handle + '@example.test',
              ...(production && { status: 'suspended' }),
            },
            OR: [
              { id: DEMO_CREATORS[p.handle] },
              ...(!production ? [{ payout_accounts: { stripe_account_id: 'demo_' + p.handle } }] : []),
            ],
          },
          include: { website: { select: { revision: true } } },
        });
        if (creator.website) continue;
        const { id: creator_id, avatar_media_id, cover_media_id } = creator;
        if (!cover_media_id || !avatar_media_id) throw new Error('Fehlendes Profilbild bei ' + p.handle);
        const site = demoSite(p, cover_media_id, avatar_media_id);
        const ids = imageIds(site);
        const count = await tx.media_assets.count({
          where: {
            creator_id,
            id: { in: ids },
            purpose: 'public_image',
            status: 'ready',
            kind: 'image',
            deleted_at: null,
          },
        });
        if (count !== ids.length) throw new Error('Ungültige Bilder bei ' + p.handle);
        const issue = publicationIssue(site, await destinations(tx, creator));
        if (issue) throw new Error(p.handle + ' · ' + issue);
        rows.push({
          creator_id,
          revision: 1,
          live: site,
          history: [{ date: new Date().toISOString(), site: null }],
        });
      }
      return (await tx.creator_websites.createMany({ data: rows, skipDuplicates: true })).count;
    },
    { timeout: 30000 },
  );
}
