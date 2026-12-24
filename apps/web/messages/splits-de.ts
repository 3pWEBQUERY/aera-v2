import { SPLIT_INVITE_DAYS, SPLIT_MAX_BPS } from '@aera/core/splits';

const most = SPLIT_MAX_BPS / 100;

/** Texte zum geteilten Umsatz (P-1, P-3). */
export const splitsDe = {
  splits: {
    lead: 'Gib anderen automatisch einen Teil deiner Einnahmen ab, für einen gemeinsamen Beitrag oder als festen Anteil, etwa für Schnitt oder Moderation.',
    share: 'Umsatz teilen',
    given: 'Du gibst ab',
    givenNone: 'Du teilst deinen Umsatz mit niemandem.',
    received: 'Du bekommst',
    receivedNone: 'Sobald dir jemand einen Anteil anbietet, erscheint er hier.',
    income: 'Erhaltene Anteile',
    incomeNone: 'Noch keine Zahlung. Hier steht später, wofür du wie viel bekommen hast.',
    incomeFrom: (name: string) => `von ${name}`,
    incomeReturned: (amount: string) => `${amount} erstattet`,
    secure: 'Um Umsatz zu teilen oder einen Anteil anzunehmen, brauchst du einen zweiten Faktor.',

    to: 'Mit wem?',
    toHint: `E-Mail-Adresse oder Adresse der Seite. Die Person hat ${SPLIT_INVITE_DAYS} Tage Zeit, um anzunehmen.`,
    what: 'Woran?',
    scope: {
      post: 'An einem Beitrag',
      product: 'An einem Produkt',
      course: 'An einem Kurs',
      page: 'An der ganzen Seite',
    },
    post: 'Beitrag',
    product: 'Produkt',
    course: 'Kurs',
    pick: 'Auswählen',
    noPosts: 'Du hast noch keinen Beitrag.',
    noProducts: 'Du hast noch kein Produkt.',
    noCourses: 'Du hast noch keinen Kurs.',
    kinds: 'Welche Einnahmen?',
    kind: {
      memberships: 'Mitgliedschaften',
      posts: 'Beiträge und Zeitpässe',
      products: 'Produkte, Kurse und Bundles',
      contact: 'Nachrichten, Anfragen und Calls',
      tips: 'Trinkgeld',
    },
    /** Kürzer, nach «10 % von». */
    kindShort: {
      memberships: 'Mitgliedschaften',
      posts: 'Beiträgen',
      products: 'Produkten und Kursen',
      contact: 'Nachrichten',
      tips: 'Trinkgeld',
    },
    percent: 'Anteil in Prozent',
    percentHint: `1 bis ${most}. Gerechnet von dem, was dir nach allen Gebühren bleibt.`,
    example: (given: string, all: string) => `Bleiben dir nach Gebühren ${all}, gehen davon ${given} weiter.`,
    role: 'Wofür? (freiwillig)',
    roleHint: 'Zum Beispiel Schnitt, Moderation oder Musik. Das sehen nur ihr beide.',
    postNote:
      'Zählt, wenn jemand diesen Beitrag einzeln kauft oder verschenkt. Mitgliedschaften gehören zu keinem einzelnen Beitrag.',
    send: 'Einladung senden',
    sent: 'Einladung ist unterwegs',
    wrong: {
      required: 'Gib eine E-Mail-Adresse oder die Adresse einer Seite ein.',
      not_found: 'Diese Seite gibt es nicht. Prüfe die Adresse oder nimm die E-Mail-Adresse.',
      own_page: 'Das bist du selbst.',
      taken: 'Diese Person hat hier schon einen Anteil. Beende ihn zuerst.',
      target: 'Wähle aus, woran der Anteil gilt.',
      kinds: 'Wähle mindestens eine Einnahme.',
      percent: `Gib eine Zahl von 1 bis ${most} ein.`,
      too_much: `Zusammen gehen höchstens ${most} % weg. Verringere den Anteil oder beende einen anderen.`,
    } as Record<string, string>,

    of: (percent: string, about: string) => `${percent} % von ${about}`,
    gives: (percent: string, about: string) => `Du bekommst ${percent} % von ${about}`,
    quoted: (title: string) => `«${title}»`,
    status: {
      invited: 'Wartet auf Antwort',
      expired: 'Abgelaufen',
      active: 'Aktiv',
      declined: 'Abgelehnt',
      ended: 'Beendet',
    },
    since: (date: string) => `seit ${date}`,
    until: (date: string) => `gilt bis ${date}`,
    withdraw: 'Zurückziehen',
    withdrawn: 'Einladung zurückgezogen',
    remove: 'Entfernen',
    end: 'Beenden',
    ended: 'Anteil beendet',
    endTitle: (name: string) => `Anteil von ${name} beenden?`,
    endText: 'Für neue Zahlungen gilt er nicht mehr. Was schon verteilt ist, bleibt verteilt.',
    leaveTitle: (name: string) => `Anteil von ${name} aufgeben?`,
    leaveText: 'Du bekommst von neuen Zahlungen nichts mehr. Was du schon bekommen hast, bleibt dir.',
    accept: 'Annehmen',
    accepted: 'Angenommen. Ab jetzt bekommst du deinen Anteil bei jeder Zahlung.',
    decline: 'Ablehnen',
    declined: 'Abgelehnt',
    needsPage: [
      'Zum Annehmen brauchst du eine Seite',
      'Dein Anteil kommt über dein Auszahlungskonto, und das gehört zu einer Creator-Seite. Sie kostet nichts, und du musst nichts veröffentlichen.',
    ],
    needsPageAction: 'Seite einrichten',
    needsPayout: [
      'Richte zuerst die Auszahlung ein',
      'Damit dein Anteil bei dir ankommt, brauchst du ein Auszahlungskonto.',
    ],
    needsPayoutAction: 'Auszahlung einrichten',

    title: 'Beteiligungen',
    empty: 'Dir hat noch niemand einen Anteil angeboten.',
    emptyText: (email: string) =>
      `Du bist als ${email} angemeldet. Ging die Einladung an eine andere Adresse, dann melde dich mit dieser an.`,
  },
};

export const splitErrorsDe = {
  payout_required: 'Richte zuerst die Auszahlung ein, dann kannst du annehmen.',
  creator_required: 'Dafür brauchst du eine eigene Seite.',
  offer_changed: 'Das Angebot hat sich eben geändert. Lade die Seite neu und sieh es dir nochmals an.',
  too_many_partners: 'Mehr Partner gehen bei einem Bundle nicht.',
  too_many_splits: 'Mehr Anteile gehen nicht auf einmal. Beende zuerst einen.',
};
