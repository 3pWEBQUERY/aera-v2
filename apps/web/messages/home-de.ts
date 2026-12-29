export const homeDe = {
  home: {
    metaTitle: 'Ovateo – Mitgliedschaften und Shop für Creator',
    metaDescription:
      'Verkaufe Mitgliedschaften, Beiträge, Downloads und physische Produkte auf deiner eigenen Creator-Seite. Fans können dir kostenlos folgen und Trinkgeld geben.',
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
      studio: 'Studio',
      discover: 'Entdecken',
      signIn: 'Anmelden',
      account: 'Mein Bereich',
      page: 'Meine Seite',
      create: 'Studio eröffnen',
    },
    roadmap: {
      label: 'Roadmap',
      metaTitle: 'Ovateo Roadmap – Apps und neue Funktionen',
      title: 'Was kommt',
      accent: 'als Nächstes?',
      intro:
        'Ovateo gibt es schon im Web. Hier siehst du, an welchen Apps wir arbeiten und was wir für Creator und Fans planen.',
      jump: 'Zur Roadmap',
      heading: 'Unsere Roadmap',
      filter: 'Nach Status filtern',
      all: 'Alle',
      building: 'In Entwicklung',
      planned: 'Geplant',
      available: 'Verfügbar',
      note: 'Unsere Pläne können sich ändern. Veröffentlichungstermine geben wir bekannt, sobald sie feststehen.',
      ios: {
        title: 'iOS-App',
        text: 'Speichere Beiträge auf dem iPhone oder iPad zum Offline-Lesen und lass dich über neue Nachrichten informieren.',
      },
      mac: {
        title: 'Mac-App',
        text: 'Gestalte deine Seite auf dem Mac per Drag-and-drop und arbeite im Studio an deinen Entwürfen weiter.',
      },
      windows: {
        title: 'Windows-App',
        text: 'Schreibe und veröffentliche Beiträge am PC. Mit Strg + K springst du direkt zu den Werkzeugen im Studio.',
      },
      android: {
        title: 'Android-App',
        text: 'Wir planen eine eigene App für Android. Bis dahin kannst du Ovateo über den Browser auf deinem Startbildschirm ablegen.',
      },
      live: {
        title: 'Livestreams',
        text: 'Wir möchten dir ermöglichen, direkt auf deiner Ovateo-Seite live zu gehen und deine Fans ins Studio mitzunehmen.',
      },
      web: {
        title: 'Web-App',
        text: 'Entdecke Creator, werde Mitglied und lies Beiträge im Browser. Auf unterstützten Geräten kannst du die Web-App installieren.',
      },
    },
    hero: {
      label: 'Für unabhängige Creator',
      pricing: 'Ohne monatliche Grundgebühr starten',
      title1: 'Verdiene mit',
      title2: 'deiner Arbeit.',
      title3: 'Unter deinem Namen.',
      lede: 'Verkaufe Mitgliedschaften, Beiträge und Produkte zum Download oder Versand direkt an deine Fans. Auf deiner eigenen Seite, zu deinen Preisen.',
      start: 'Studio eröffnen',
      fans: 'Ovateo für Fans',
      films: 'Vier Beispielprofile',
      filmsHint: 'Film wählen, Profil öffnen',
      open: (name: string, place: string, example: string) => `${name}, ${place}, ${example}. Profil öffnen`,
    },
    films: {
      pause: 'Filme anhalten',
      play: 'Filme abspielen',
    },
    manifest: {
      title: 'Was Ovateo ist',
      text: 'Ovateo ist eine Plattform für unabhängige Creator. Auf deiner Seite können Fans dir kostenlos folgen, einzelne Werke kaufen oder Mitglied werden.',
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
      plan: 'Tarif',
      monthly: 'Pro Monat',
      platform: 'Plattformgebühr',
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
      titleSecond: 'im Überblick.',
      lede: 'Veröffentliche deine Arbeit, bleib mit deinen Fans in Kontakt und sieh bei jeder Zahlung, was du verdienst.',
      rows: [
        {
          name: 'Deine Seite',
          text: 'Zeige dein Logo, wähle deine Farben und verbinde deine eigene Domain.',
        },
        {
          name: 'Patreon-Umzug',
          text: 'Importiere deine Mitglieder per CSV, ordne ihre Stufen zu und lade sie persönlich ein. Sie schliessen auf Ovateo neu ab.',
        },
        {
          name: 'Highlights',
          text: 'Erstelle ab Pro aus langen Videos kurze Hochformat-Clips und passe den Ausschnitt an.',
        },
        {
          name: 'Team',
          text: 'Teile ab Pro die Arbeit auf und vergib Rollen für Redaktion, Postfach oder Finanzen.',
        },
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
