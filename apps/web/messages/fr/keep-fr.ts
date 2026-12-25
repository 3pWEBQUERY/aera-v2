import type { keepDe } from '../keep-de';

export const keepFr: typeof keepDe = {
  keep: {
    welcome: {
      title: 'Bienvenue',
      text: 'Les nouveaux membres reçoivent automatiquement ces messages de vous dans leur boîte de réception.',
      on: 'Envoyer automatiquement',
      onText: "S'applique à tous ceux qui deviennent membres à partir de maintenant.",
      suggestion:
        'Bonjour {name}, super de vous avoir ici! Regardez autour de vous. Si vous avez une question, répondez simplement à ce message.',
      when: (n: number) => `Quand envoyer le message ${n}`,
      delay: (hours: number) =>
        hours === 0
          ? "Juste après l'adhésion"
          : hours % 24
            ? `Après ${hours} heures`
            : hours === 24
              ? 'Après une journée'
              : `Après ${hours / 24} jours`,
      message: (n: number) => `Message ${n}`,
      remove: (n: number) => `Supprimer le message ${n}`,
      add: 'Ajouter un message',
      hint: '{name} est remplacé par le nom du membre. Les membres qui retournent ne reçoivent pas ces messages à nouveau.',
      missing: "Écrivez au moins un message d'abord.",
      empty: 'Un message est toujours vide. Ecrivez quelque chose ou retirez-le.',
      save: "Enregistrer l'accueil",
      saved: 'Les nouveaux membres recevront ces messages à partir de maintenant.',
      savedOff: "Rien n'est envoyé tant que tu ne l'allumes pas.",
    },
    loyalty: {
      title: 'Récompenser la loyauté',
      text: 'Quiconque a été membre assez longtemps reçoit automatiquement quelque chose de vous. Pauses ne comptent pas.',
      none: 'Pas encore de récompense.',
      add: 'Ajouter une récompense',
      after: (n: number) => (n === 1 ? 'Après un mois' : `Après ${n} mois`),
      change: (name: string) => `${name}: modifier la récompense`,
      remove: (name: string) => `${name}: récompense finale`,
      types: { badge: 'Insigne', post: 'Publication', product: 'Produit', discount: 'Réduction' },
      discount: (percent: number, months: number) =>
        months === 1 ? `${percent}% pour un mois` : `${percent}% pour ${months} mois`,
      granted: (n: number) => `${n} donné`,
      months: 'Mois en tant que membre',
      monthsWrong: 'Saisissez un numéro de 1 à 120.',
      reach: (n: number) =>
        n === 0
          ? "Personne n'est ici depuis si longtemps."
          : n === 1
            ? 'Un membre est déjà ici depuis si longtemps et sera également récompensé.'
            : `${n} membres sont déjà ici depuis si longtemps et seront également récompensés.`,
      reward: 'Récompenses',
      badge: 'Texte sur le badge',
      badgeHint:
        "Par exemple, ici pour un an. Il montre à côté du membre pendant que l'adhésion est en cours d'exécution.",
      badgeWrong: 'Donnez un SMS au badge.',
      which: { post: 'Quel poste ?', product: 'Quel produit ?' },
      whichHint: 'Reste accessible même après une annulation.',
      fields: {
        percent: 'Réduction',
        months: 'Durée',
        month: (n: number) => (n === 1 ? 'Un mois' : `${n} mois`),
      },
      discountHint:
        "S'applique à partir du prochain paiement et seulement aux paiements mensuels. Si une remise est déjà en cours, celui-ci suit.",
      message: 'Message avec elle, en option',
      messageHint: '{name} est remplacé par le nom du membre.',
      messageOff: "Les messages ne sont envoyés qu'une fois que vous allumez votre boîte de réception.",
      suggestion: 'Merci pour votre fidélité, {name}!',
      save: 'Sauver la récompense',
      saved: 'Sauvé. Les récompenses sont données automatiquement.',
      end: 'Mettre fin à cette récompense ?',
      endText: 'Ce qui a été donné reste. Seuls les badges disparaissent.',
      endNow: 'Fin',
      ended: 'Fin de la rémunération',
    },
    annual: {
      title: 'Offre de facturation annuelle',
      text: "Après deux mois payés, les membres voient combien le prix annuel économise sur leur page d'adhésion et obtenir un email à ce sujet.",
      on: 'Offre automatique',
      onText: "S'applique aux niveaux dont le prix annuel est inférieur à douze prix mensuels.",
      saved: 'La facturation annuelle est offerte.',
      savedOff: "La facturation annuelle n'est plus offerte.",
    },
    winBack: {
      title: "Gagner d'anciens membres",
      text: 'Les personnes qui ne sont plus membres reçoivent un email avec une réduction personnelle à ces moments.',
      after: (days) => `${days} jours après la fin`,
      fields: {
        percent: 'Réduction',
        none: 'Aucune offre',
        months: 'Durée',
        month: (n) => (n === 1 ? 'Un mois' : `${n} mois`),
      },
      hint: "Une offre est valable 14 jours et s'applique aux prix mensuels. Elle ne s'adresse qu'aux personnes qui l'ont atteint ou qui l'ont fait dans les derniers jours, et elle peut être utilisée au plus une fois en douze mois.",
      save: 'Enregistrer les offres',
      saved: "Les offres s'éteignent automatiquement.",
      savedOff: 'Aucune offre ne sort.',
    },
  },
};
