export const homeFr = {
  home: {
    metaTitle: 'Ovateo – Abonnements et boutique pour créateurs',
    metaDescription:
      'Vendez des abonnements, des publications, des fichiers et des produits physiques sur votre page. Vos fans peuvent vous suivre gratuitement et laisser un pourboire.',
    example: 'Exemple',
    close: 'Fermer',
    menuTitle: 'Menu',
    nav: {
      label: 'Navigation principale',
      home: 'Accueil Ovateo',
      menu: 'Ouvrir le menu',
      forCreators: 'Pour les créateurs',
      membership: 'Abonnement',
      forFans: 'Pour les fans',
      prices: 'Tarifs',
      studio: 'Studio',
      discover: 'Découvrir',
      signIn: 'Se connecter',
      account: 'Mon espace',
      page: 'Ma page',
      create: 'Ouvrir un studio',
    },
    roadmap: {
      label: 'Feuille de route',
      metaTitle: 'Feuille de route d’Ovateo – Applications et nouvelles fonctionnalités',
      title: 'Et demain,',
      accent: 'sur Ovateo ?',
      intro:
        'Ovateo est déjà disponible sur le web. Découvrez les applications en développement et nos projets pour les créateurs et leurs fans.',
      jump: 'Voir la feuille de route',
      heading: 'Notre feuille de route',
      filter: 'Filtrer par statut',
      all: 'Tout',
      building: 'En développement',
      planned: 'Prévu',
      available: 'Disponible',
      note: 'Nos projets peuvent évoluer. Nous annoncerons les dates de sortie dès qu’elles seront confirmées.',
      ios: {
        title: 'Application iOS',
        text: 'Enregistrez des publications sur votre iPhone ou iPad pour les lire hors ligne et recevez une alerte à chaque nouveau message.',
      },
      mac: {
        title: 'Application Mac',
        text: 'Composez votre page par glisser-déposer sur Mac et reprenez vos brouillons dans le Studio.',
      },
      windows: {
        title: 'Application Windows',
        text: 'Rédigez et publiez vos posts sur PC. Appuyez sur Ctrl + K pour accéder directement aux outils du Studio.',
      },
      android: {
        title: 'Application Android',
        text: 'Nous prévoyons une application Android. En attendant, ajoutez Ovateo à votre écran d’accueil depuis votre navigateur.',
      },
      live: {
        title: 'Diffusions en direct',
        text: 'Nous souhaitons vous permettre de diffuser en direct depuis votre page Ovateo pour faire entrer vos fans dans votre studio.',
      },
      web: {
        title: 'Application web',
        text: 'Découvrez des créateurs, abonnez-vous et lisez leurs publications dans votre navigateur. Vous pouvez installer l’application web sur les appareils compatibles.',
      },
    },
    hero: {
      label: 'Pour les créateurs indépendants',
      pricing: 'Démarrez sans frais mensuels',
      title1: 'Vivez de',
      title2: 'votre travail.',
      title3: 'Sous votre propre nom.',
      lede: 'Vendez des abonnements, des publications, des téléchargements et des produits physiques directement à vos fans. Sur votre page, à vos prix.',
      start: 'Ouvrir un studio',
      fans: 'Ovateo pour les fans',
      films: 'Quatre exemples de profils',
      filmsHint: 'Choisir un film pour voir un profil',
      open: (name: string, place: string, example: string) => `${name}, ${place}, ${example}. Voir le profil`,
    },
    films: {
      pause: 'Mettre les vidéos en pause',
      play: 'Lire les vidéos',
    },
    manifest: {
      title: 'Qu’est-ce qu’Ovateo ?',
      text: 'Ovateo est une plateforme pour les créateurs indépendants. Sur votre page, vos fans peuvent vous suivre gratuitement, acheter vos œuvres ou s’abonner.',
    },
    ways: {
      title: 'Cinq façons',
      titleSecond: 'de gagner de l’argent.',
      lede: 'Tous vos fans ne souhaitent pas s’abonner. Pour chaque publication, vous choisissez le prix et les personnes qui peuvent la voir.',
      items: {
        membership: {
          name: 'Abonnement',
          text: 'Proposez plusieurs niveaux avec leurs propres avantages, au mois ou à l’année. Les membres peuvent changer de formule, la suspendre ou la résilier.',
        },
        post: {
          name: 'Publication à l’unité',
          text: 'Une publication, un prix. Vos fans peuvent l’acheter sans abonnement avec leur seule adresse e-mail.',
        },
        tip: {
          name: 'Pourboire',
          text: 'Un merci accompagné d’un mot qui s’affiche à l’écran pendant vos directs.',
        },
        message: {
          name: 'Message payant',
          text: 'Vos fans vous écrivent directement. Si vous ne répondez pas dans le délai prévu, ils sont remboursés.',
        },
        product: {
          name: 'Produit numérique',
          text: 'Samples, préréglages, modèles ou fichiers à imprimer. Payez une fois et téléchargez le fichier.',
        },
      },
      note: 'Ces prix sont des exemples. Vous fixez les vôtres. La diffusion en direct sur Ovateo sera disponible plus tard.',
    },
    glass: {
      title: 'Montrez qu’il y a',
      titleSecond: 'plus à découvrir.',
      lede: 'Les publications verrouillées apparaissent floutées. Vos fans en voient un aperçu. L’original reste sur le serveur tant qu’ils n’y ont pas accès.',
      before: 'Sans accès',
      beforeText: 'Seuls le titre, l’aperçu et le prix sont visibles. Le contenu reste masqué.',
      after: 'Avec accès',
      afterText: 'Après l’achat ou avec le bon abonnement, le contenu apparaît sans recharger la page.',
      figure: (name: string) => `Publication de ${name}, floutée avant l’accès et visible ensuite.`,
      locked: (price: string) => `Pour les membres ou ${price} à l’unité`,
      unlock: 'Déverrouiller',
      open: 'Débloqué',
    },
    fans: {
      title: 'Entrez dans',
      titleSecond: 'leurs studios.',
      lede: 'Assistez à la première prise. Posez vos questions avant la sortie de l’épisode. Sur Ovateo, les créateurs partagent leur travail avec les personnes qui le rendent possible.',
      create: 'Créer un compte',
      account: 'Mon espace',
      discover: 'Découvrir des créateurs',
      facts: [
        {
          name: 'Acheter sans compte',
          text: 'Pour acheter une publication, votre adresse e-mail suffit.',
        },
        {
          name: 'Payez comme vous voulez',
          text: 'Par carte, Apple Pay, Google Pay, TWINT ou prélèvement automatique.',
        },
        {
          name: 'Pause ou annulation',
          text: 'À tout moment dans la rubrique « Abonnements » de votre compte.',
        },
      ],
    },
    calc: {
      title: 'Ce que vous',
      titleSecond: 'gagnez.',
      lede: (standard: string, pro: string, proPrice: string) =>
        `Ovateo prélève ${standard} de vos revenus, ou ${pro} avec la formule Pro à ${proPrice} par mois. Déplacez les curseurs pour voir le résultat sur un an.`,
      plan: 'Plan',
      monthly: 'Mensuel',
      platform: 'Frais de plateforme',
      tips: 'Ovateo ne facture pas de frais de plateforme sur les pourboires.',
      members: 'Membres payeurs',
      price: 'Prix par mois',
      more: (rate: string) => `de plus par an qu’avec une commission de ${rate}`,
      atOvateo: (rate: string) => `Avec Ovateo, ${rate}`,
      atOther: (rate: string) => `Avec un tarif de ${rate}`,
      perMonth: (amount: string) => `${amount} par mois`,
      note: (rate: string) => `Exemple avec la formule Standard à ${rate}, avant frais de paiement et taxes.`,
    },
    studio: {
      title: 'Dans',
      titleSecond: 'votre studio.',
      lede: 'Publiez vos créations, échangez avec vos fans et voyez ce que vous rapporte chaque paiement.',
      rows: [
        {
          name: 'Votre page',
          text: 'Ajoutez votre logo, choisissez vos couleurs et connectez votre propre domaine.',
        },
        {
          name: 'Import depuis Patreon',
          text: 'Importez vos membres depuis un fichier CSV, associez les niveaux et invitez-les à vous rejoindre sur Ovateo.',
        },
        {
          name: 'Faits marquants',
          text: 'Transformez de longues vidéos en courts clips verticaux et ajustez le cadrage sur Pro et des plans plus élevés.',
        },
        {
          name: 'Équipe',
          text: 'Sur Pro et les plans supérieurs, assignez des rôles pour le travail éditorial, la boîte de réception et les finances.',
        },
        {
          name: 'Revenus',
          text: 'Chaque paiement avec un montant brut, des frais de paiement, des frais de plateforme et net.',
        },
        {
          name: 'Versement',
          text: 'Quotidien, hebdomadaire ou mensuel sur votre compte.',
        },
        {
          name: 'Recouvrement des paiements',
          text: 'Si une charge échoue, nous essayons à nouveau et demandons au membre un nouveau mode de paiement.',
        },
        {
          name: 'Messagerie',
          text: 'Messages et questions payées en un seul endroit, avec une date limite.',
        },
        {
          name: 'Alertes en direct',
          text: 'Nouveaux membres, achats et pourboires en OBS ou Streamlabs.',
        },
        {
          name: 'Exportations',
          text: 'Exportez vos membres et vos paiements au format CSV, et vos contenus sous forme de fichier.',
        },
      ],
    },
    start: {
      title: 'Créez votre studio',
      titleSecond: 'en cinq étapes.',
      steps: [
        'Le nom et l’adresse de votre page.',
        'Musique, art, écriture, direct ou autre chose.',
        'Publications, abonnements, pourboires, messagerie, boutique.',
        'Image de profil, photo de couverture et votre couleur.',
        'Un premier niveau ou un pourboire.',
      ],
      action: 'Ouvrir un studio',
      note: "Votre page reste un brouillon jusqu'à ce que vous la publiiez.",
    },
    profile: {
      publicPost: (title: string) => `Publication publique « ${title} »`,
      members: 'Pour les membres',
    },
    footer: {
      studio: 'Votre studio',
      fans: 'Espace fans',
      about: 'À propos d’Ovateo',
      imprint: 'Mentions légales',
      privacy: 'Confidentialité',
      terms: 'Conditions d’utilisation',
      content: 'Règles de contenu',
      language: 'Langue',
      examples:
        'Les profils portant la mention « Exemple » sont fictifs. Ils illustrent les possibilités d’Ovateo.',
    },
  },
};
