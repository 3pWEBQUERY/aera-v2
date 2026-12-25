import type { Locale } from '@/messages';

/**
 * Beispielprofile der Startseite: redaktioneller Inhalt, nicht aus der Datenbank. Personen, Arbeiten und Preise
 * sind erfunden und überall als «Beispiel» gekennzeichnet. Bilder und Filme liegen unter /beispiele.
 */

export type ExampleId = 'mira' | 'yuna' | 'kobalt' | 'zimmer';

/** Kurze stumme Schleife mit dem Standbild, auf dem sie beginnt und endet. */
export interface ExampleFilm {
  poster: string;
  video: string;
  /** Dieselbe Schleife für schmale Bildschirme. */
  videoSmall: string;
  /** Welcher Ausschnitt im schmalen Fenster zu sehen ist. */
  position: string;
}

export interface ExampleProfile {
  id: ExampleId;
  name: string;
  category: string;
  city: string;
  /** Querformat (4:3) für den Profil-Dialog. */
  photo: string;
  alt: string;
  film: ExampleFilm;
  intro: string;
  post: string;
  excerpt: string;
  member: string;
}

export type WayId = 'membership' | 'post' | 'tip' | 'message' | 'product';

export const WAY_IDS: WayId[] = ['membership', 'post', 'tip', 'message', 'product'];

export interface ExampleWay {
  profile: ExampleId;
  image: string;
  alt: string;
  /** Angebot mit Preis, z. B. «Studio-Pass, CHF 6 im Monat». */
  offer: string;
}

export interface ExampleContent {
  profiles: Record<ExampleId, ExampleProfile>;
  /** Die vier Filme im Kopf, in der Reihenfolge der Balken. */
  bars: ExampleId[];
  ways: Record<WayId, ExampleWay>;
  /** Der gesperrte Beitrag der Milchglas-Szene. */
  locked: {
    profile: ExampleId;
    title: string;
    excerpt: string;
    priceMinor: number;
    image: string;
    /** Eigene kleine, unscharfe Datei: das, was Fans ohne Zugang erhalten. */
    frosted: string;
    film: Pick<ExampleFilm, 'video' | 'videoSmall'>;
  };
  fan: { readonly image: string; readonly alt: string };
}

const FILES = '/beispiele';

function film(name: string, position: string): ExampleFilm {
  return {
    poster: `${FILES}/${name}-hoch.jpg`,
    video: `${FILES}/${name}.mp4`,
    videoSmall: `${FILES}/${name}-klein.mp4`,
    position,
  };
}

const PHOTOS: Record<ExampleId, string> = {
  mira: `${FILES}/mira-vale.jpg`,
  yuna: `${FILES}/yuna-park.jpg`,
  kobalt: `${FILES}/atelier-kobalt.jpg`,
  zimmer: `${FILES}/zimmerlautstaerke.jpg`,
};

const FILMS: Record<ExampleId, ExampleFilm> = {
  mira: film('mira-vale', '42% 50%'),
  yuna: film('yuna-park', '50% 50%'),
  kobalt: film('atelier-kobalt', '58% 62%'),
  zimmer: film('zimmerlautstaerke', '62% 42%'),
};

const WAY_IMAGES: Record<WayId, string> = {
  membership: `${FILES}/weg-mitgliedschaft.jpg`,
  post: `${FILES}/weg-beitrag.jpg`,
  tip: `${FILES}/weg-trinkgeld.jpg`,
  message: `${FILES}/weg-nachricht.jpg`,
  product: `${FILES}/weg-produkt.jpg`,
};

const LOCKED_FILES = {
  image: `${FILES}/kontaktbogen.jpg`,
  frosted: `${FILES}/kontaktbogen-milchglas.jpg`,
  film: { video: `${FILES}/kontaktbogen.mp4`, videoSmall: `${FILES}/kontaktbogen-klein.mp4` },
} as const;

const FAN_IMAGE = `${FILES}/fan-tram.jpg`;

const de: ExampleContent = {
  profiles: {
    mira: {
      id: 'mira',
      name: 'Mira Vale',
      category: 'Musik',
      city: 'Zürich',
      photo: PHOTOS.mira,
      alt: 'Mira sitzt mit Kopfhörern und geschlossenen Augen am Synthesizer, über ihr leuchtet eine Wandlampe.',
      film: FILMS.mira,
      intro:
        'Ich sammle Geräusche auf dem Heimweg und baue daraus Tracks. Hier kannst du hören, woher eine Idee kommt, bevor sie auf einer Platte landet.',
      post: 'Wie ein Tram zum Bass wurde',
      excerpt:
        'Am Bellevue quietscht die letzte Kurve der Linie 11 in einem erstaunlich sauberen Ton. Ich habe die Aufnahme zwei Oktaven tiefer gelegt. Das Rumpeln darunter blieb drin. Erst als ich die Kick wieder stummgeschaltet habe, klang das Stück nach der Nacht, in der es entstanden ist.',
      member: 'Studio-Notizen, frühe Demos und die Geschichten hinter meinen Samples.',
    },
    yuna: {
      id: 'yuna',
      name: 'Yuna Park',
      category: 'Fotografie',
      city: 'Basel',
      photo: PHOTOS.yuna,
      alt: 'Yuna hält eine analoge Kamera vors Auge, hinter ihr ein Hof zwischen Betonfassaden.',
      film: FILMS.yuna,
      intro:
        'Mich interessieren die Minuten, in denen eine Stadt kurz innehält. Ich fotografiere auf Film und zeige hier auch die Bilder, die es nie in eine Serie schaffen.',
      post: 'Drei Minuten an der Ecke',
      excerpt:
        'Das erste Bild zeigt nur Beton. Beim zweiten läuft eine Hand durch den unteren Bildrand. Auf dem dritten trifft der Schatten eines Fahrrads genau die Fuge der Fassade. Ich hätte nach dem ersten weitergehen können. Die beiden anderen sind der Grund, weshalb ich geblieben bin.',
      member: 'Kontaktbögen, Bildbesprechungen und Einblicke in die Dunkelkammer.',
    },
    kobalt: {
      id: 'kobalt',
      name: 'Atelier Kobalt',
      category: 'Kunst',
      city: 'Bern',
      photo: PHOTOS.kobalt,
      alt: 'Zwei Hände ziehen kobaltblaue Farbe mit einer Rakel über ein Sieb.',
      film: FILMS.kobalt,
      intro:
        'In unserer Berner Werkstatt drucken wir kleine Editionen von Hand. Hier zeigen wir, was zwischen dem ersten Farbmuster und dem fertigen Blatt passiert.',
      post: 'Warum wir den Fehldruck behalten',
      excerpt:
        'Beim zweiten Durchgang ist das Papier drei Millimeter verrutscht. Neben dem Blau stand plötzlich ein heller Streifen. Wir haben ihn in die nächste Zeichnung übernommen. Die ganze neue Auflage hat jetzt diese kleine Pause zwischen den Farben.',
      member: 'Werkstattbriefe, Farbrezepte und ein erster Blick auf neue Editionen.',
    },
    zimmer: {
      id: 'zimmer',
      name: 'Zimmerlautstärke',
      category: 'Podcasts',
      city: 'Hamburg',
      photo: PHOTOS.zimmer,
      alt: 'Zwei Podcaster lachen an einem Holztisch vor ihren Mikrofonen.',
      film: FILMS.zimmer,
      intro:
        'Wir sind Joris und Finn. Nach der letzten Frage läuft unser Mikrofon oft noch weiter. Hier landen die Nachgespräche und die Notizen zu unseren Folgen.',
      post: 'Die Frage nach dem letzten Song',
      excerpt:
        'Unser Gast hat eine ganze Minute überlegt, welcher Song nach einem Konzert im leeren Saal laufen sollte. Normalerweise kürzen wir solche Pausen. Diesmal haben wir sie stehen lassen. Die Antwort war ein Lied, das seine Schwester ihm als Kind auf Kassette aufgenommen hatte.',
      member: 'Nachgespräche, Hörerfragen und die Musikauswahl zu jeder Folge.',
    },
  },
  bars: ['kobalt', 'mira', 'yuna', 'zimmer'],
  ways: {
    membership: {
      profile: 'mira',
      image: WAY_IMAGES.membership,
      alt: 'Mira lächelt in ihrem Studio, die Kopfhörer um den Hals, eine Hand auf dem Keyboard.',
      offer: 'Studio-Pass, CHF 6 im Monat',
    },
    post: {
      profile: 'yuna',
      image: WAY_IMAGES.post,
      alt: 'Der Schatten eines Fahrrads fällt auf eine Betonwand, genau auf die Fuge.',
      offer: '«Drei Minuten an der Ecke», CHF 2',
    },
    tip: {
      profile: 'zimmer',
      image: WAY_IMAGES.tip,
      alt: 'Zwei Mikrofone, Kaffeetassen und Kopfhörer auf einem Holztisch.',
      offer: 'CHF 5 und ein Danke nach der Folge',
    },
    message: {
      profile: 'kobalt',
      image: WAY_IMAGES.message,
      alt: 'Farbgläser in Blau, Lachs und Grün neben frisch bedruckten Blättern auf dem Werkstatttisch.',
      offer: 'Eine Frage zum Farbrezept, CHF 5',
    },
    product: {
      profile: 'mira',
      image: WAY_IMAGES.product,
      alt: 'Ein Aufnahmegerät mit Kopfhörern liegt nachts auf einem Tramsitz.',
      offer: 'Sample-Paket «Nachtbus», CHF 12',
    },
  },
  locked: {
    profile: 'yuna',
    title: 'Kontaktbogen: Drei Minuten an der Ecke',
    excerpt: 'Alle Bilder der Rolle, mit meinen Markierungen und den zwei, die ich verworfen habe.',
    priceMinor: 200,
    ...LOCKED_FILES,
  },
  fan: {
    image: FAN_IMAGE,
    alt: 'Eine Frau sitzt abends im Tram, hört über Kopfhörer zu und lächelt auf ihr Handy.',
  },
};

const en: ExampleContent = {
  profiles: {
    mira: {
      ...de.profiles.mira,
      category: 'Music',
      city: 'Zurich',
      alt: 'Mira sits at her synthesizer with headphones on and her eyes closed, a wall lamp glowing above her.',
      intro:
        'I collect sounds on my way home and build tracks from them. Here you can hear where an idea comes from before it ends up on a record.',
      post: 'How a tram became a bass line',
      excerpt:
        'At Bellevue, the last curve of line 11 squeals in a surprisingly clean tone. I dropped the recording two octaves. The rumble underneath stayed in. Only when I muted the kick again did the piece sound like the night it was made in.',
      member: 'Studio notes, early demos and the stories behind my samples.',
    },
    yuna: {
      ...de.profiles.yuna,
      category: 'Photography',
      alt: 'Yuna raises an analogue camera to her eye, a courtyard between concrete facades behind her.',
      intro:
        'I am interested in the minutes when a city pauses for a moment. I shoot on film and also show the pictures here that never make it into a series.',
      post: 'Three minutes on the corner',
      excerpt:
        'The first picture shows only concrete. In the second, a hand passes through the bottom edge. In the third, the shadow of a bicycle hits the joint of the facade exactly. I could have walked on after the first. The other two are the reason I stayed.',
      member: 'Contact sheets, picture reviews and glimpses into the darkroom.',
    },
    kobalt: {
      ...de.profiles.kobalt,
      category: 'Art',
      alt: 'Two hands pull cobalt blue ink across a screen with a squeegee.',
      intro:
        'In our Bern workshop we print small editions by hand. Here we show what happens between the first colour sample and the finished sheet.',
      post: 'Why we keep the misprint',
      excerpt:
        'On the second pass the paper slipped by three millimetres. Suddenly there was a light stripe next to the blue. We carried it into the next drawing. The whole new edition now has this small pause between the colours.',
      member: 'Workshop letters, colour recipes and a first look at new editions.',
    },
    zimmer: {
      ...de.profiles.zimmer,
      category: 'Podcasts',
      alt: 'Two podcasters laugh at a wooden table in front of their microphones.',
      intro:
        'We are Joris and Finn. After the last question our microphone often keeps running. This is where the after-talks and the notes on our episodes end up.',
      post: 'The question about the last song',
      excerpt:
        'Our guest thought for a whole minute about which song should play after a concert in an empty hall. Usually we cut pauses like that. This time we left it in. The answer was a song his sister had taped for him as a child.',
      member: 'After-talks, listener questions and the music for every episode.',
    },
  },
  bars: de.bars,
  ways: {
    membership: {
      ...de.ways.membership,
      alt: 'Mira smiles in her studio, headphones around her neck, one hand on the keyboard.',
      offer: 'Studio pass, CHF 6 a month',
    },
    post: {
      ...de.ways.post,
      alt: 'The shadow of a bicycle falls on a concrete wall, right on the joint.',
      offer: '“Three minutes on the corner”, CHF 2',
    },
    tip: {
      ...de.ways.tip,
      alt: 'Two microphones, coffee mugs and headphones on a wooden table.',
      offer: 'CHF 5 and a thank-you after the episode',
    },
    message: {
      ...de.ways.message,
      alt: 'Jars of blue, salmon and green ink next to freshly printed sheets on the workshop table.',
      offer: 'A question about the ink recipe, CHF 5',
    },
    product: {
      ...de.ways.product,
      alt: 'A field recorder with headphones lies on a tram seat at night.',
      offer: 'Sample pack “Night Bus”, CHF 12',
    },
  },
  locked: {
    ...de.locked,
    title: 'Contact sheet: Three minutes on the corner',
    excerpt: 'Every frame of the roll, with my marks and the two I threw out.',
  },
  fan: {
    ...de.fan,
    alt: 'A woman sits on a tram in the evening, listening on earphones and smiling at her phone.',
  },
};

const fr: ExampleContent = {
  profiles: {
    mira: {
      ...de.profiles.mira,
      category: 'Musique',
      city: 'Zurich',
      alt: "Mira s'assied à son synthétiseur avec un casque et les yeux fermés, une lampe de mur qui brille au-dessus d'elle.",
      intro:
        "Je collectionne des sons sur mon chemin et construis des pistes d'eux. Ici, vous pouvez entendre d'où vient une idée avant qu'elle ne finisse sur un disque.",
      post: 'Comment un tram est devenu une ligne de basse',
      excerpt:
        "À Bellevue, la dernière courbe de la ligne 11 de tonalité étonnamment propre. J'ai laissé tomber l'enregistrement de deux octaves. Le grondement en dessous est resté dedans. Seulement quand j'ai bousculé le coup de pied à nouveau a fait le bruit de la pièce comme la nuit où elle a été faite.",
      member: 'Des notes de studio, des démos et les histoires derrière mes échantillons.',
    },
    yuna: {
      ...de.profiles.yuna,
      category: 'Photographie',
      alt: "Yuna soulève une caméra analogique à l'œil, une cour entre façades en béton derrière elle.",
      intro:
        "Je suis intéressé par les minutes où une ville s'arrête un moment. Je tourne sur le film et aussi montrer les photos ici qui ne font jamais en une série.",
      post: 'Trois minutes au coin',
      excerpt:
        "La première image ne montre que du béton. Dans la seconde, une main passe par le bord inférieur. Dans la troisième, l'ombre d'un vélo frappe exactement le joint de la façade. J'aurais pu marcher après le premier. Les deux autres sont la raison pour laquelle je suis resté.",
      member: "Feuilles de contact, critiques d'images et aperçus dans la chambre noire.",
    },
    kobalt: {
      ...de.profiles.kobalt,
      category: 'Art.',
      alt: "Deux mains tirent l'encre bleu cobalt sur un écran avec une raclée.",
      intro:
        'Dans notre atelier de Berne, nous imprimons des petites éditions à la main. Ici, nous montrons ce qui se passe entre le premier échantillon de couleur et la feuille finie.',
      post: 'Pourquoi nous gardons la mauvaise impression',
      excerpt:
        "Au deuxième passage, le papier a glissé de trois millimètres. Soudain il y avait une bande légère à côté du bleu. Nous l'avons porté dans le dessin suivant. Toute la nouvelle édition a maintenant cette petite pause entre les couleurs.",
      member:
        "Des lettres d'atelier, des recettes en couleurs et un premier regard sur de nouvelles éditions.",
    },
    zimmer: {
      ...de.profiles.zimmer,
      category: 'Podcasts',
      alt: "Deux podcasters se moquent d'une table en bois devant leurs microphones.",
      intro:
        "Nous sommes Joris et Finn. Après la dernière question, notre microphone continue souvent de fonctionner. C'est là que les post-parleurs et les notes sur nos épisodes finissent.",
      post: 'La question sur la dernière chanson',
      excerpt:
        "Notre invité a pensé pendant une minute à quelle chanson devrait jouer après un concert dans une salle vide. Habituellement, nous coupons des pauses comme ça. Cette fois nous l'avons laissé dedans. La réponse était une chanson que sa soeur avait enregistrée pour lui comme un enfant.",
      member: "After-talks, questions de l'auditeur et la musique pour chaque épisode.",
    },
  },
  bars: de.bars,
  ways: {
    membership: {
      ...de.ways.membership,
      alt: 'Mira sourit dans son studio, casque autour de son cou, une main sur le clavier.',
      offer: 'Pass studio, CHF 6 par mois',
    },
    post: {
      ...de.ways.post,
      alt: "L'ombre d'un vélo tombe sur un mur en béton, à droite sur le joint.",
      offer: 'Trois minutes au coin, CHF 2',
    },
    tip: {
      ...de.ways.tip,
      alt: 'Deux microphones, tasses à café et écouteurs sur une table en bois.',
      offer: "CHF 5 et un merci après l'épisode",
    },
    message: {
      ...de.ways.message,
      alt: "Jarres d'encre bleue, de saumon et verte à côté de feuilles fraîchement imprimées sur la table de l'atelier.",
      offer: "Une question sur la recette d'encre, CHF 5",
    },
    product: {
      ...de.ways.product,
      alt: 'Un enregistreur de terrain avec casque se trouve sur un siège de tramway la nuit.',
      offer: "Boîte d'échantillons -Nuit Bus, CHF 12",
    },
  },
  locked: {
    ...de.locked,
    title: 'Fiche de contact: Trois minutes au coin',
    excerpt: "Chaque cadre du rouleau, avec mes marques et les deux que j'ai jetés.",
  },
  fan: {
    ...de.fan,
    alt: "Une femme s'assoit sur un tram le soir, écoutant les écouteurs et souriant à son téléphone.",
  },
};

const it: ExampleContent = {
  profiles: {
    mira: {
      ...de.profiles.mira,
      category: 'Musica',
      city: 'Zurigo',
      alt: 'Mira siede al suo sintetizzatore con le cuffie e i suoi occhi chiusi, una lampada da parete che brilla sopra di lei.',
      intro:
        "Raccolgo suoni mentre torno a casa e costruisco tracce da loro. Qui puoi sentire da dove viene un'idea prima che finisca su un record.",
      post: 'Come un tram è diventato una linea di basso',
      excerpt:
        "A Bellevue, l'ultima curva della linea 11 squeals in un tono sorprendentemente pulito. Ho lasciato cadere la registrazione due ottave. Il rumble sotto è rimasto dentro. Solo quando ho morso il calcio ha suonato di nuovo il pezzo come la notte in cui è stato fatto.",
      member: 'Note di studio, demo presto e le storie dietro i miei campioni.',
    },
    yuna: {
      ...de.profiles.yuna,
      category: 'Fotografia',
      alt: 'Yuna solleva una telecamera analogica al suo occhio, un cortile tra facciate concrete dietro di lei.',
      intro:
        'Sono interessato ai minuti in cui una città si ferma per un momento. Sparo sul film e mostrerò anche le immagini qui che non lo fanno mai in una serie.',
      post: "Tre minuti all'angolo",
      excerpt:
        "Nella seconda, una mano passa attraverso il bordo inferiore. Nel terzo, l'ombra di una bicicletta colpisce esattamente l'articolazione della facciata. Avrei potuto camminare dopo il primo. Le altre due sono la ragione per cui sono rimasto.",
      member: 'Le schede di contatto, le recensioni di immagini e gli scorci nella camera oscura.',
    },
    kobalt: {
      ...de.profiles.kobalt,
      category: 'Arte',
      alt: "Due mani tirano l'inchiostro blu cobalto su uno schermo con uno squeegee.",
      intro:
        'Nel nostro laboratorio di Berna stampiamo piccole edizioni a mano, qui mostriamo cosa succede tra il primo campione di colore e il foglio finito.',
      post: 'Perché teniamo la cattiva impronta',
      excerpt:
        "Sul secondo passo la carta scivolava di tre millimetri, improvvisamente c'era una striscia leggera accanto al blu. L'abbiamo portata nel prossimo disegno. L'intera nuova edizione ha ora questa piccola pausa tra i colori.",
      member: 'Lettere di laboratorio, ricette a colori e un primo sguardo alle nuove edizioni.',
    },
    zimmer: {
      ...de.profiles.zimmer,
      category: 'Podcasts',
      alt: 'Due podcasters ridono su un tavolo di legno davanti ai loro microfoni.',
      intro:
        "Siamo Joris e Finn. Dopo l'ultima domanda il nostro microfono spesso continua a correre, ecco dove finiscono i post-parto e le note sui nostri episodi.",
      post: "La domanda sull'ultima canzone",
      excerpt:
        "Il nostro ospite ha pensato per un minuto intero su quale canzone dovrebbe suonare dopo un concerto in una sala vuota. Di solito abbiamo tagliato le pause in quel modo. Questa volta l'abbiamo lasciato dentro. La risposta era una canzone che sua sorella aveva registrato per lui come un bambino.",
      member: 'After-talks, domande ascoltatori e la musica per ogni episodio.',
    },
  },
  bars: de.bars,
  ways: {
    membership: {
      ...de.ways.membership,
      alt: 'Mira sorride nel suo studio, le cuffie intorno al collo, una mano sulla tastiera.',
      offer: 'Studio pass, CHF 6 al mese',
    },
    post: {
      ...de.ways.post,
      alt: "L'ombra di una bicicletta cade su un muro di cemento, proprio sul giunto.",
      offer: '“Tre minuti all’angolo”, CHF 2',
    },
    tip: {
      ...de.ways.tip,
      alt: 'Due microfoni, tazze di caffè e cuffie su un tavolo in legno.',
      offer: "CHF 5 e un ringraziamento dopo l'episodio",
    },
    message: {
      ...de.ways.message,
      alt: 'Vasi di inchiostro blu, salmone e verde accanto a fogli appena stampati sul tavolo da officina.',
      offer: "Una domanda sulla ricetta dell'inchiostro, CHF 5",
    },
    product: {
      ...de.ways.product,
      alt: 'Un registratore di campo con cuffie si trova su un sedile del tram di notte.',
      offer: 'Sample pack “Night Bus”, CHF 12',
    },
  },
  locked: {
    ...de.locked,
    title: "Scheda di contatto: Tre minuti all'angolo",
    excerpt: 'Ogni fotogramma del rotolo, con i miei segni e i due che ho buttato fuori.',
  },
  fan: {
    ...de.fan,
    alt: 'Una donna siede su un tram la sera, ascoltando su auricolari e sorridendo al suo telefono.',
  },
};

const es: ExampleContent = {
  profiles: {
    mira: {
      ...de.profiles.mira,
      category: 'Música',
      city: 'Zúrich',
      alt: 'Mira se sienta en su sintetizador con audífonos y sus ojos cerrados, una lámpara de pared que brilla sobre ella.',
      intro:
        'Recojo sonidos en mi camino a casa y construyo pistas de ellos. Aquí puedes escuchar de dónde viene una idea antes de que termine en un registro.',
      post: 'Cómo un tranvía se convirtió en una línea de bajo',
      excerpt:
        'En Bellevue, la última curva de la línea 11 squeals en un tono sorprendentemente limpio. Se me cayó la grabación dos octavas. El ruido debajo se quedó adentro. Sólo cuando me moleté la patada de nuevo hizo el sonido de la pieza como la noche en que se hizo.',
      member: 'Notas de estudio, demos temprano y las historias detrás de mis muestras.',
    },
    yuna: {
      ...de.profiles.yuna,
      category: 'Fotografía',
      alt: 'Yuna levanta una cámara analógica a su ojo, un patio entre fachadas de hormigón detrás de ella.',
      intro:
        'Estoy interesado en los minutos en que una ciudad pausa por un momento. Disparo en la película y también mostrar las fotos aquí que nunca lo hacen en una serie.',
      post: 'Tres minutos en la esquina',
      excerpt:
        'La primera imagen muestra sólo hormigón. En la segunda, una mano pasa por el borde inferior. En la tercera, la sombra de una bicicleta golpea la articulación de la fachada exactamente. Pude haber caminado después de la primera. Las otras dos son la razón por la que me quedé.',
      member: 'Sábanas de contacto, revisiones de imágenes y vislumbramientos en el cuarto oscuro.',
    },
    kobalt: {
      ...de.profiles.kobalt,
      category: 'Arte',
      alt: 'Dos manos tiran tinta azul cobalto a través de una pantalla con un squeegee.',
      intro:
        'En nuestro taller de Berna imprimimos pequeñas ediciones a mano. Aquí mostramos lo que sucede entre la primera muestra de color y la hoja terminada.',
      post: '¿Por qué guardamos la huella equivocada?',
      excerpt:
        'En el segundo paso el papel se deslizaba por tres milímetros. De repente había una raya de luz al lado del azul. Lo llevamos en el siguiente dibujo. Toda la nueva edición ahora tiene esta pequeña pausa entre los colores.',
      member: 'Cartas de taller, recetas de color y una primera mirada a nuevas ediciones.',
    },
    zimmer: {
      ...de.profiles.zimmer,
      category: 'Podcasts',
      alt: 'Dos podcasters se ríen de una mesa de madera frente a sus micrófonos.',
      intro:
        'Somos Joris y Finn. Después de la última pregunta nuestro micrófono a menudo sigue funcionando. Aquí es donde terminan las notas y las notas de nuestros episodios.',
      post: 'La pregunta sobre la última canción',
      excerpt:
        'Nuestro invitado pensó durante todo un minuto sobre qué canción debe tocar después de un concierto en un pasillo vacío. Por lo general cortamos pausas así. Esta vez lo dejamos adentro. La respuesta fue una canción que su hermana había grabado para él como un niño.',
      member: 'Después de hablar, preguntas del oyente y la música para cada episodio.',
    },
  },
  bars: de.bars,
  ways: {
    membership: {
      ...de.ways.membership,
      alt: 'Mira sonríe en su estudio, auriculares alrededor de su cuello, una mano en el teclado.',
      offer: 'Paso de estudio, CHF 6 al mes',
    },
    post: {
      ...de.ways.post,
      alt: 'La sombra de una bicicleta cae sobre una pared de hormigón, justo en la articulación.',
      offer: '“Tres minutos en la esquina”, CHF 2',
    },
    tip: {
      ...de.ways.tip,
      alt: 'Dos micrófonos, tazas de café y auriculares en una mesa de madera.',
      offer: 'CHF 5 y un agradecimiento después del episodio',
    },
    message: {
      ...de.ways.message,
      alt: 'Jarras de tinta azul, salmón y verde junto a hojas recién impresas en la mesa del taller.',
      offer: 'Una pregunta sobre la receta de tinta, CHF 5',
    },
    product: {
      ...de.ways.product,
      alt: 'Una grabadora de campo con auriculares se encuentra en un asiento de tranvía por la noche.',
      offer: 'Paquete de muestras «Bus nocturno», CHF 12',
    },
  },
  locked: {
    ...de.locked,
    title: 'Hoja de contacto: Tres minutos en la esquina',
    excerpt: 'Cada marco del rollo, con mis marcas y los dos que arrojé.',
  },
  fan: {
    ...de.fan,
    alt: 'Una mujer se sienta en un tranvía por la noche, escuchando los auriculares y sonriendo a su teléfono.',
  },
};

const pt: ExampleContent = {
  profiles: {
    mira: {
      ...de.profiles.mira,
      category: 'Música',
      city: 'Zurique',
      alt: 'Mira senta-se em seu sintetizador com fones de ouvido e seus olhos fechados, uma lâmpada de parede brilhando sobre ela.',
      intro:
        'Eu coleciono sons no caminho para casa e construo faixas deles. Aqui você pode ouvir de onde uma idéia vem antes que ela acabe em um registro.',
      post: 'Como um bonde se tornou uma linha de baixo',
      excerpt:
        'Em Bellevue, a última curva da linha 11 guincha em um tom surpreendentemente limpo. Eu deixei cair a gravação de duas oitavas. O barulho embaixo ficou dentro. Só quando eu silenciado o chute novamente fez o som da peça como a noite em que foi feita.',
      member: 'Notas de estúdio, demos iniciais e as histórias por trás das minhas amostras.',
    },
    yuna: {
      ...de.profiles.yuna,
      category: 'Fotografia',
      alt: 'Yuna levanta uma câmera analógica para seus olhos, um pátio entre fachadas de concreto atrás dela.',
      intro:
        'Estou interessado nos minutos em que uma cidade pausa por um momento. Eu tiro em filme e também mostrar as fotos aqui que nunca fazem parte de uma série.',
      post: 'Três minutos na esquina',
      excerpt:
        'A primeira imagem mostra apenas concreto. Na segunda, uma mão passa pela borda inferior. Na terceira, a sombra de uma bicicleta atinge o conjunto da fachada exatamente. Eu poderia ter caminhado depois do primeiro. Os outros dois são a razão pela qual eu fiquei.',
      member: 'Folhas de contato, resenhas de imagens e vislumbres na sala escura.',
    },
    kobalt: {
      ...de.profiles.kobalt,
      category: 'Arte',
      alt: 'Duas mãos puxam tinta azul de cobalto através de uma tela com um guincho.',
      intro:
        'Na nossa oficina de Berna imprimimos pequenas edições à mão. Aqui mostramos o que acontece entre a primeira amostra colorida e a folha finalizada.',
      post: 'Por que mantemos a impressão errada?',
      excerpt:
        'Na segunda passagem, o papel escorregou por três milímetros. Subitamente, havia uma faixa de luz ao lado do azul. Levamo-lo para o próximo desenho. Toda a nova edição tem agora esta pequena pausa entre as cores.',
      member: 'Cartas de oficina, receitas coloridas e um primeiro olhar para novas edições.',
    },
    zimmer: {
      ...de.profiles.zimmer,
      category: 'Podcasts',
      alt: 'Dois podcasters riem de uma mesa de madeira na frente de seus microfones.',
      intro:
        'Nós somos Joris e Finn. Depois da última pergunta, nosso microfone muitas vezes continua rodando. É aqui que as conversas e as anotações sobre nossos episódios acabam.',
      post: 'A pergunta sobre a última canção',
      excerpt:
        'Nosso convidado pensou por um minuto inteiro sobre qual música deveria tocar depois de um concerto em um corredor vazio. Normalmente cortamos pausas como essa. Desta vez nós deixamos dentro. A resposta era uma canção que sua irmã tinha gravado para ele quando criança.',
      member: 'Depois de falar, ouvir perguntas e a música para cada episódio.',
    },
  },
  bars: de.bars,
  ways: {
    membership: {
      ...de.ways.membership,
      alt: 'Mira sorri em seu estúdio, fones de ouvido ao redor do pescoço, uma mão no teclado.',
      offer: 'Studio pass, CHF 6 por mês',
    },
    post: {
      ...de.ways.post,
      alt: 'A sombra de uma bicicleta cai sobre uma parede de concreto, mesmo na junta.',
      offer: '“Três minutos na esquina”, CHF 2',
    },
    tip: {
      ...de.ways.tip,
      alt: 'Dois microfones, canecas de café e fones de ouvido numa mesa de madeira.',
      offer: 'CHF 5 e um obrigado depois do episódio',
    },
    message: {
      ...de.ways.message,
      alt: 'Jarros de azul, salmão e tinta verde ao lado de folhas recém impressas na mesa da oficina.',
      offer: 'Uma pergunta sobre a receita de tinta, CHF 5',
    },
    product: {
      ...de.ways.product,
      alt: 'Um gravador de campo com fones de ouvido está em um assento de bonde à noite.',
      offer: 'Embalagem de amostras “Night Bus”, CHF 12',
    },
  },
  locked: {
    ...de.locked,
    title: 'Folha de contato: Três minutos na esquina',
    excerpt: 'Cada quadro do rolo, com as minhas marcas e as duas que deitei fora.',
  },
  fan: {
    ...de.fan,
    alt: 'Uma mulher senta - se num bonde à noite, ouvindo fones de ouvido e sorrindo para o telefone.',
  },
};

const nl: ExampleContent = {
  profiles: {
    mira: {
      ...de.profiles.mira,
      category: 'Muziek',
      city: 'Zürich',
      alt: 'Mira zit aan haar synthesizer met koptelefoon aan en haar ogen dicht, een wandlamp die boven haar gloeit.',
      intro:
        'Ik verzamel geluiden op mijn weg naar huis en maak nummers van hen. Hier kun je horen waar een idee vandaan komt voordat het op een plaat eindigt.',
      post: 'Hoe een tram een baslijn werd',
      excerpt:
        'Bij Bellevue piept de laatste bocht van lijn 11 in een verrassend schone toon. Ik liet de opname twee octaven vallen. De rommel eronder bleef erin. Pas toen ik de trap weer dempte, klonk het stuk als de nacht waarin het werd gemaakt.',
      member: "Studio notities, vroege demo's en de verhalen achter mijn samples.",
    },
    yuna: {
      ...de.profiles.yuna,
      category: 'Fotografie',
      alt: 'Yuna heft een analoge camera op haar oog, een binnenplaats tussen betonnen gevels achter haar.',
      intro:
        "Ik ben geïnteresseerd in de minuten waarin een stad even pauzeert. Ik maak op film en laat hier ook de foto's zien die er nooit een serie van maken.",
      post: 'Drie minuten op de hoek',
      excerpt:
        'De eerste foto toont alleen beton. In de tweede, een hand gaat door de onderste rand. In de derde, de schaduw van een fiets raakt de joint van de gevel precies. Ik had kunnen lopen na de eerste. De andere twee zijn de reden dat ik bleef.',
      member: "Contactbladen, foto's en blikken in de donkere kamer.",
    },
    kobalt: {
      ...de.profiles.kobalt,
      category: 'Kunst',
      alt: 'Twee handen trekken kobaltblauwe inkt over een scherm met een piepje.',
      intro:
        'In onze Bern workshop printen we kleine edities met de hand. Hier laten we zien wat er gebeurt tussen het eerste kleurmonster en het afgewerkte blad.',
      post: 'Waarom houden we de misprint?',
      excerpt:
        'Op de tweede pas gleed het papier drie millimeter uit. Plotseling was er een lichte streep naast het blauw. We droegen het in de volgende tekening. De hele nieuwe editie heeft nu deze kleine pauze tussen de kleuren.',
      member: 'Workshopbrieven, kleurrecepten en een eerste blik op nieuwe edities.',
    },
    zimmer: {
      ...de.profiles.zimmer,
      category: 'Podcasts',
      alt: 'Twee podcasters lachen om een houten tafel voor hun microfoons.',
      intro:
        'Wij zijn Joris en Finn. Na de laatste vraag blijft onze microfoon vaak draaien. Hier komen de na-praatjes en de aantekeningen op onze afleveringen terecht.',
      post: 'De vraag over het laatste nummer',
      excerpt:
        'Onze gast dacht een hele minuut aan welk liedje zou moeten spelen na een concert in een lege zaal. Meestal knippen we pauzes zoals dat. Deze keer hebben we het erin gelaten. Het antwoord was een liedje dat zijn zus als kind voor hem had opgenomen.',
      member: 'After-talks, luisteraarsvragen en de muziek voor elke aflevering.',
    },
  },
  bars: de.bars,
  ways: {
    membership: {
      ...de.ways.membership,
      alt: 'Mira glimlacht in haar studio, hoofdtelefoon om haar nek, een hand op het toetsenbord.',
      offer: 'Studiopas, CHF 6 per maand',
    },
    post: {
      ...de.ways.post,
      alt: 'De schaduw van een fiets valt op een betonnen muur, recht op de gewricht.',
      offer: 'Drie minuten op de hoek, CHF 2',
    },
    tip: {
      ...de.ways.tip,
      alt: 'Twee microfoons, koffie mokken en koptelefoons op een houten tafel.',
      offer: 'CHF 5 en een bedankje na de aflevering',
    },
    message: {
      ...de.ways.message,
      alt: 'Potten blauw, zalm en groene inkt naast vers bedrukte vellen op de werkplaatstafel.',
      offer: 'Een vraag over het inktrecept, CHF 5',
    },
    product: {
      ...de.ways.product,
      alt: "Een veldrecorder met koptelefoon ligt 's nachts op een tramstoel.",
      offer: 'Sample pack "Nachtbus," CHF 12',
    },
  },
  locked: {
    ...de.locked,
    title: 'Contactformulier: Drie minuten op de hoek',
    excerpt: 'Elk frame van de rol, met mijn markeringen en de twee die ik eruit gooide.',
  },
  fan: {
    ...de.fan,
    alt: "Een vrouw zit 's avonds op een tram, luistert op een oortelefoon en lacht naar haar telefoon.",
  },
};

export const examples: Record<Locale, ExampleContent> = { de, en, fr, it, es, pt, nl };
