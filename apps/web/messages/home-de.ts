export const homeDe = {
  home: {
    metaTitle: 'Ovateo – Verdiene mit deiner Arbeit, unter deinem Namen',
    metaDescription:
      'Mitgliedschaften, einzelne Beiträge, Trinkgeld, bezahlte Nachrichten und digitale Produkte auf deiner eigenen Seite. Für Fans: unabhängige Creator direkt unterstützen.',
    example: 'Beispiel',
    close: 'Schliessen',
    menuTitle: 'Menü',
    nav: {
      label: 'Hauptnavigation',
      home: 'Ovateo Startseite',
      menu: 'Menü öffnen',
      forCreators: 'Für Creator',
      membership: 'Mitgliedschaft',
      forFans: 'Für Fans',
      prices: 'Preise',
      discover: 'Entdecken',
      signIn: 'Anmelden',
      account: 'Mein Bereich',
      page: 'Meine Seite',
      create: 'Studio eröffnen',
    },
    hero: {
      title1: 'Verdiene mit',
      title2: 'deiner Arbeit.',
      title3: 'Unter deinem Namen.',
      lede: 'Mitgliedschaften, einzelne Beiträge, Trinkgeld, bezahlte Nachrichten und digitale Produkte: alles auf deiner Seite, mit einem Checkout.',
      start: 'Studio eröffnen',
      fans: 'Ovateo für Fans',
      films: 'Vier Beispielprofile',
      filmsHint: 'Vier erfundene Profile. Öffne eines.',
      open: (name: string, place: string, example: string) => `${name}, ${place}, ${example}. Profil öffnen`,
    },
    films: {
      pause: 'Filme anhalten',
      play: 'Filme abspielen',
    },
    manifest: {
      title: 'Was Ovateo ist',
      text: 'Ovateo stellt sich nicht zwischen dich und dein Publikum. Deine Seite trägt deinen Namen, deine Farbe und deine Preise. Bei jeder Zahlung siehst du, was ankommt, was Gebühr ist und wann ausgezahlt wird.',
    },
    ways: {
      title: 'Fünf Wege,',
      titleSecond: 'bezahlt zu werden.',
      lede: 'Nicht jeder Fan will ein Abo. Auf Ovateo entscheidest du bei jedem Beitrag neu, was er kostet und wer ihn sieht.',
      items: {
        membership: {
          name: 'Mitgliedschaft',
          text: 'Stufen mit eigenen Vorteilen, monatlich oder jährlich. Mitglieder können pausieren, wechseln oder kündigen.',
        },
        post: {
          name: 'Einzelner Beitrag',
          text: 'Ein Beitrag, ein Preis. Fans schalten ihn ohne Abo frei, eine E-Mail-Adresse genügt.',
        },
        tip: {
          name: 'Trinkgeld',
          text: 'Ein Dankeschön mit Nachricht. Wenn du streamst, erscheint es als Alert im Bild.',
        },
        message: {
          name: 'Bezahlte Nachricht',
          text: 'Fans schreiben dir direkt. Antwortest du nicht innert deiner Frist, geht das Geld zurück.',
        },
        product: {
          name: 'Digitales Produkt',
          text: 'Samples, Presets, Vorlagen oder ein Druck als Datei. Einmal bezahlt, dann zum Herunterladen bereit.',
        },
      },
      note: 'Die Preise sind Beispiele. Du legst sie selbst fest. Eigene Livestreams folgen später.',
    },
    glass: {
      title: 'Zeig, dass es',
      titleSecond: 'mehr gibt.',
      lede: 'Gesperrte Beiträge liegen hinter Milchglas. Fans sehen, dass dort etwas wartet. Das Original bleibt auf dem Server, bis jemand Zugang hat.',
      before: 'Ohne Zugang',
      beforeText: 'Titel, Vorschau und Preis sind sichtbar. Der Inhalt selbst nicht.',
      after: 'Mit Zugang',
      afterText:
        'Nach dem Kauf oder mit der passenden Mitgliedschaft löst sich das Milchglas auf, ohne dass die Seite neu lädt.',
      figure: (name: string) =>
        `Beispielbeitrag von ${name}: ohne Zugang hinter Milchglas, mit Zugang sichtbar.`,
      locked: (price: string) => `Für Mitglieder, einzeln ${price}`,
      unlock: 'Freischalten',
      open: 'Freigeschaltet',
    },
    fans: {
      title: 'Zu Gast in',
      titleSecond: 'ihren Studios.',
      lede: 'Schon beim ersten Take dabei sein. Fragen stellen, bevor die Folge erscheint. Auf Ovateo teilen Kreative ihre Arbeit mit den Menschen, die sie möglich machen.',
      create: 'Konto erstellen',
      account: 'Mein Bereich',
      discover: 'Creator entdecken',
      facts: [
        {
          name: 'Kaufen ohne Konto',
          text: 'Für einen einzelnen Beitrag genügt deine E-Mail-Adresse.',
        },
        {
          name: 'Bezahlen, wie es dir passt',
          text: 'Mit Karte, Apple Pay, Google Pay, TWINT oder Lastschrift.',
        },
        {
          name: 'Pausieren oder kündigen',
          text: 'Jederzeit unter «Mitgliedschaften» in deinem Konto.',
        },
      ],
    },
    calc: {
      title: 'Was bei dir',
      titleSecond: 'ankommt.',
      lede: (standard: string, pro: string, proPrice: string) =>
        `Ovateo behält ${standard} deiner Einnahmen, im Pro-Tarif für ${proPrice} im Monat noch ${pro}. Verschiebe die Regler und sieh, was das übers Jahr ausmacht.`,
      tips: 'Auf Trinkgeld verlangt Ovateo keine Plattformgebühr.',
      members: 'Zahlende Mitglieder',
      price: 'Preis im Monat',
      more: (rate: string) => `mehr im Jahr als bei ${rate} Plattformgebühr`,
      atOvateo: (rate: string) => `Bei Ovateo, ${rate}`,
      atOther: (rate: string) => `Bei ${rate} Gebühr`,
      perMonth: (amount: string) => `${amount} im Monat`,
      note: (rate: string) =>
        `Beispielrechnung im Standard-Tarif mit ${rate}, vor Zahlungsgebühren und Steuern.`,
    },
    studio: {
      title: 'Dein Studio',
      titleSecond: 'rechnet offen ab.',
      lede: 'Kein Guthaben, das irgendwo liegt, und keine Summe ohne Herkunft. Im Studio siehst du jede Zahlung einzeln.',
      rows: [
        {
          name: 'Einnahmen',
          text: 'Jede Zahlung mit Brutto, Zahlungsgebühr, Plattformgebühr und Netto.',
        },
        {
          name: 'Auszahlung',
          text: 'Täglich, wöchentlich oder monatlich auf dein Konto.',
        },
        {
          name: 'Zahlungsrettung',
          text: 'Schlägt eine Abbuchung fehl, versuchen wir es erneut und bitten das Mitglied um eine neue Zahlungsart.',
        },
        {
          name: 'Postfach',
          text: 'Nachrichten und bezahlte Fragen an einem Ort, mit Frist.',
        },
        {
          name: 'Stream-Alerts',
          text: 'Neue Mitglieder, Käufe und Trinkgeld als Einblendung in OBS oder Streamlabs.',
        },
        {
          name: 'Export',
          text: 'Mitglieder und Zahlungen als CSV, deine Inhalte als Datei.',
        },
      ],
    },
    start: {
      title: 'Dein Studio steht',
      titleSecond: 'in fünf Schritten.',
      steps: [
        'Wie deine Seite heisst und wo man sie findet.',
        'Musik, Kunst, Text, Stream oder etwas anderes.',
        'Beiträge, Mitgliedschaft, Trinkgeld, Postfach, Shop.',
        'Profilbild, Titelbild und deine Farbe.',
        'Eine erste Stufe oder ein Trinkgeld.',
      ],
      action: 'Studio eröffnen',
      note: 'Deine Seite bleibt ein Entwurf, bis du sie veröffentlichst.',
    },
    profile: {
      publicPost: (title: string) => `Öffentlicher Beitrag: ${title}`,
      members: 'Für Mitglieder',
    },
    footer: {
      studio: 'Dein Studio',
      fans: 'Für dich als Fan',
      about: 'Über Ovateo',
      imprint: 'Impressum',
      privacy: 'Datenschutz',
      terms: 'Nutzungsbedingungen',
      content: 'Inhaltsrichtlinie',
      language: 'Sprache',
      examples: 'Mit «Beispiel» markierte Profile sind erfunden. Sie zeigen, was auf Ovateo möglich ist.',
    },
  },
};
