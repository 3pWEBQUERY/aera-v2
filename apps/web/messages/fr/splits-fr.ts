import { SPLIT_INVITE_DAYS, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { splitErrorsDe, splitsDe } from '../splits-de';

const most = SPLIT_MAX_BPS / 100;

export const splitsFr: typeof splitsDe = {
  splits: {
    lead: "Transférez automatiquement une partie de vos gains, pour une publication que vous avez fait ensemble ou en tant qu'action fixe, par exemple pour l'édition ou la modération.",
    share: 'Part des recettes',
    given: 'Tu donnes',
    givenNone: 'Vous ne partagez de revenus avec personne.',
    received: "C'est bon.",
    receivedNone: "Quand quelqu'un vous offre une part, ça arrive ici.",
    income: 'Parts reçues',
    incomeNone: "C'est là que vous verrez ce que vous avez et pour quoi.",
    incomeFrom: (name) => `à partir de ${name}`,
    incomeReturned: (amount) => `${amount} remboursé`,
    secure: "Pour partager des revenus ou accepter une part, vous avez besoin d'un second facteur.",

    to: 'Avec qui ?',
    toHint: `Adresse e-mail ou adresse page. Ils ont ${SPLIT_INVITE_DAYS} jours pour accepter.`,
    what: 'De quoi ?',
    scope: { post: 'Un poste', product: 'Un produit', course: 'Un cours', page: 'Toute la page' },
    post: 'Publication',
    product: 'Produit',
    course: 'Cours',
    pick: 'Sélectionner',
    noPosts: "Vous n'avez pas encore de poste.",
    noProducts: "Vous n'avez pas encore de produits.",
    noCourses: "Vous n'avez pas encore de cours.",
    kinds: 'Quel salaire ?',
    kind: {
      memberships: 'Abonnements',
      posts: 'Postes et laissez-passer',
      products: 'Produits, cours et paquets',
      contact: 'Messages, demandes et appels',
      tips: 'Pourboires',
    },
    kindShort: {
      memberships: 'Membres',
      posts: 'postes',
      products: 'produits et cours',
      contact: 'messages',
      tips: 'Pourboires',
    },
    percent: 'Pourcentage',
    percentHint: `1 à ${most}. Calculé à partir de ce qui vous reste après tous les frais.`,
    example: (given, all) =>
      `Si vous êtes parti avec ${all} après les frais, ${given} de celui-ci est transmis.`,
    role: 'Pourquoi? (facultatif)',
    roleHint: "Par exemple édition, modération ou musique. Seuls les deux d'entre vous le voyez.",
    postNote:
      "Compte quand quelqu'un achète ou donne cette publication seul. Les adhésions n'appartiennent à aucune publication.",
    send: 'Envoyer une invitation',
    sent: "L'invitation est en route",
    wrong: {
      required: "Saisissez une adresse électronique ou l'adresse d'une page.",
      not_found: "Cette page n'existe pas. Vérifiez l'adresse ou utilisez leur adresse email.",
      own_page: "C'est toi.",
      taken: "Cette personne a déjà une part ici. Terminez celle-là d'abord.",
      target: "Choisissez à quoi s'applique la part.",
      kinds: 'Choisissez au moins une sorte de salaire.',
      percent: `Saisissez un nombre de 1 à ${most}.`,
      too_much: `Vous pouvez passer le ${most}% au plus dans le total. Réduire cette part ou en finir un autre.`,
    },

    of: (percent, about) => `${percent}% de ${about}`,
    gives: (percent, about) => `Vous obtenez ${percent}% de ${about}`,
    quoted: (title) => `“${title}”`,
    status: {
      invited: 'Attendre une réponse',
      expired: 'Expiré',
      active: 'En activité',
      declined: 'Décliné',
      ended: 'Terminé',
    },
    since: (date) => `depuis ${date}`,
    until: (date) => `valable jusqu'au ${date}`,
    withdraw: 'Retrait',
    withdrawn: 'Invitation retirée',
    remove: 'Retirer',
    end: 'Fin',
    ended: 'Parts terminées',
    endTitle: (name) => `Fin de la part de ${name}?`,
    endText: "Il ne s'applique plus aux nouveaux paiements. Ce qui a déjà été partagé reste partagé.",
    leaveTitle: (name) => `Abandonner votre part de ${name} ?`,
    leaveText: "Vous n'obtenez rien de nouveaux paiements. Ce que vous avez déjà reçu reste le vôtre.",
    accept: 'Accepter',
    accepted: 'Accepté. A partir de maintenant, vous obtenez votre part de chaque paiement.',
    decline: 'Déclin',
    declined: 'Décliné',
    needsPage: [
      "Vous avez besoin d'une page pour accepter",
      "Votre part arrive à travers votre compte de paiement, qui appartient à une page de créateur. Il est gratuit et vous n'avez pas à publier quoi que ce soit.",
    ],
    needsPageAction: 'Configuration de la page',
    needsPayout: [
      'Mettre en place les paiements en premier',
      "Vous avez besoin d'un compte de paiement pour votre part pour vous joindre.",
    ],
    needsPayoutAction: 'Configurer les paiements',

    title: 'Actions',
    empty: "Personne ne t'a encore offert une part.",
    emptyText: (email) =>
      `Vous avez signé ${email}. Si l'invitation est allée à une autre adresse, signez avec celle-ci.`,
  },
};

export const splitErrorsFr: typeof splitErrorsDe = {
  payout_required: "Configurez les paiements d'abord, puis vous pouvez accepter.",
  creator_required: "Vous avez besoin d'une page de votre propre pour cela.",
  offer_changed: "L'offre vient de changer. Recharger la page et avoir un autre regard.",
  too_many_partners: "C'est le nombre maximum de partenaires pour un forfait.",
  too_many_splits: "C'est le nombre maximum d'actions.",
};
