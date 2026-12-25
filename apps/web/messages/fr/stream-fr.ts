import type { streamDe } from '../stream-de';

export const streamFr: typeof streamDe = {
  stream: {
    overlays: 'Imperméables',
    overlaysIntro:
      'Montrez sur votre flux qui vous a soutenu le dernier, qui a donné le plus, ou à quel point vous êtes proche de votre objectif de financement. Chaque superposition est une source de navigateur propre.',
    add: 'Ajouter la superposition',
    kinds: { recent: 'Récents partisans', top: 'Classement', goal: 'Objectif de financement' },
    periods: {
      day: 'Dernières 24 heures',
      week: '7 derniers jours',
      month: '30 derniers jours',
      all: 'Tous les temps',
    },
    recentTitle: 'Récents partisans',
    topTitle: {
      day: "Haut de page aujourd'hui",
      week: 'Top cette semaine',
      month: 'En haut de ce mois',
      all: 'Hauts partisans',
    },
    nobody: "Quelqu'un",
    nobodyYet: 'Soyez le premier !',
    editLabel: (name) => `Personnaliser ${name}`,
    editTitle: 'Personnaliser la superposition',
    count: 'Nombre de places',
    period: 'Période',
    showAmount: 'Afficher les montants',
    showAmountRecent: 'Le montant apparaît à côté de chaque nom.',
    showAmountTop:
      'Le total dans votre devise apparaît à côté de chaque nom. Les fans sans nom ne comptent pas.',
    showAmountGoal: 'Sans montants, il ne montre que le pourcentage atteint.',
    goalExample: 'Nouveau microphone',
    goalNote:
      "La superposition montre le but sur votre page. S'il n'y en a pas, elle reste vide sur le flux.",
    toGoal: "Aller à l'objectif de financement",
    removeText: "Cette superposition n'apparaîtra plus en OBS.",
    linkText:
      "Copiez-le maintenant, nous n'avons pas encore montré. N'importe qui avec ce lien peut voir cette superposition, alors ne le montrez pas sur le flux.",
    steps: [
      'En OBS ou Streamlabs, ajouter une source de navigateur sous -Sources.',
      'Coller le lien comme le URL, avec la largeur 400 et la hauteur 600.',
      'Déplacez la superposition là où vous le voulez. Il met à jour par lui-même.',
    ],

    messages: 'Messages en streaming',
    messagesIntro:
      "Ceci s'applique aux fans de messages écrire avec un pourboire. Ils apparaissent dans l'alerte si votre source les montre.",
    approval: 'Afficher seulement après approbation',
    approvalHint:
      "L'alerte attend jusqu'à ce que vous ou votre modérateur décidiez. Si elle est rejetée, elle court sans message.",
    readAloud: 'Lire le message à haute voix',
    readAloudHint: "Après le son, une voix d'ordinateur lit le texte.",
    minimum: 'Message de ce montant',
    minimumHint: "Ci-dessous, l'alerte s'exécute sans le message. Laissez vide pour toujours l'inclure.",
    moderatorLink: 'Lien pour votre modérateur',
    moderatorHint: "Permet à quelqu'un d'approuver les messages pour vous, sans compte.",
    moderatorOn: 'Il y a un lien valide.',
    moderatorCreate: 'Créer un lien',
    moderatorRevoke: 'Révocation',
    moderatorRevoked: 'Le lien ne fonctionne plus.',
    moderatorRenew: 'Le lien actuel cessera de fonctionner. Envoyez le nouveau à votre modérateur.',
    moderatorText:
      "Copiez-le maintenant, nous n'avons pas gagné à le montrer à nouveau. N'importe qui avec ce lien peut voir des messages d'attente et de décider sur eux.",
    pending: "En attente d'approbation",
    nonePending: "Aucun message n'attend. Les nouveaux apparaissent ici par eux-mêmes.",
    approve: 'Approuver',
    approveLabel: (name) => `Approuver le message de ${name}`,
    reject: 'Rejet',
    rejectLabel: (name) => `Message de rejet de ${name}`,

    moderationTitle: (name) => `Messages sur le flux ${name}`,
    moderationLead:
      'Les messages approuvés apparaissent immédiatement. Personne ne voit ceux rejetés sur le flux.',
    moderationLoading: 'Chargement des messages ...',
    moderationOffline: "Pas de connexion pour l'instant.",
    moderationInvalid: 'Ce lien ne fonctionne plus',
    moderationInvalidLead: 'Demandez à la personne qui diffuse un nouveau.',
  },
};
