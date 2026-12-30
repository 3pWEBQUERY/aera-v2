import type { Destination } from '@aera/core/website';
import type { CommunityViewer, Forum } from '../../lib/community';
import type { Locale } from '../../messages';

export type ClubProps = {
  handle: string;
  board: Destination;
  home: string;
  platform: string;
};

export const clubCopy = {
  de: {
    title: 'Pinnwand',
    start: 'Was möchtest du mit dem Club teilen?',
    loading: 'Beiträge werden geladen …',
    posted: 'Dein Beitrag wurde veröffentlicht.',
    preview: 'Vorschau · Nur lesen',
    refresh: 'Pinnwand aktualisieren',
  },
  en: {
    title: 'Club wall',
    start: 'What would you like to share with the club?',
    loading: 'Loading posts …',
    posted: 'Your post has been published.',
    preview: 'Preview · Read only',
    refresh: 'Refresh wall',
  },
  es: {
    title: 'Muro del club',
    start: '¿Qué quieres compartir con el club?',
    loading: 'Cargando publicaciones …',
    posted: 'Tu publicación ya está en el muro.',
    preview: 'Vista previa · Solo lectura',
    refresh: 'Actualizar el muro',
  },
  fr: {
    title: 'Mur du club',
    start: 'Que souhaites-tu partager avec le club ?',
    loading: 'Chargement des publications …',
    posted: 'Ta publication est en ligne.',
    preview: 'Aperçu · Lecture seule',
    refresh: 'Actualiser le mur',
  },
  it: {
    title: 'Bacheca del club',
    start: 'Cosa vuoi condividere con il club?',
    loading: 'Caricamento dei post …',
    posted: 'Il tuo post è stato pubblicato.',
    preview: 'Anteprima · Sola lettura',
    refresh: 'Aggiorna la bacheca',
  },
  nl: {
    title: 'Prikbord',
    start: 'Wat wil je delen met de club?',
    loading: 'Berichten laden …',
    posted: 'Je bericht is geplaatst.',
    preview: 'Voorbeeld · Alleen lezen',
    refresh: 'Prikbord vernieuwen',
  },
  pt: {
    title: 'Mural do clube',
    start: 'O que queres partilhar com o clube?',
    loading: 'A carregar publicações …',
    posted: 'A tua publicação já está no mural.',
    preview: 'Pré-visualização · Só de leitura',
    refresh: 'Atualizar mural',
  },
} satisfies Record<Locale, Record<string, string>>;

/** Anmeldung und Meldung gehören auf die Plattform. Das Leseziel behält die Domain des Creators. */
export function clubLinks({ handle, home, platform, board }: ClubProps) {
  const site = home.replace(/\/$/, '');
  const origin = platform.replace(/\/$/, '');
  const base = site + board.path;
  return {
    base,
    forum: site + '/forum',
    post: (slug: string) => site + '/beitrag/' + slug,
    enter: (suffix = '') =>
      origin + '/anmelden?weiter=' + encodeURIComponent('/c/' + handle + board.path + suffix),
    report: (slug: string) => origin + '/melden?' + new URLSearchParams({ adresse: base + '/' + slug }),
  };
}

/** Rechte zum Eröffnen und Antworten gelten unabhängig voneinander. Eine Vorschau erhält diese nie. */
export function clubAccess(
  board: Destination,
  forum: Pick<Forum, 'id' | 'kind' | 'can_read' | 'can_comment' | 'can_thread'>,
  viewer: Pick<CommunityViewer, 'user_id' | 'ban'>,
) {
  const read = !board.locked && forum.kind === 'forum' && board.key === 'board:' + forum.id && forum.can_read;
  const participate = read && Boolean(viewer.user_id) && !viewer.ban;
  return { read, write: participate && forum.can_thread, comment: participate && forum.can_comment };
}
