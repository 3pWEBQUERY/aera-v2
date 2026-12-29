export const homeNl = {
  home: {
    metaTitle: 'Ovateo – Lidmaatschappen en een webshop voor makers',
    metaDescription:
      'Verkoop lidmaatschappen, berichten, downloads en fysieke producten op je eigen pagina. Fans kunnen je gratis volgen en een fooi geven.',
    example: 'Voorbeeld',
    close: 'Sluiten',
    menuTitle: 'Menu',
    nav: {
      label: 'Hoofdnavigatie',
      home: 'Startpagina van Ovateo',
      menu: 'Menu openen',
      forCreators: 'Voor makers',
      membership: 'Lidmaatschap',
      forFans: 'Voor fans',
      prices: 'Prijzen',
      studio: 'Studio',
      discover: 'Ontdekken',
      signIn: 'Inloggen',
      account: 'Mijn omgeving',
      page: 'Mijn pagina',
      create: 'Studio openen',
    },
    roadmap: {
      label: 'Roadmap',
      metaTitle: 'Ovateo-roadmap – Apps en nieuwe functies',
      title: 'Wat komt',
      accent: 'hierna?',
      intro:
        'Ovateo is al beschikbaar op het web. Bekijk aan welke apps we werken en wat we voor makers en fans van plan zijn.',
      jump: 'Bekijk de roadmap',
      heading: 'Onze roadmap',
      filter: 'Filter op status',
      all: 'Alles',
      building: 'In ontwikkeling',
      planned: 'Gepland',
      available: 'Beschikbaar',
      note: 'Onze plannen kunnen veranderen. We maken de releasedata bekend zodra ze vaststaan.',
      ios: {
        title: 'iOS-app',
        text: 'Bewaar berichten op je iPhone of iPad om ze offline te lezen en krijg een melding bij nieuwe berichten.',
      },
      mac: {
        title: 'Mac-app',
        text: 'Ontwerp je pagina op de Mac door onderdelen te verslepen en werk in Studio verder aan je concepten.',
      },
      windows: {
        title: 'Windows-app',
        text: 'Schrijf en publiceer berichten op je pc. Met Ctrl + K ga je direct naar je tools in Studio.',
      },
      android: {
        title: 'Android-app',
        text: 'We hebben een eigen Android-app in de planning. Tot die tijd kun je Ovateo via je browser aan je startscherm toevoegen.',
      },
      live: {
        title: 'Livestreams',
        text: 'We willen het mogelijk maken om vanaf je Ovateo-pagina live te gaan en je fans mee te nemen in je studio.',
      },
      web: {
        title: 'Webapp',
        text: 'Ontdek makers, word lid en lees berichten in je browser. Op ondersteunde apparaten kun je de webapp installeren.',
      },
    },
    hero: {
      label: 'Voor onafhankelijke makers',
      pricing: 'Start zonder maandelijkse kosten',
      title1: 'Verdien met',
      title2: 'je werk.',
      title3: 'Onder je eigen naam.',
      lede: 'Verkoop lidmaatschappen, berichten, downloads en fysieke producten rechtstreeks aan je fans. Op je eigen pagina, tegen je eigen prijzen.',
      start: 'Studio openen',
      fans: 'Ovateo voor fans',
      films: 'Vier voorbeeldprofielen',
      filmsHint: 'Kies een film om een profiel te bekijken',
      open: (name: string, place: string, example: string) =>
        `${name}, ${place}, ${example}. Profiel bekijken`,
    },
    films: {
      pause: 'Video’s pauzeren',
      play: 'Video’s afspelen',
    },
    manifest: {
      title: 'Wat is Ovateo?',
      text: 'Ovateo is een platform voor onafhankelijke makers. Op je pagina kunnen fans je gratis volgen, losse werken kopen of lid worden.',
    },
    ways: {
      title: 'Vijf manieren',
      titleSecond: 'om geld te verdienen.',
      lede: 'Niet elke fan wil een abonnement. Je bepaalt per bericht wat het kost en wie het kan zien.',
      items: {
        membership: {
          name: 'Lidmaatschap',
          text: 'Bied verschillende niveaus aan met eigen voordelen, per maand of per jaar. Leden kunnen hun abonnement pauzeren, wijzigen of opzeggen.',
        },
        post: {
          name: 'Los bericht',
          text: 'Eén bericht, één prijs. Fans kopen het zonder abonnement met alleen een e-mailadres.',
        },
        tip: {
          name: 'Fooi',
          text: 'Een bedankje met een bericht dat tijdens je livestream op het scherm verschijnt.',
        },
        message: {
          name: 'Betaald bericht',
          text: 'Fans schrijven je rechtstreeks. Als je niet op tijd reageert, krijgen ze hun geld terug.',
        },
        product: {
          name: 'Digitale producten',
          text: 'Samples, presets, sjablonen of een bestand om af te drukken. Eén keer betalen en meteen downloaden.',
        },
      },
      note: 'Dit zijn voorbeeldprijzen. Je bepaalt je eigen prijzen. Later kun je ook op Ovateo livestreamen.',
    },
    glass: {
      title: 'Laat zien dat er',
      titleSecond: 'meer is.',
      lede: 'Vergrendelde berichten zijn vervaagd. Fans zien een voorproefje. Het origineel blijft op de server tot ze toegang hebben.',
      before: 'Zonder toegang',
      beforeText: 'Alleen de titel, het voorbeeld en de prijs zijn zichtbaar. De inhoud blijft verborgen.',
      after: 'Met toegang',
      afterText:
        'Na aankoop of met het juiste lidmaatschap verschijnt de inhoud zonder de pagina te vernieuwen.',
      figure: (name: string) => `Bericht van ${name}, eerst vervaagd en na ontgrendeling zichtbaar.`,
      locked: (price: string) => `Voor leden of los voor ${price}`,
      unlock: 'Ontgrendelen',
      open: 'Ontgrendeld',
    },
    fans: {
      title: 'Te gast in',
      titleSecond: 'hun studio’s.',
      lede: 'Wees erbij vanaf de eerste opname. Stel vragen voordat de aflevering verschijnt. Op Ovateo delen makers hun werk met de mensen die het mogelijk maken.',
      create: 'Account maken',
      account: 'Mijn omgeving',
      discover: 'Ontdek makers',
      facts: [
        {
          name: 'Kopen zonder rekening',
          text: 'Voor een los bericht heb je alleen een e-mailadres nodig.',
        },
        {
          name: 'Betaal zoals jij wilt',
          text: 'Met je kaart, Apple Pay, Google Pay, TWINT of automatische incasso.',
        },
        {
          name: 'Pauzeren of annuleren',
          text: 'Op elk moment via ‘Lidmaatschappen’ in je account.',
        },
      ],
    },
    calc: {
      title: 'Wat je',
      titleSecond: 'overhoudt.',
      lede: (standard: string, pro: string, proPrice: string) =>
        `Ovateo houdt ${standard} van je inkomsten in, of ${pro} met Pro voor ${proPrice} per maand. Verschuif de regelaars en bekijk het resultaat voor een jaar.`,
      plan: 'Plan',
      monthly: 'Maandelijks',
      platform: 'Platformkosten',
      tips: 'Ovateo kosten geen platform vergoeding op tips.',
      members: 'Betalende leden',
      price: 'Prijs per maand',
      more: (rate: string) => `meer per jaar dan bij ${rate} platformkosten`,
      atOvateo: (rate: string) => `Met Ovateo, ${rate}`,
      atOther: (rate: string) => `Met een ${rate} vergoeding`,
      perMonth: (amount: string) => `${amount} per maand`,
      note: (rate: string) =>
        `Voorbeeld met het Standard-abonnement tegen ${rate}, vóór betaalkosten en belastingen.`,
    },
    studio: {
      title: 'Binnen in',
      titleSecond: 'je studio.',
      lede: 'Publiceer je werk, houd contact met fans en zie wat je aan elke betaling verdient.',
      rows: [
        {
          name: 'Je pagina',
          text: 'Voeg uw logo toe, kies uw kleuren en sluit uw eigen domein aan.',
        },
        {
          name: 'Importeren uit Patreon',
          text: 'Importeer leden uit een CSV-bestand, koppel hun niveaus en nodig ze uit om opnieuw lid te worden op Ovateo.',
        },
        {
          name: 'Hoogtepunten',
          text: "Verander lange video's in korte verticale clips en pas de framing op Pro en hogere plannen.",
        },
        {
          name: 'Team',
          text: 'Op Pro en hogere plannen, het toewijzen van rollen voor redactioneel werk, de inbox en financiën.',
        },
        {
          name: 'Inkomsten',
          text: 'Elke betaling met bruto, betalingskosten, platformkosten en netto.',
        },
        {
          name: 'Uitbetaling',
          text: 'Dagelijks, wekelijks of maandelijks op uw rekening.',
        },
        {
          name: 'Terugvordering van betalingen',
          text: 'Als een betaling mislukt, proberen we het opnieuw en vragen het lid om een nieuwe betaalmethode.',
        },
        {
          name: 'Inbox',
          text: 'Berichten en betaalde vragen op één plaats, met een deadline.',
        },
        {
          name: 'Livestreammeldingen',
          text: 'Nieuwe leden, aankopen en tips als een overlay in OBS of Streamlabs.',
        },
        {
          name: 'Uitvoer',
          text: 'Exporteer leden en betalingen als CSV en je inhoud als bestand.',
        },
      ],
    },
    start: {
      title: 'Je studio is klaar',
      titleSecond: 'in vijf stappen.',
      steps: [
        'De naam en het adres van je pagina.',
        'Muziek, kunst, tekst, livestreams of iets anders.',
        'Berichten, lidmaatschappen, fooien, inbox en winkel.',
        'Profielfoto, afdekafbeelding en kleur.',
        'Een eerste niveau of een fooi.',
      ],
      action: 'Studio openen',
      note: 'Uw pagina blijft een ontwerp tot u het publiceert.',
    },
    profile: {
      publicPost: (title: string) => `Openbaar bericht ‘${title}’`,
      members: 'Voor leden',
    },
    footer: {
      studio: 'Je studio',
      fans: 'Voor jou als fan',
      about: 'Over Ovateo',
      imprint: 'Colofon',
      privacy: 'Privacy',
      terms: 'Gebruiksvoorwaarden',
      content: 'Inhoudsbeleid',
      language: 'Taal',
      examples:
        'Profielen met het label ‘Voorbeeld’ zijn fictief. Ze laten zien wat er mogelijk is op Ovateo.',
    },
  },
};
