import type { channelsDe } from '../channels-de';

export const channelsFr: typeof channelsDe = {
  channels: {
    title: 'Canaux',
    intro:
      'Liez vos canaux sur Twitch, YouTube ou Kick. Lorsque vous êtes en direct, votre page affiche le flux à côté des pourboires et des abonnements.',
    link: (platform) => `Lien ${platform}`,
    add: 'Lien avec une chaîne',
    notReady: 'Les canaux ne peuvent pas être reliés ici en ce moment.',
    youtube:
      "Sur YouTube nous pouvons seulement voir si vous êtes en direct. Nouveaux abonnés et le chat ne sont pas ouverts à d'autres applications là-bas.",
    linked: (name) => `L'article ${name} est lié.`,
    failed: {
      abgelaufen: 'Ça a pris trop de temps.',
      abgebrochen: 'Vous avez annulé le lien entre la chaîne.',
      anbieter: "La plate-forme n'a pas répondu correctement. Essayez encore dans quelques minutes.",
      rechte: 'Une autorisation est manquante. Essayez encore et laissez chaque case cochée.',
      kein_kanal:
        "Ce compte n'a pas de canal. Créez un premier compte ou connectez-vous avec un autre compte.",
      vergeben: "Cette chaîne est déjà liée à une autre page. Déconnectez-la d'abord.",
      zu_viele: 'Vous ne pouvez pas relier plus de dix canaux.',
    },
    active: 'Lié',
    live: 'Vivant',
    disconnected: 'Déconnecté',
    disconnectedText: (platform) =>
      `${platform} ne nous permet plus d'entrer. Relier la chaîne, vos paramètres resteront.`,
    checkedAt: (when) => `Dernière vérification : ${when}`,
    notChecked: 'Non encore vérifié',
    options: (name) => `Options pour ${name}`,
    check: 'Vérifiez maintenant',
    isLive: 'La chaîne est en direct.',
    notLive: "La chaîne n'est pas en direct.",
    relink: 'Reliez',
    remove: 'Déconnecter',
    removeTitle: (name) => `Déconnecter ${name}?`,
    removeText:
      "Nous allons supprimer notre accès au canal. L'affichage en direct, ses alertes et la commande chat s'arrêteront. Vous pouvez le lier à nouveau à tout moment.",
    removed: 'Chaîne non liée',
    showLive: 'Afficher sur ma page',
    showLiveHint: 'Le canal apparaît sous votre nom. Quand vous êtes en direct, votre flux y joue aussi.',
    notify: 'Email mes fans',
    notifyHint:
      'Aller aux membres et aux abonnés qui veulent des courriels. Au plus une fois toutes les douze heures.',
    chat: 'Commande de chat',
    chatOn: (command) => `Votre canal répond ${command} avec le lien vers votre page.`,
    chatOff: 'Les fans tapent une commande et votre canal répond avec le lien vers votre page.',
    chatEdit: 'Modifier le texte',
    chatTitle: 'Commande de chat',
    command: 'Commande',
    commandHint: "Une marque d'exclamation et un mot.",
    commandInvalid: "Commencez par une marque d'exclamation, par exemple !support.",
    text: 'Réponse',
    textHint: "Nous ajoutons le lien à votre page. D'autres liens ne fonctionnent pas ici.",
    textMissing: 'Rédigez une réponse.',
    textLink: "Prenez l'adresse. Nous ajoutons le lien à votre page nous-mêmes.",
    preview: 'Comment votre canal répond',
    chatAllowTitle: (platform) => `${platform} vous redemandera`,
    chatAllowText: (platform) =>
      `Pour que votre canal réponde en chat, nous avons besoin d'une autre autorisation de ${platform}: pour lire le chat et y écrire. Nous recherchons seulement la commande et ne stockons aucun message.`,
    chatAllow: (platform) => `Continuer jusqu'à ${platform}`,
  },
  liveNow: {
    channels: 'Canaux',
    on: (platform) => `le ${platform}`,
    title: 'Vive maintenant',
    play: (platform) => `Jouez le flux à partir de ${platform}`,
    note: 'Charge uniquement lorsque vous appuyez sur',
    open: (platform) => `Regardez sur ${platform}`,
    support: 'Vous aimez le ruisseau ?',
  },
};
