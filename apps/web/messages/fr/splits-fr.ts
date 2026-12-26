import { SPLIT_INVITE_DAYS, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { splitErrorsDe, splitsDe } from '../splits-de';

const most = SPLIT_MAX_BPS / 100;

export const splitsFr: typeof splitsDe = {
  splits: {
    headline: { start: 'Gagner', end: 'ensemble.' },
    reply: 'En attente de votre réponse',
    lead: 'Choisissez qui reçoit une part et fixez son montant. Ovateo répartit automatiquement les revenus à chaque paiement.',
    share: 'Partager les revenus',
    given: 'Parts attribuées',
    received: 'Vos parts',
    income: 'Parts reçues',
    incomeNone: 'Aucun paiement pour le moment. Vous verrez ici le montant et le détail de chaque versement.',
    incomeFrom: (name) => `à partir de ${name}`,
    incomeReturned: (amount) => `${amount} remboursé`,
    locked: 'Authentification à deux facteurs requise',
    secure:
      'L’authentification à deux facteurs est nécessaire pour envoyer des invitations et partager des revenus.',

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
    percent: 'Part en pourcentage',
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
      invited: 'En attente de réponse',
      expired: 'Expirée',
      active: 'Active',
      declined: 'Refusée',
      ended: 'Terminée',
    },
    since: (date) => `depuis ${date}`,
    until: (date) => `valable jusqu'au ${date}`,
    withdraw: 'Retirer l’invitation',
    withdrawn: 'Invitation retirée',
    remove: 'Retirer',
    end: 'Mettre fin',
    ended: 'Parts terminées',
    endTitle: (name) => `Fin de la part de ${name}?`,
    endText: "Il ne s'applique plus aux nouveaux paiements. Ce qui a déjà été partagé reste partagé.",
    leaveTitle: (name) => `Abandonner votre part de ${name} ?`,
    leaveText: "Vous n'obtenez rien de nouveaux paiements. Ce que vous avez déjà reçu reste le vôtre.",
    accept: 'Accepter',
    accepted: 'Accepté. A partir de maintenant, vous obtenez votre part de chaque paiement.',
    decline: 'Refuser',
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
