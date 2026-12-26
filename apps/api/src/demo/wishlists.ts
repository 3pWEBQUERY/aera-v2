import type { Storage } from '@aera/core/storage';
import type { DbLike } from '@aera/db';
import { demoUploads, photoSource } from './media';
import type { Profile } from './profiles';

type DemoWish = {
  image: string;
  title: string;
  chf: number;
  description: string;
  collective?: boolean;
  birthday?: boolean;
};

const products: Record<Profile['handle'], DemoWish[]> = {
  'demo-zimmer': [
    {
      image: 'zimmer-mikrofon',
      title: 'Podcast-Mikrofon',
      chf: 219,
      description:
        'Am Tisch fehlt uns ein drittes Mikrofon. Dann können wir auch mal eine ganze Band einladen.',
      collective: true,
    },
    {
      image: 'zimmer-kopfhoerer',
      title: 'Geschlossene Studiokopfhörer',
      chf: 109,
      description:
        'Damit unsere Gäste hören, was bei der Aufnahme ankommt, ohne dass der Ton zurück ins Mikrofon geht.',
    },
    {
      image: 'zimmer-kabel',
      title: 'XLR-Kabel · 6 Meter',
      chf: 24,
      description:
        'Im Backstagebereich steht die Steckdose immer am falschen Ende. Das orange Kabel finden wir auch im Dunkeln.',
    },
  ],
  'demo-mira': [
    {
      image: 'mira-synth',
      title: 'Kompakter Synthesizer',
      chf: 345,
      description: 'Ich möchte die Melodie der Tramklingel nachbauen und sie beim nächsten Set live spielen.',
      collective: true,
    },
    {
      image: 'mira-recorder',
      title: 'Stereo-Recorder',
      chf: 139,
      description:
        'Der passt in die Jackentasche. So kann ich auf dem Heimweg den Regen unter der Hardbrücke aufnehmen.',
    },
    {
      image: 'mira-pads',
      title: 'MIDI-Pad mit 16 Tasten',
      chf: 79,
      description:
        'Für meinen Geburtstagsstream verteile ich eure Stadtgeräusche auf die Pads und baue daraus einen Beat.',
      birthday: true,
    },
  ],
  'demo-yuna': [
    {
      image: 'yuna-objektiv',
      title: '35-mm-Festbrennweite',
      chf: 285,
      description:
        'Auf dem Basler Markt will ich die Gesichter und das Treiben am Stand mit ins Bild nehmen.',
      collective: true,
    },
    {
      image: 'yuna-film',
      title: 'Drei Rollen Kleinbildfilm',
      chf: 42,
      description:
        'Eine Rolle am Morgen, eine am Mittag und eine in der Dämmerung. Ich fotografiere dreimal dieselbe Strasse.',
    },
    {
      image: 'yuna-tasche',
      title: 'Kameratasche aus Canvas',
      chf: 69,
      description:
        'Hier haben meine kleine Messsucherkamera, der Belichtungsmesser und ein paar Ersatzfilme Platz.',
    },
  ],
  'demo-kobalt': [
    {
      image: 'kobalt-rahmen',
      title: 'Siebdruckrahmen aus Holz',
      chf: 85,
      description:
        'Mit einem zweiten Rahmen können wir beide Farben des Konzertplakats am selben Nachmittag drucken.',
      collective: true,
    },
    {
      image: 'kobalt-farben',
      title: 'Druckfarben im Dreierset',
      chf: 48,
      description:
        'Aus Kobaltblau, Rot und Gelb mischen wir mit euch die Farbpalette für die nächste Auflage.',
    },
    {
      image: 'kobalt-rakel',
      title: 'Rakel mit Holzgriff',
      chf: 29,
      description: 'Mit der breiten Gummilippe ziehen wir die Farbe in einem Zug über das ganze Motiv.',
    },
  ],
  'demo-kika': [
    {
      image: 'kika-gamepad',
      title: 'Kabelloser Controller',
      chf: 75,
      description:
        'Mein zweites Gamepad zieht ständig nach links. Beim nächsten Koop-Abend hätte mein Gast gern eine faire Chance.',
      collective: true,
    },
    {
      image: 'kika-tasten',
      title: 'Mechanische Tastatur',
      chf: 129,
      description:
        'An meinem Geburtstag tauschen wir im Stream die Schalter. Ihr entscheidet, welche am besten klingen.',
      birthday: true,
    },
    {
      image: 'kika-licht',
      title: 'Ringlicht fürs Bastelpult',
      chf: 39,
      description:
        'Damit ihr beim Umbau auch die winzigen Federn seht, die mir regelmässig vom Tisch springen.',
    },
  ],
  'demo-elias': [
    {
      image: 'elias-fueller',
      title: 'Füllfederhalter mit feiner Feder',
      chf: 94,
      description:
        'Die ersten Fassungen schreibe ich von Hand. Mit der feinen Feder passt eine zweite Version zwischen die Zeilen.',
      collective: true,
    },
    {
      image: 'elias-hefte',
      title: 'Drei Notizbücher in A5',
      chf: 36,
      description:
        'Für jede Figur meiner neuen Erzählung gibt es ein eigenes Heft. Mal sehen, wer die meisten Seiten füllt.',
    },
    {
      image: 'elias-lampe',
      title: 'Leselampe aus Metall',
      chf: 65,
      description:
        'Die kleine Lampe kommt mit zu meinen Lesungen. Sie beleuchtet das Manuskript und lässt den Raum dunkel.',
    },
  ],
  'demo-amina': [
    {
      image: 'amina-weste',
      title: 'Trinkweste für lange Läufe',
      chf: 125,
      description:
        'Für die grosse Runde über dem Thunersee brauche ich Platz für Wasser, eine Windjacke und unsere Streckenkarte.',
      collective: true,
    },
    {
      image: 'amina-stirnlampe',
      title: 'Leichte Stirnlampe',
      chf: 54,
      description:
        'Im Winter endet die Feierabendrunde im Dunkeln. Mit der Lampe erkenne ich auch die Wurzeln am Waldrand.',
    },
    {
      image: 'amina-flasche',
      title: 'Faltbare Trinkflasche',
      chf: 19,
      description:
        'Die nehme ich auf meiner Geburtstagsrunde mit. Nach dem letzten Schluck passt sie in die Hosentasche.',
      birthday: true,
    },
  ],
  'demo-kruste': [
    {
      image: 'kruste-topf',
      title: 'Gusseiserner Brottopf',
      chf: 155,
      description:
        'Beim offenen Backtag möchte ich denselben Teig einmal im Topf und einmal auf dem Stein backen.',
      collective: true,
    },
    {
      image: 'kruste-korb',
      title: 'Ovales Gärkörbchen',
      chf: 32,
      description:
        'Unser nächstes Roggenbrot wird länglich. Das Körbchen hält den weichen Teig über Nacht in Form.',
    },
    {
      image: 'kruste-waage',
      title: 'Digitale Backwaage',
      chf: 45,
      description:
        'Eine zweite Waage für den Kurstisch, damit zwei Gruppen gleichzeitig ihren Sauerteig ansetzen können.',
    },
  ],
  'demo-noel': [
    {
      image: 'noel-stativ',
      title: 'Videostativ aus Carbon',
      chf: 395,
      description:
        'Für die langen Schwenks über den See wünsche ich mir ein ruhiges Stativ, das ich allein zum Drehort tragen kann.',
      collective: true,
    },
    {
      image: 'noel-led',
      title: 'Kompaktes LED-Licht',
      chf: 115,
      description:
        'In den kleinen Werkstätten drehe ich oft erst nach Feierabend. Dieses Licht passt noch in den Kamerarucksack.',
    },
    {
      image: 'noel-klappe',
      title: 'Filmklappe',
      chf: 29,
      description:
        'Wenn Bild und Ton getrennt aufgenommen werden, finde ich mit einem einzigen Klack im Schnitt die richtige Stelle.',
    },
  ],
  'demo-dachbeet': [
    {
      image: 'dachbeet-kasten',
      title: 'Balkonkasten aus Terrakotta',
      chf: 68,
      description:
        'Hier sollen unsere beiden alten Tomatensorten nebeneinander wachsen. Wir zählen bis September jede Frucht.',
      collective: true,
    },
    {
      image: 'dachbeet-kanne',
      title: 'Grüne Giesskanne mit Brause',
      chf: 39,
      description:
        'Die feine Brause lässt die frisch gesäten Radieschen in der Erde, wenn ich morgens die Beete giesse.',
    },
    {
      image: 'dachbeet-schere',
      title: 'Gartenschere',
      chf: 28,
      description:
        'Zum Geburtstag wünsche ich mir eine eigene Schere für die Kräuterernte. Die Küchenschere darf dann unten bleiben.',
      birthday: true,
    },
  ],
};

/** Auch ein bewusst geleertes oder deaktiviertes Profil behält seine Einstellungen. */
export async function seedWishlist(
  tx: DbLike,
  storage: Storage,
  uploaded: string[],
  creator_id: string,
  ownerId: string,
  handle: Profile['handle'],
) {
  await tx.$queryRaw`select id from creators where id = ${creator_id}::uuid for update`;
  if (
    (await tx.wishlist_settings.findUnique({ where: { creator_id } })) ||
    (await tx.wishes.findFirst({ where: { creator_id }, select: { id: true } }))
  )
    return;

  const { photo } = demoUploads(tx, storage, uploaded, creator_id, ownerId);
  await tx.wishlist_settings.create({ data: { creator_id, enabled: true } });
  for (const [position, wish] of products[handle].entries()) {
    const { image, title, chf, description, collective, birthday } = wish;
    const source = await photoSource(image + '.webp', 'wishes/');
    const media_id = await photo(source, title, 'public_image');
    await tx.wishes.create({
      data: {
        creator_id,
        title,
        description,
        position,
        media_id,
        currency: 'CHF',
        target_minor: chf * 100,
        collective,
        birthday,
      },
    });
  }
}
