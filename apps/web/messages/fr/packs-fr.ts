import type { packsDe } from '../packs-de';

export const packsFr: typeof packsDe = {
  packs: {
    passes: 'Passons',
    passesText:
      "Les fans paient une fois et peuvent lire tous vos messages pour cette longue durée. Les produits ne sont pas inclus. Vous pouvez laisser les messages simples dans l'éditeur sous la rubrique Plus de règles.",
    times: { 24: '24 heures', 168: '7 jours' },
    offer: (time) => `Offre pour ${time}`,
    priceFor: (time) => `Prix pour ${time}`,
    passSaved: 'Pass sauvé.',
    amountMissing: 'Inscrivez un montant compris entre 1 et 1000.',
    payoutFirst: 'Les fans le verront une fois vos paiements sont confirmés.',
    inPass: 'Inclus dans le laissez-passer',
    bundles: 'Ensembles',
    bundlesText: "Vendez plusieurs produits et cours ensemble pour un prix, seul ou avec d'autres créateurs.",
    needsProducts: "Vous avez besoin d'au moins un produit ou cours publié pour cela.",
    addBundle: 'Créer un paquet',
    editBundle: 'Éditer le paquet',
    newBundle: 'Nouveau paquet',
    name: 'Nom du groupe',
    nameMissing: 'Donnez un nom à votre paquet.',
    contents: 'Contenu du paquet',
    contentsHint: 'Choisissez de 2 à 20 produits ou cours publiés.',
    contentsMissing: 'Choisissez au moins deux produits ou cours publiés.',
    contentsMany: 'Vous ne pouvez pas ajouter plus de 20.',
    contentsNote: "Quiconque a déjà acheté le paquet garde ce qu'il y avait alors.",
    draft: 'Projet',
    incomplete: "Paused parce que quelque chose en elle n'est pas publié.",
    count: (products, courses) =>
      [
        products && (products === 1 ? '1 produit' : `${products} produits`),
        courses && (courses === 1 ? '1 cours' : `${courses} cours`),
      ]
        .filter(Boolean)
        .join(', '),
    delete: 'Supprimer le paquet',
    deleted: 'Bundle supprimé.',
    hide: 'Retirer de la boutique',
    hidden: "Le paquet n'est plus dans votre magasin.",
    live: 'Votre paquet est dans le magasin.',
    ready: 'Votre paquet est prêt.',
    pass: (time) => `Lire tout pour ${time}`,
    passText: 'Payez une fois, sans abonnement. Le temps commence quand vous payez.',
    passBuy: "Achat d'un passe",
    passOr: (time, price) => `Ou tout lire pour ${time}: ${price}`,
    passUntil: (time) => `Votre laissez-passer est valide jusqu'à ${time}.`,
    passMore: 'Prolonger le passage',
    inBundle: "Qu'est-ce qu'il y a dedans",
    single: (price) => `${price} si acheté séparément`,
    owned: 'Tu es propriétaire de ça.',
    with: (names) => `avec ${names}`,
    from: (name) => `par ${name}`,
    jointNote: (name) =>
      `${name} vend ce paquet. Tout le monde peut voir votre achat, et vous suivrez leurs pages après.`,
    partners: "Avec d'autres",
    partnersText:
      "Invitez d'autres créateurs à ajouter leurs propres produits. Leur part leur revient automatiquement à chaque vente.",
    partnerTo: 'Adresse du page',
    partnerPercent: 'Pourcentage',
    partnerPercentHint:
      "Basé sur ce qu'il reste après tous les frais. 90 au plus pour tout le monde ensemble.",
    partnerAdd: 'Ajouter',
    partnerSoon: 'sera invité quand vous enregistrerez',
    partnerInvited: 'attendre une réponse',
    partnerRemove: 'Retirer',
    partnerSecure: "Vous avez besoin d'un second facteur pour inviter les autres.",
    partnerNote:
      "Le paquet est interrompu jusqu'à ce que tout le monde ait accepté. Codes promo et les ventes ne s'appliquent pas à elle.",
    priceNote:
      "Si vous changez le prix, le paquet est interrompu jusqu'à ce que tout le monde ait accepté à nouveau.",
    partnersCut: (percent) => `${percent}% de cela va à vos partenaires.`,
    contentsHintJoint: 'Choisissez vos propres produits. Les autres ajoutent les leurs eux-mêmes.',
    contentsOwn: 'Choisissez au moins un de vos propres produits dans le magasin.',
    waiting: "Pause jusqu'à ce que tout le monde soit d'accord.",
    invited: "Le paquet est vendu dès que tout le monde est d'accord.",
    offers: "Paquets d'assemblage",
    offersNone:
      "Quand quelqu'un vous invite à un paquet de joint, il apparaît ici. Vous pouvez créer votre propre sous l'offre.",
    offerShare: (percent) => `Vous obtenez ${percent}% de chaque vente`,
    offerOthers: (list) => `Déjà dedans: ${list}`,
    offerItem: (product, creator) => `${product} (${creator})`,
    offerNew: 'En attendant votre réponse',
    offerChanged: 'Nouveau prix, en attente de votre réponse',
    offerOnSale: 'En vente',
    offerPaused: 'Vous êtes en, pas encore en vente',
    offerOpen: 'Affichage',
    offerPick: 'Quels produits ajouterez-vous?',
    offerPickMissing: 'Choisissez au moins un de vos produits.',
    offerNoProducts:
      "Vous n'avez pas encore de produit dans votre boutique. Créez un d'abord, puis vous pouvez vous joindre.",
    offerTerms:
      'En vous joignant à vous acceptez ce prix. Si cela change, nous vous demanderons à nouveau. Vous pouvez partir à tout moment.',
    offerAccept: 'Joindre',
    offerAccepted:
      "Vous êtes dedans. Le paquet apparaît également sur votre page une fois qu'il est en vente.",
    offerDeclined: 'Décliné',
    offerLeave: 'Congés',
    offerLeaveTitle: (name) => `Quitter ${name}?`,
    offerLeaveText:
      "Le paquet sera retiré de la vente. Toute personne qui l'a déjà acheté conserve vos produits, et votre part reste à vous.",
    offerLeft: 'Vous avez laissé le paquet.',
  },
};
