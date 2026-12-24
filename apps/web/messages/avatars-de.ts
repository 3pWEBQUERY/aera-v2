/** Pakete mit Profilbildern für Mitglieder ohne eigenes Bild. */
export const avatarsDe = {
  avatars: {
    title: 'Avatare',
    lead: 'Wähle ein Paket. Jedes Mitglied ohne eigenes Profilbild bekommt auf deiner Seite automatisch einen Avatar daraus, immer denselben. Wer selbst ein Bild hochlädt, behält seines.',
    choose: 'Paket',
    active: 'Aktiv',
    count: (n: number) => `${n}\u00a0Motive`,
    none: ['Kein Paket', 'Ohne Profilbild stehen die Anfangsbuchstaben.'],
    packs: {
      glow: ['Leuchtwesen', 'Schlichte Formen, die im Dunkeln glühen und dich mustern.'],
      collage: ['Papiergesichter', 'Schräge Köpfe wie aus buntem Karton geschnitten.'],
      heroes: ['Tierhelden', 'Vom Fuchs mit Zauberhut bis zum Frosch mit Krone.'],
      doodles: ['Kritzelbande', 'Farbkleckse mit Tuschearmen und viel Gefühl.'],
      monsters: ['Knetmonster', 'Laut, zahnig und ziemlich knautschig.'],
    },
    preview: 'So sieht es bei dir aus',
    previewText: 'In Kommentaren, Foren und Chats, im Postfach und in deiner Mitgliederliste.',
    examples: [
      ['Lea Brunner', 'Endlich ein neuer Beitrag, danke!'],
      ['Noah', 'Das letzte Bild ist mein liebstes.'],
      ['Mira K.', 'Bin zum ersten Mal hier und bleibe.'],
      ['Tim Vogt', 'Wann kommt der nächste Teil?'],
    ],
  },
};
