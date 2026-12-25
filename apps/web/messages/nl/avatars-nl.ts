import type { avatarErrorsDe, avatarsDe } from '../avatars-de';

export const avatarsNl: typeof avatarsDe = {
  avatars: {
    title: 'Avatars',
    lead: 'Kies een pakket. Ieder lid zonder profielfoto krijgt er automatisch een avatar van op uw pagina, altijd dezelfde. Iedereen die een foto uploadt, houdt zijn eigen foto.',
    choose: 'Verpakking',
    active: 'Actief',
    count: (n: number) => `${n} ontwerpen`,
    none: ['Geen verpakking', 'Leden zonder foto tonen hun initialen.'],
    packs: {
      glow: ['Gloeiende wezens', 'Eenvoudige vormen die in het donker schijnen en je maat geven.'],
      collage: ['Papieren gezichten', 'Vreemde hoofden, alsof gesneden van gekleurde kaart.'],
      heroes: ['Dierhelden', 'Van een vos in een tovenaarhoed tot een kikker met een kroon.'],
      doodles: ['Doodle Gang', 'Blobs van kleur met inkt armen en grote gevoelens.'],
      monsters: ['Kleimonsters', 'Luid, tandig en nogal knus.'],
    },
    preview: 'Hoe het eruit ziet op uw pagina',
    previewText: 'In commentaar, forums en chats, in je inbox en in je ledenlijst.',
    examples: [
      ['Lea Brunner', 'Eindelijk een nieuwe post, dank je!'],
      ['Noah', 'De laatste foto is mijn favoriet.'],
      ['Mira K.', 'De eerste keer hier, en ik blijf.'],
      ['Tim Vogt', 'Wanneer komt het volgende deel?'],
    ],
    own: {
      title: 'Upload uw eigen pack',
      text: "Gebruik je eigen foto's, bijvoorbeeld je mascotte in verschillende kleuren.",
      full: (max: number) =>
        `Je hebt al ${max} packs van je eigen. Verwijder de ene om een andere te uploaden.`,
      add: 'Je eigen roedel',
      yours: 'Je eigen roedel.',
      edit: (name: string) => `${name} bewerken`,
      editShort: 'Bewerken',
      name: 'Naam verpakking',
      nameExample: 'bv. mijn vossen',
      nameMissing: 'Geef de roedel een naam.',
      images: "Foto's",
      choose: "Foto's kiezen",
      drop: 'of sleep ze hierheen, meerdere tegelijk als je wilt',
      imagesMissing: 'Upload minstens één foto.',
      count: (n: number, max: number) => `${n} tot ${max}`,
      loading: (done: number, all: number) => `${done} van ${all} geüpload ...`,
      imageNumber: (n: number) => `Ontwerp ${n}`,
      removeImage: (n: number) => `Verwijder ontwerp ${n}`,
      keep: "Wanneer je foto's toevoegt, veranderen slechts een paar leden van gezicht. Wanneer je er één verwijdert, krijgen alleen degenen die het hadden een nieuwe.",
      tooSmall: (min: number) =>
        `De afbeelding is te klein. Het heeft minstens ${min} × ${min} pixels nodig.`,
      tooLarge: (mb: number) => `De foto is te groot. De limiet is ${mb} MB.`,
      tooMany: (max: number) => `Een roedel bevat tot ${max} foto's. De rest werden weggelaten.`,
      save: 'Pakket opslaan',
      created: 'Selecteer het zodat je leden het krijgen.',
      saved: 'Pak opgeslagen.',
      remove: 'Pakket verwijderen',
      removeTitle: (name: string) => `${name} verwijderen?`,
      removeText: "De roedel en de foto's zijn weg.",
      removeActive:
        'Dit pakket is actief. Leden zonder profielfoto zullen hun initialen opnieuw tonen totdat u een ander kiest.',
      removed: 'Pakket verwijderd.',
      guideTitle: "Wat de foto's nodig hebben",
      circle: 'Alleen de cirkel is zichtbaar. Laat wat ruimte aan de rand.',
      guide: (size: number, min: number, mb: number, good: number, max: number) => [
        ['Vorm', "Vierkant. Voor brede of hoge foto's, alleen het midden blijft."],
        [
          'Grootte',
          `Idealiter ${size} × ${size} pixels, ten minste ${min} × ${min}. We schaal grotere pixels naar beneden.`,
        ],
        ['Formaat', `JPG, PNG of WebP, tot ${mb} MB elk. Animaties werken niet.`],
        ['Aantal', `1 tot ${max} foto's. Vanaf ongeveer ${good} lijken uw leden zelden op elkaar.`],
        [
          'Ontwerp',
          "Eenvoudig en gedurfd, want avatars zijn klein. Gebruik alleen foto's waar je recht op hebt.",
        ],
      ],
    },
  },
};
export const avatarErrorsNl: typeof avatarErrorsDe = {
  too_many_avatar_packs: 'U kunt niet hebben meer packs van uw eigen. Verwijder eerst een.',
};
