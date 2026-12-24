import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';

const most = SPLIT_MAX_BPS / 100;

/** Texte zu Gast-Beiträgen (P-4). */
export const guestsDe = {
  guests: {
    title: 'Gast-Beiträge',
    none: 'Lade jemanden ein, einen Beitrag für deine Seite zu schreiben. Einladungen an dich erscheinen auch hier.',
    invite: 'Gast einladen',
    to: 'Wen lädst du ein?',
    toHint: 'Adresse der Seite oder nur der Name darin, zum Beispiel lea.',
    percent: 'Anteil des Gasts in Prozent',
    percentHint: `0 bis ${most}. Der Anteil gilt, wenn jemand den Beitrag einzeln kauft oder verschenkt.`,
    topic: 'Thema (freiwillig)',
    topicHint: 'Worum soll es gehen?',
    send: 'Einladung senden',
    sent: 'Einladung ist unterwegs',
    wrong: {
      required: 'Gib die Adresse einer Seite ein.',
      not_found: 'Diese Seite gibt es nicht. Prüfe die Adresse.',
      own_page: 'Das ist deine eigene Seite.',
      percent: `Gib eine Zahl von 0 bis ${most} ein.`,
    } as Record<string, string>,

    hosting: 'Gast auf deiner Seite',
    writing: 'Du schreibst als Gast',
    share: (percent: string) => `${percent} % Anteil`,
    noShare: 'ohne Anteil',
    topicIs: (topic: string) => `Thema: ${topic}`,
    noteIs: (note: string) => `Hinweis: ${note}`,
    host: {
      invited: 'Wartet auf den Beitrag',
      submitted: 'Eingereicht. Der Entwurf liegt bei deinen Beiträgen.',
      published: 'Veröffentlicht',
      removed: 'Gelöscht',
      declined: 'Abgelehnt',
      ended: 'Beendet',
    },
    returned: 'Zurückgegeben, wartet auf eine neue Fassung',
    guest: {
      invited: 'Wartet auf deinen Beitrag',
      submitted: 'Eingereicht, noch nicht veröffentlicht',
      published: 'Veröffentlicht',
      removed: 'Von der Seite genommen',
      declined: 'Abgelehnt',
      ended: 'Beendet',
    },
    needsChange: 'Bitte überarbeiten und nochmals einreichen',

    withdraw: 'Zurückziehen',
    inviteWithdrawn: 'Einladung zurückgezogen',
    open: 'Entwurf öffnen',
    view: 'Ansehen',
    giveBack: 'Zurückgeben',
    giveBackTitle: (name: string) => `Beitrag an ${name} zurückgeben`,
    giveBackText: 'Der Entwurf verschwindet bei dir, auch was du daran geändert hast.',
    note: 'Was fehlt noch?',
    noteMissing: 'Schreib kurz, was sich ändern soll.',
    givenBack: 'Zurückgegeben',

    decline: 'Ablehnen',
    declined: 'Abgelehnt',
    submit: 'Einreichen',
    submitTitle: (name: string) => `Beitrag für ${name} einreichen`,
    pickPost: 'Welchen Beitrag?',
    pick: 'Auswählen',
    pickHint: 'Schreib ihn wie jeden anderen und speichere ihn als Entwurf.',
    noPosts: 'Du hast noch keinen Beitrag. Schreib zuerst einen und speichere ihn als Entwurf.',
    terms: (name: string) =>
      `${name} bekommt eine Kopie als Entwurf und entscheidet über Preis, Zugang und Veröffentlichung. Einmal veröffentlicht, bleibt der Beitrag dort, mit deinem Namen. An deinem eigenen ändert sich nichts.`,
    termsShare: (percent: string) => `Du bekommst ${percent} % von jedem Einzelkauf, nach allen Gebühren.`,
    submitted: 'Eingereicht',
    postWrong: {
      required: 'Wähle einen Beitrag aus.',
      not_found: 'Diesen Beitrag gibt es nicht mehr. Lade die Seite neu.',
      incomplete: 'Diesem Beitrag fehlt noch etwas, zum Beispiel ein Titel, Text oder eine Datei.',
      processing: 'Eine Datei wird noch vorbereitet. Versuche es in ein paar Minuten nochmals.',
    } as Record<string, string>,
    takeBack: 'Zurückziehen',
    takeBackTitle: 'Beitrag zurückziehen?',
    takeBackText: (name: string) =>
      `Der Entwurf verschwindet bei ${name}. Dein eigener Beitrag bleibt. Zum erneuten Einreichen brauchst du eine neue Einladung.`,
    takenBack: 'Beitrag zurückgezogen',

    by: 'Gastbeitrag von',
    editorHint: (name: string) =>
      `Gastbeitrag von ${name}. Du kannst alles ändern. Beim Veröffentlichen steht der Name beim Beitrag.`,
  },
};

export const guestErrorsDe = {
  already_published: 'Der Beitrag ist schon veröffentlicht.',
  host_storage_full: 'Auf der anderen Seite ist kein Platz mehr für dieses Video.',
  too_many_guests: `Mehr als ${GUEST_POST_LIMIT} offene Einladungen gehen nicht. Ziehe zuerst eine zurück.`,
};
