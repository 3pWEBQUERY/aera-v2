/** Regeln der verknüpften Kanäle (SA-1 bis SA-5), gemeinsam für API, Worker und Browser. */
export const PLATFORMS = ['twitch', 'youtube', 'kick'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_NAMES: Record<Platform, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
};
/** YouTube meldet weder Abonnenten noch Chat an fremde Anwendungen, dort gibt es nur den Live-Status. */
export const REPORTING_PLATFORMS = ['twitch', 'kick'] as const;
export const hasChat = (platform: string) => (REPORTING_PLATFORMS as readonly string[]).includes(platform);

export const CHANNELS_MAX = 10;
export const CHAT_TEXT_MAX = 200;
/** Ein Ausrufezeichen und ein Wort, wie es im Chat üblich ist. */
export const CHAT_COMMAND = /^![\p{L}\p{N}_]{1,24}$/u;
export const CHAT_DEFAULTS = {
  de: { command: '!support', text: 'Hier kannst du mich unterstützen und Mitglied werden:' },
  en: { command: '!support', text: 'Support me and become a member here:' },
  es: { command: '!support', text: 'Puedes apoyarme y hacerte miembro aquí:' },
  fr: { command: '!support', text: 'Tu peux me soutenir et devenir membre ici :' },
  it: { command: '!support', text: 'Puoi sostenermi e diventare membro qui:' },
  nl: { command: '!support', text: 'Hier kun je me steunen en lid worden:' },
  pt: { command: '!support', text: 'Você pode me apoiar e se tornar membro aqui:' },
};
/** So lange schweigt der Befehl nach einer Antwort, damit niemand den Chat damit füllt. */
export const CHAT_PAUSE_SECONDS = 30;

/**
 * Steht im Text eine Adresse? Den Link zur eigenen Seite hängen wir selbst an. Twitch untersagt es, im Chat auf einen
 * Livestream anderswo zu verweisen, darum nimmt der Text keine eigenen Links an.
 */
export const hasLink = (text: string) =>
  /:\/\/|\bwww\.|[\p{L}\p{N}-]\.[a-z]{2,}(?![\p{L}\p{N}])/iu.test(text);

/** Ist die Nachricht der Befehl? Was dahinter steht, zählt nicht. */
export const isCommand = (message: string, command: string) =>
  message.trim().split(/\s/, 1)[0]!.toLowerCase() === command.toLowerCase();

/** Kommt jemand über den Chat einer Plattform, zeigt die Seite nur den Player dieser Plattform. */
export const FROM_PARAM = 'von';

export const channelUrl = (platform: Platform, login: string, externalId: string) =>
  ({
    twitch: `https://www.twitch.tv/${encodeURIComponent(login)}`,
    kick: `https://kick.com/${encodeURIComponent(login)}`,
    youtube: `https://www.youtube.com/channel/${encodeURIComponent(externalId)}`,
  })[platform];

/** Player eines laufenden Streams. Bei Twitch ergänzt der Browser die Domain, auf der er steht (`parent`). */
export const playerUrl = (platform: Platform, login: string, videoId: string | null) =>
  ({
    twitch: `https://player.twitch.tv/?channel=${encodeURIComponent(login)}&autoplay=true`,
    kick: `https://player.kick.com/${encodeURIComponent(login)}?autoplay=true`,
    youtube: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId ?? '')}?autoplay=1&rel=0`,
  })[platform];
/** Von hier lädt eine Creator-Seite Player, siehe proxy.ts im Web. */
export const PLAYER_ORIGINS = [
  'https://player.twitch.tv',
  'https://player.kick.com',
  'https://www.youtube-nocookie.com',
];
