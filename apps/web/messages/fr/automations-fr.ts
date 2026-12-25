import type { automationsDe } from '../automations-de';

const delay = (hours: number) =>
  hours === 0
    ? 'Tout de suite'
    : hours === 1
      ? 'après une heure'
      : hours % 24
        ? `après ${hours} heures`
        : hours === 24
          ? 'après une journée'
          : `après ${hours / 24} jours`;
const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export const automationsFr: typeof automationsDe = {
  automations: {
    title: 'Automatisations',
    lead: 'Vous décidez ce qui se passe à quelle occasion. Ovateo fait le reste, même quand vous êtes loin.',
    inboxOff:
      "Votre boîte de réception est désactivée, donc aucun message n'est envoyé. Vous pouvez l'activer dans vos paramètres.",
    add: 'Nouvelle automatisation',
    edit: "Éditer l'automatisation",
    ideas: 'Par où voulez-vous commencer ?',
    ideasText: 'Prenez une suggestion et faites-la vous-même, ou commencez par une automatisation vide.',
    use: 'Utilisation',
    useIdea: (name) => `Utilisation${name}”`,
    templates: [
      {
        name: 'Dis merci pour un pourboire.',
        trigger: 'tipped',
        delay_hours: 0,
        text: 'Bonjour {name}, merci beaucoup pour votre pourboire!',
      },
      {
        name: 'Arrivée après un achat',
        trigger: 'purchased',
        delay_hours: 72,
        text: 'Bonjour {name}, aimez-vous ce que vous avez acheté? Si quelque chose ne fonctionne pas, répondez ici.',
      },
      {
        name: "Demandez pourquoi quelqu'un annule",
        trigger: 'member_canceling',
        delay_hours: 24,
        text: 'Bonjour {name}, je suis désolé de vous voir partir.',
      },
    ],
    triggers: {
      member_started: "Quelqu'un devient membre",
      member_canceling: 'Un membre annule',
      member_ended: 'Une adhésion prend fin',
      followed: "Quelqu'un te suit",
      purchased: "Quelqu'un achète quelque chose.",
      tipped: "Quelqu'un laisse un tuyau",
    },
    names: {
      member_started: 'Nouveau membre',
      member_canceling: 'Annulation',
      member_ended: 'Fin de la composition',
      followed: 'Nouveau suiveur',
      purchased: 'Achat',
      tipped: 'Pourboire',
    },
    hints: {
      member_started:
        'Votre accueil pour les nouveaux membres vit sous la barre des membres. Tous deux courent côte à côte.',
      member_canceling: "Il compte dès que quelqu'un annule, alors son temps payé est encore en cours.",
      member_ended:
        "Compte quand l'accès se termine vraiment. Quiconque se rejoindra avant cela est laissé de côté.",
      followed: 'Compte une fois par personne. Suivre par un achat ne compte pas.',
      purchased: 'Couvre les articles vendus individuellement et les produits.',
      tipped: 'Compte dès que le paiement est arrivé.',
    },
    when: (trigger, only) => (only.length ? `${trigger} (${only.join(', ')})` : trigger),
    then: (hours, what) => `${delay(hours)} ${what}`,
    messageStep: 'un message',
    accessStep: (name) => `l'accès à:${name}”`,
    gone: "N'est plus disponible",
    runs: ({ done, waiting, failed }) =>
      [
        done === 1 ? '1 étape effectuée' : `${done} étapes franchies`,
        ...(waiting ? [`${waiting} prévu`] : []),
        ...(failed ? [`${failed} échoué`] : []),
      ].join(' · '),
    toggle: (name) => `Allumez le ${name}`,
    turnedOn: 'Automatisation activée',
    turnedOff: "Automatisation désactivée. Étapes programmées ne s'exécutent pas.",
    change: (name) => `Modifier ${name}`,
    remove: (name) => `Supprimer ${name}`,
    removeTitle: (name) => `Supprimer ${name}?`,
    removeText: (waiting) =>
      waiting
        ? `${waiting === 1 ? 'Une étape prévue' : `${waiting} étapes prévues`} Ce qui s'est déjà passé reste.`
        : "Ce qui s'est déjà passé reste.",
    removeAction: 'Supprimer',
    removed: 'Automatisation supprimée',
    full: (limit) => `Vous ne pouvez pas avoir plus de ${limit} automatismes.`,

    name: 'Nom',
    nameHint: 'Pour toi, personne ne le voit.',
    nameMissing: "Donnez un nom à l'automatisation.",
    ifTitle: 'Quand',
    trigger: 'Occasion',
    tiers: 'Seulement pour ces niveaux',
    tiersHint: "Si vous n'en choisissez aucun, il s'applique à tous les niveaux.",
    item: "Ce qu'ils achètent",
    anyItem: "N'importe quoi",
    once: 'Seulement la première fois',
    onceText: "Ça arrive une fois par personne, même si l'occasion revient.",
    thenTitle: 'Alors',
    step: (n) => `Étape ${n}`,
    removeStep: (n) => `Supprimer l'étape ${n}`,
    addStep: 'Une autre étape',
    types: { message: 'Message à leur boîte de réception', access: 'Donner accès' },
    delayOf: (n) => `Calendrier de l'étape ${n}`,
    delay: (hours) => upper(delay(hours)),
    text: (n) => `Message à l'étape ${n}`,
    textHint: '{name} est remplacé par le nom de la personne.',
    textMissing: "Écris un message d'abord.",
    accessTo: (n) => `Accès à l'étape ${n}`,
    accessHint: 'Ils découvrent seulement si vous leur envoyez aussi un message.',
    accessMissing: 'Choisissez à quoi ils ont accès. Il doit être publié.',
    daysOf: (n) => `Longueur de l'accès à l'étape ${n}`,
    forever: 'Aucune date de fin',
    days: (n) => (n === 365 ? 'Un an' : `${n} jours`),
    on: 'Allumé',
    onText: "S'applique à tout ce qui se passe à partir de maintenant.",
    saved: 'Automatisation enregistrée',
    savedOff: "Il ne se passe rien tant que tu ne l'allumes pas.",
  },
};
