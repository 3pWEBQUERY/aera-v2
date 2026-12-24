/** Zeitpass (E-8) und Bundles (E-9): im Studio und auf der Seite. */
export const packsDe = {
  packs: {
    // Zeitpass im Studio.
    passes: 'Zeitpass',
    passesText:
      'Fans zahlen einmal und lesen für diese Zeit alle deine Beiträge. Produkte gehören nicht dazu. Einzelne Beiträge nimmst du im Editor unter «Weitere Regeln» aus.',
    times: { 24: '24 Stunden', 168: '7 Tage' },
    offer: (time: string) => `Für ${time} anbieten`,
    priceFor: (time: string) => `Preis für ${time}`,
    passSaved: 'Zeitpass gespeichert.',
    amountMissing: 'Gib einen Betrag zwischen 1 und 1000 ein.',
    payoutFirst: 'Fans sehen ihn, sobald deine Auszahlung bestätigt ist.',
    inPass: 'Im Zeitpass enthalten',
    // Bundles im Studio.
    bundles: 'Bundles',
    bundlesText:
      'Verkaufe mehrere Produkte und Kurse zusammen zu einem Preis, auf Wunsch gemeinsam mit anderen Creatorn.',
    needsProducts: 'Dafür brauchst du mindestens ein veröffentlichtes Produkt oder einen Kurs.',
    addBundle: 'Bundle anlegen',
    editBundle: 'Bundle bearbeiten',
    newBundle: 'Neues Bundle',
    name: 'Name des Bundles',
    nameMissing: 'Gib dem Bundle einen Namen.',
    contents: 'Inhalt des Bundles',
    contentsHint: 'Wähle 2 bis 20 Produkte oder Kurse, die veröffentlicht sind.',
    contentsMissing: 'Wähle mindestens zwei veröffentlichte Produkte oder Kurse.',
    contentsMany: 'Mehr als 20 gehen nicht.',
    contentsNote: 'Wer das Bundle schon gekauft hat, behält den Inhalt von damals.',
    draft: 'Entwurf',
    incomplete: 'Ruht, weil etwas darin nicht veröffentlicht ist.',
    count: (products: number, courses: number) =>
      [
        products && (products === 1 ? '1 Produkt' : `${products} Produkte`),
        courses && (courses === 1 ? '1 Kurs' : `${courses} Kurse`),
      ]
        .filter(Boolean)
        .join(', '),
    delete: 'Bundle löschen',
    deleted: 'Bundle gelöscht.',
    hide: 'Aus dem Shop nehmen',
    hidden: 'Das Bundle steht nicht mehr im Shop.',
    live: 'Dein Bundle steht im Shop.',
    ready: 'Dein Bundle ist bereit.',
    // Auf der Seite.
    pass: (time: string) => `Alles lesen für ${time}`,
    passText: 'Einmal zahlen, kein Abo. Die Zeit läuft ab der Zahlung.',
    passBuy: 'Zeitpass kaufen',
    passOr: (time: string, price: string) => `Oder alles lesen für ${time}: ${price}`,
    passUntil: (time: string) => `Dein Zeitpass gilt bis ${time}.`,
    passMore: 'Zeitpass verlängern',
    inBundle: 'Das ist drin',
    single: (price: string) => `Einzeln zusammen ${price}`,
    owned: 'Gehört dir',
    // Gemeinsam mit anderen (P-2).
    with: (names: string) => `mit ${names}`,
    from: (name: string) => `von ${name}`,
    jointNote: (name: string) =>
      `${name} verkauft dieses Bundle. Alle, die mitmachen, sehen deinen Kauf, und du folgst danach ihren Seiten.`,
    partners: 'Gemeinsam mit anderen',
    partnersText:
      'Lade andere Creator ein, eigene Produkte beizusteuern. Ihr Anteil geht bei jedem Verkauf automatisch an sie.',
    partnerTo: 'Adresse der Seite',
    partnerPercent: 'Anteil in Prozent',
    partnerPercentHint: 'Gerechnet von dem, was nach allen Gebühren bleibt. Alle zusammen höchstens 90.',
    partnerAdd: 'Hinzufügen',
    partnerSoon: 'wird beim Speichern eingeladen',
    partnerInvited: 'wartet auf Zusage',
    partnerRemove: 'Entfernen',
    partnerSecure:
      'Um andere einzuladen, brauchst du einen zweiten Faktor. Speichere vorher, was du geändert hast.',
    partnerNote: 'Bis alle zugesagt haben, ruht das Bundle. Rabattcodes und Aktionen gelten dafür nicht.',
    priceNote: 'Änderst du den Preis, ruht das Bundle, bis alle nochmals zugesagt haben.',
    partnersCut: (percent: string) => `Davon gehen noch ${percent} % an deine Partner.`,
    contentsHintJoint: 'Wähle deine eigenen Produkte. Die anderen steuern ihre selbst bei.',
    contentsOwn: 'Wähle mindestens ein eigenes Produkt aus dem Shop.',
    waiting: 'Ruht, bis alle zugesagt haben.',
    invited: 'Gespeichert. Das Bundle geht in den Shop, sobald alle zugesagt haben.',
    offers: 'Gemeinsame Bundles',
    offersNone:
      'Lädt dich jemand zu einem gemeinsamen Bundle ein, erscheint es hier. Ein eigenes legst du unter «Angebote» an.',
    offerShare: (percent: string) => `Du bekommst ${percent} % von jedem Verkauf`,
    offerOthers: (list: string) => `Schon drin: ${list}`,
    offerItem: (product: string, creator: string) => `${product} (${creator})`,
    offerNew: 'Wartet auf deine Zusage',
    offerChanged: 'Neuer Preis, wartet auf deine Zusage',
    offerOnSale: 'Im Shop',
    offerPaused: 'Du bist dabei, noch nicht im Shop',
    offerOpen: 'Ansehen',
    offerPick: 'Welche Produkte gibst du dazu?',
    offerPickMissing: 'Wähle mindestens eines deiner Produkte.',
    offerNoProducts: 'Du hast noch kein Produkt im Shop. Leg zuerst eines an, dann kannst du mitmachen.',
    offerTerms:
      'Mit der Zusage gilt dieser Preis. Ändert er sich, fragen wir dich wieder. Aussteigen kannst du jederzeit.',
    offerAccept: 'Mitmachen',
    offerAccepted: 'Du bist dabei. Das Bundle steht auch auf deiner Seite, sobald es im Shop ist.',
    offerDeclined: 'Abgelehnt',
    offerLeave: 'Aussteigen',
    offerLeaveTitle: (name: string) => `Aus «${name}» aussteigen?`,
    offerLeaveText:
      'Das Bundle kommt aus dem Shop. Wer es schon gekauft hat, behält deine Produkte, und dein Anteil daran bleibt dir.',
    offerLeft: 'Du bist ausgestiegen.',
  },
};
