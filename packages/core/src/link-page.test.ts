import { describe, expect, it } from 'vitest';
import {
  backgroundText,
  deviceOf,
  EMBED_ORIGINS,
  embedOf,
  LINK_PRESETS,
  linkBlockContent,
  linkSettings,
  networkOf,
  planState,
  socialUrl,
  profileUrl,
  profileLinks,
} from './link-page';

describe('Soziale Profile', () => {
  it('erlaubt in der Profilzeile nur direkte Links zum gewählten Netzwerk', () => {
    expect(profileUrl('x', 'https://twitter.com/mira?s=123')).toBe('https://x.com/mira');
    expect(profileUrl('tiktok', '@mira.vale')).toBe('https://www.tiktok.com/@mira.vale');
    expect(profileUrl('instagram', 'instagram.com/mira/?igsh=abc')).toBe('https://www.instagram.com/mira');
    expect(profileUrl('facebook', 'https://m.facebook.com/profile.php?id=123&other=t')).toBe(
      'https://www.facebook.com/profile.php?id=123',
    );
    for (const value of [
      'https://facebook.com.example/mira',
      'https://facebook.com@other.example/mira',
      'https://l.facebook.com/l.php?u=https://other.example',
      'https://instagram.com/mira',
      'data:text/html,abc',
      'https://facebook.com/mira/posts',
      'https://facebook.com/',
    ])
      expect(profileUrl('facebook', value)).toBeNull();
    const link = { network: 'x', url: 'https://x.com/mira' };
    expect(profileLinks.safeParse([link, link]).success).toBe(false);
    expect(profileLinks.safeParse([link]).success).toBe(true);
  });
  it('macht aus Namen, Nummern und Adressen den Link zum Profil', () => {
    expect(socialUrl('instagram', '@mira.vale')).toBe('https://www.instagram.com/mira.vale');
    expect(socialUrl('tiktok', 'mira')).toBe('https://www.tiktok.com/@mira');
    expect(socialUrl('instagram', 'instagram.com/mira')).toBe('https://instagram.com/mira');
    expect(socialUrl('whatsapp', '+41 79 123 45 67')).toBe('https://wa.me/41791234567');
    expect(socialUrl('email', 'mira@vale.ch')).toBe('mailto:mira@vale.ch');
    expect(socialUrl('website', 'miravale.ch')).toBe('https://miravale.ch/');
    expect(socialUrl('bluesky', 'mira.bsky.social')).toBe('https://bsky.app/profile/mira.bsky.social');
    expect(socialUrl('mastodon', 'https://chaos.social/@mira')).toBe('https://chaos.social/@mira');
  });
  it('lehnt ab, was nicht zum Dienst gehört', () => {
    expect(socialUrl('instagram', 'https://boese.example/mira')).toBeNull();
    expect(socialUrl('whatsapp', 'mira')).toBeNull();
    expect(socialUrl('spotify', 'mira')).toBeNull();
    expect(socialUrl('email', 'mira@vale.ch?bcc=x@y.ch')).toBeNull();
    expect(socialUrl('website', 'javascript:alert(1)')).toBeNull();
  });
  it('ist nach dem Umwandeln stabil und erkennt den Dienst wieder', () => {
    for (const [network, input] of [
      ['youtube', 'mira'],
      ['discord', 'abc123'],
      ['telegram', 'mira'],
      ['email', 'a@b.ch'],
    ] as const) {
      const url = socialUrl(network, input)!;
      expect(socialUrl(network, url)).toBe(url);
      expect(networkOf(url)).toBe(network);
    }
    expect(networkOf('https://beispiel.ch/')).toBeNull();
  });
});

describe('Player', () => {
  const src = (url: string) => embedOf(url)?.src;
  it('kennt die üblichen Adressen', () => {
    const video = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0';
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3',
      'https://youtu.be/dQw4w9WgXcQ?si=x',
      'https://m.youtube.com/shorts/dQw4w9WgXcQ',
      'youtube.com/live/dQw4w9WgXcQ',
    ])
      expect(src(url), url).toBe(video);
    expect(embedOf('https://youtube.com/shorts/dQw4w9WgXcQ')?.ratio).toBe('9 / 16');
    expect(src('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=1')).toBe(
      'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC',
    );
    expect(src('https://vimeo.com/76979871')).toBe(
      'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1',
    );
    expect(src('https://www.tiktok.com/@mira/video/7123456789012345678')).toContain('/player/v1/712345');
    expect(src('https://www.twitch.tv/mira')).toContain('channel=mira');
    expect(src('https://soundcloud.com/mira/lied')).toContain('w.soundcloud.com/player/');
    expect(src('https://music.apple.com/ch/album/x/123?i=456')).toBe(
      'https://embed.music.apple.com/ch/album/x/123?i=456',
    );
  });
  it('führt nur auf freigegebene Adressen', () => {
    for (const url of ['https://youtube.com/@mira', 'https://boese.example/watch?v=dQw4w9WgXcQ', 'kein Link'])
      expect(embedOf(url), url).toBeNull();
    for (const url of ['https://youtu.be/dQw4w9WgXcQ', 'https://podcasts.apple.com/ch/podcast/x/id1'])
      expect(EMBED_ORIGINS).toContain(new URL(src(url)!).origin);
  });
});

describe('Bausteine und Aussehen', () => {
  it('verlangt zu einer Sperre mit Code den Code', () => {
    const link = { title: 'x', url: 'https://a.example/', lock: 'code' };
    expect(linkBlockContent.link.safeParse(link).success).toBe(false);
    expect(linkBlockContent.link.safeParse({ ...link, code: 'mira' }).success).toBe(true);
  });
  it('weiss, wann ein Baustein auf der Seite steht', () => {
    const now = new Date('2026-12-23T12:00:00Z');
    expect(planState({}, now)).toBe('live');
    expect(planState({ from: '2026-12-24T00:00:00Z' }, now)).toBe('planned');
    expect(planState({ until: '2026-12-23T12:00:00Z' }, now)).toBe('over');
  });
  it('hat nur Vorlagen mit lesbarer Schrift und lehnt unlesbare Verläufe ab', () => {
    for (const [name, preset] of Object.entries(LINK_PRESETS))
      expect(linkSettings.safeParse(preset).success, name).toBe(true);
    expect(backgroundText({ kind: 'gradient', from: '#ffffff', to: '#000000' })).toBeNull();
    const bad = { background: { kind: 'gradient', from: '#ffffff', to: '#000000' } };
    expect(linkSettings.safeParse(bad).success).toBe(false);
  });
  it('unterscheidet Geräte grob', () => {
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe('mobile');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 7) Mobile Safari')).toBe('mobile');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 15; SM-X700) Safari')).toBe('tablet');
    expect(deviceOf('Mozilla/5.0 (Macintosh)')).toBe('desktop');
  });
});

describe('Erweiterte Link-Seite', () => {
  const id = '31f771cf-76f0-4ef3-aef6-07a481be6568';
  const item = { id, title: 'Shop', url: 'https://example.org/' };
  it('prüft Adressen und eindeutige Einträge auch in Sammlungen', () => {
    const folder = (items: unknown[]) => linkBlockContent.folder.safeParse({ title: 'Mehr', items }).success;
    expect(folder([item])).toBe(true);
    expect(folder([item, item])).toBe(false);
    expect(folder([])).toBe(false);
    expect(folder([{ ...item, url: 'javascript:alert(1)' }])).toBe(false);
    expect(linkBlockContent.spotlight.safeParse({ title: 'Shop', url: 'data:text/plain,test' }).success).toBe(
      false,
    );
  });
  it('verlangt zwei Vergleichsbilder und eine Quelle je Zitat', () => {
    const picture = { image_media_id: id };
    expect(linkBlockContent.compare.safeParse({ items: [picture] }).success).toBe(false);
    expect(linkBlockContent.compare.safeParse({ items: [picture, picture] }).success).toBe(true);
    expect(linkBlockContent.quotes.safeParse({ items: [{ quote: 'Super', author: ' ' }] }).success).toBe(
      false,
    );
    expect(linkSettings.safeParse({ intro: 'Hallo', hide_tools: true, directory: 'list' }).success).toBe(
      true,
    );
  });
});
