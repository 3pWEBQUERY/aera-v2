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
    bundlesText: 'Verkaufe mehrere Produkte und Kurse zusammen zu einem Preis.',
    needsProducts: 'Dafür brauchst du mindestens zwei veröffentlichte Produkte oder Kurse.',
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
  },
};
