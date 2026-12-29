export const homeIt = {
  home: {
    metaTitle: 'Ovateo – Abbonamenti e negozio per creator',
    metaDescription:
      'Vendi abbonamenti, post, download e prodotti fisici sulla tua pagina. I fan possono seguirti gratis e lasciarti una mancia.',
    example: 'Esempio',
    close: 'Chiudi',
    menuTitle: 'Menu',
    nav: {
      label: 'Navigazione principale',
      home: 'Pagina iniziale di Ovateo',
      menu: 'Apri menu',
      forCreators: 'Per i creator',
      membership: 'Abbonamento',
      forFans: 'Per i fan',
      prices: 'Prezzi',
      studio: 'Studio',
      discover: 'Scopri',
      signIn: 'Accedi',
      account: 'La mia area',
      page: 'La mia pagina',
      create: 'Apri uno studio',
    },
    roadmap: {
      label: 'Roadmap',
      metaTitle: 'Roadmap di Ovateo – App e nuove funzioni',
      title: 'Cosa ci',
      accent: 'aspetta?',
      intro:
        'Ovateo è già sul web. Scopri quali app stiamo sviluppando e cosa abbiamo in programma per creator e fan.',
      jump: 'Vai alla roadmap',
      heading: 'La nostra roadmap',
      filter: 'Filtra per stato',
      all: 'Tutto',
      building: 'In sviluppo',
      planned: 'In programma',
      available: 'Disponibile',
      note: 'I nostri piani possono cambiare. Annunceremo le date di uscita appena saranno confermate.',
      ios: {
        title: 'App per iOS',
        text: 'Salva i post su iPhone o iPad per leggerli offline e ricevi una notifica quando arriva un nuovo messaggio.',
      },
      mac: {
        title: 'App per Mac',
        text: 'Crea la tua pagina trascinando gli elementi sul Mac e riprendi a lavorare sulle bozze in Studio.',
      },
      windows: {
        title: 'App per Windows',
        text: 'Scrivi e pubblica post dal PC. Premi Ctrl + K per accedere direttamente agli strumenti di Studio.',
      },
      android: {
        title: 'App per Android',
        text: 'Abbiamo in programma un’app per Android. Nel frattempo puoi aggiungere Ovateo alla schermata Home dal browser.',
      },
      live: {
        title: 'Dirette streaming',
        text: 'Vogliamo darti la possibilità di trasmettere in diretta dalla tua pagina Ovateo e far entrare i fan nel tuo studio.',
      },
      web: {
        title: 'App web',
        text: 'Scopri i creator, abbonati e leggi i post nel browser. Puoi installare l’app web sui dispositivi compatibili.',
      },
    },
    hero: {
      label: 'Per i creator indipendenti',
      pricing: 'Inizia senza canone mensile',
      title1: 'Guadagna con',
      title2: 'il tuo lavoro.',
      title3: 'Con il tuo nome.',
      lede: 'Vendi abbonamenti, post, download e prodotti fisici direttamente ai tuoi fan. Sulla tua pagina, ai tuoi prezzi.',
      start: 'Apri uno studio',
      fans: 'Ovateo per i fan',
      films: 'Quattro profili di esempio',
      filmsHint: 'Scegli un film per visualizzare un profilo',
      open: (name: string, place: string, example: string) =>
        `${name}, ${place}, ${example}. Apri il profilo`,
    },
    films: {
      pause: 'Metti in pausa i video',
      play: 'Riproduci i video',
    },
    manifest: {
      title: 'Cos’è Ovateo?',
      text: 'Ovateo è una piattaforma per creator indipendenti. Sulla tua pagina i fan possono seguirti gratis, acquistare singole opere o abbonarsi.',
    },
    ways: {
      title: 'Cinque modi',
      titleSecond: 'per guadagnare.',
      lede: 'Non tutti i fan vogliono abbonarsi. Per ogni post decidi tu il prezzo e chi può vederlo.',
      items: {
        membership: {
          name: 'Abbonamento',
          text: 'Offri livelli con vantaggi diversi e pagamenti mensili o annuali. Gli iscritti possono sospendere, cambiare o annullare il piano.',
        },
        post: {
          name: 'Post singolo',
          text: 'Un post, un prezzo. Per acquistarlo senza abbonamento basta un indirizzo email.',
        },
        tip: {
          name: 'Mancia',
          text: 'Un grazie con un messaggio che appare sullo schermo durante le tue dirette.',
        },
        message: {
          name: 'Messaggio a pagamento',
          text: 'I fan ti scrivono direttamente. Se non rispondi entro il termine previsto, ricevono un rimborso.',
        },
        product: {
          name: 'Prodotto digitale',
          text: 'Campioni audio, preset, modelli o file da stampare. Basta un pagamento per scaricarli.',
        },
      },
      note: 'I prezzi sono esempi. Decidi tu quanto chiedere. Le dirette su Ovateo arriveranno più avanti.',
    },
    glass: {
      title: 'Mostra che',
      titleSecond: 'c’è di più.',
      lede: 'I post bloccati appaiono sfocati. I fan vedono un’anteprima. L’originale resta sul server finché non ottengono l’accesso.',
      before: 'Senza accesso',
      beforeText: 'Sono visibili solo il titolo, l’anteprima e il prezzo. Il contenuto resta nascosto.',
      after: 'Con accesso',
      afterText:
        'Dopo l’acquisto o con l’abbonamento giusto, il contenuto appare senza ricaricare la pagina.',
      figure: (name: string) => `Post di ${name}, sfocato prima dell’accesso e visibile dopo.`,
      locked: (price: string) => `Per gli iscritti o a ${price} per il singolo post`,
      unlock: 'Sblocca',
      open: 'Sbloccato',
    },
    fans: {
      title: 'Entra nei',
      titleSecond: 'loro studi.',
      lede: 'Assisti alla prima ripresa. Fai domande prima che esca la puntata. Su Ovateo i creator condividono il loro lavoro con chi lo rende possibile.',
      create: 'Crea un account',
      account: 'La mia area',
      discover: 'Scopri i creator',
      facts: [
        {
          name: 'Acquista senza un account',
          text: 'Per acquistare un singolo post basta la tua email.',
        },
        {
          name: 'Paga come preferisci',
          text: 'Con carta, Apple Pay, Google Pay, TWINT o addebito diretto.',
        },
        {
          name: 'Pausa o cancellazione',
          text: 'In qualsiasi momento nella sezione «Abbonamenti» del tuo account.',
        },
      ],
    },
    calc: {
      title: 'Quanto',
      titleSecond: 'guadagni.',
      lede: (standard: string, pro: string, proPrice: string) =>
        `Ovateo trattiene il ${standard} dei tuoi ricavi, o il ${pro} con il piano Pro a ${proPrice} al mese. Sposta i cursori per vedere quanto guadagni in un anno.`,
      plan: "Piano d'azione",
      monthly: 'Mensile',
      platform: 'Commissione della piattaforma',
      tips: 'Ovateo spese nessuna tassa di piattaforma su consigli.',
      members: 'Membri che pagano',
      price: 'Prezzo al mese',
      more: (rate: string) => `in più all’anno rispetto a una commissione del ${rate}`,
      atOvateo: (rate: string) => `Con Ovateo, ${rate}`,
      atOther: (rate: string) => `Con una tassa di ${rate}`,
      perMonth: (amount: string) => `${amount} al mese`,
      note: (rate: string) =>
        `Esempio con il piano Standard al ${rate}, prima delle commissioni di pagamento e delle imposte.`,
    },
    studio: {
      title: 'Dentro',
      titleSecond: 'il tuo studio.',
      lede: 'Pubblica il tuo lavoro, resta in contatto con i fan e scopri quanto guadagni da ogni pagamento.',
      rows: [
        {
          name: 'La tua pagina',
          text: 'Aggiungi il tuo logo, scegli i tuoi colori e collega il tuo dominio.',
        },
        {
          name: 'Importa da Patreon',
          text: 'Importa gli iscritti da un CSV, abbina i livelli e invitali a iscriversi di nuovo su Ovateo.',
        },
        {
          name: 'Punti salienti',
          text: "Trasformare i video lunghi in brevi clip verticali e regolare l'inquadratura su Pro e piani superiori.",
        },
        {
          name: 'Team',
          text: 'Su piani Pro e superiori, assegnare ruoli per il lavoro editoriale, la casella di posta e le finanze.',
        },
        {
          name: 'Entrate',
          text: 'Ogni pagamento con lordo, tassa di pagamento, tassa di piattaforma e rete.',
        },
        {
          name: 'Accredito',
          text: 'Quotidiano, settimanale o mensile al tuo account.',
        },
        {
          name: 'Recupero dei pagamenti',
          text: "Se l'accusa fallisce, riproviamo e chiediamo al membro un nuovo metodo di pagamento.",
        },
        {
          name: 'Posta in arrivo',
          text: 'Messaggi e domande pagate in un unico luogo, con una scadenza.',
        },
        {
          name: 'Avvisi in diretta',
          text: 'Nuovi membri, acquisti e consigli come overlay in OBS o Streamlabs.',
        },
        {
          name: 'Esportazione',
          text: 'Esporta iscritti e pagamenti in CSV e i contenuti in un file.',
        },
      ],
    },
    start: {
      title: 'Crea il tuo studio',
      titleSecond: 'in cinque passi.',
      steps: [
        'Il nome e l’indirizzo della tua pagina.',
        'Musica, arte, scrittura, dirette o altro.',
        'Post, abbonamenti, mance, messaggi e negozio.',
        'Immagine profilo, immagine di copertina e il colore.',
        'Un primo livello o una mancia.',
      ],
      action: 'Apri uno studio',
      note: 'La tua pagina rimane una bozza fino a quando non la pubblichi.',
    },
    profile: {
      publicPost: (title: string) => `Post pubblico “${title}”`,
      members: 'Per gli iscritti',
    },
    footer: {
      studio: 'Il tuo studio',
      fans: 'Per te come fan',
      about: 'Info su Ovateo',
      imprint: 'Note legali',
      privacy: 'Privacy',
      terms: 'Termini di utilizzo',
      content: 'Regole sui contenuti',
      language: 'Lingua',
      examples: 'I profili contrassegnati come «Esempio» sono inventati. Mostrano cosa puoi fare su Ovateo.',
    },
  },
};
