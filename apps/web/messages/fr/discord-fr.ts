import type { discordDe } from '../discord-de';

export const discordFr: typeof discordDe = {
  discord: {
    title: 'Discord',
    connect: 'Connecter le serveur',
    intro:
      'Connectez votre serveur Discord. Les nouveaux membres obtiennent automatiquement le rôle de leur niveau et le perdent lorsque leur adhésion prend fin.',
    permissions:
      "Discord vous demandera deux permissions pour notre bot : gérer les rôles et créer des invitations. Il ne lit pas les messages. Discord nous montre également votre nom d'utilisateur, que nous ne stockons pas.",
    notReady: 'Discord ne peut pas être connecté ici en ce moment.',
    connected: 'Votre serveur est connecté. Choisissez maintenant un rôle pour chaque niveau.',
    failed: {
      abgelaufen: 'Ça a pris trop de temps.',
      abgebrochen: 'Vous avez annulé la connexion.',
      anbieter: "Discord n'a pas répondu correctement. Réessayez en quelques minutes.",
      vergeben: "Ce serveur est déjà connecté à une autre page. Déconnectez-le d'abord.",
    },
    active: 'Connecté',
    disconnected: 'Déconnecté',
    disconnectedText:
      "Notre bot n'est plus sur votre serveur. Reconnectez-le, vos rôles par niveau sont conservés.",
    reconnect: 'Reconnecter',
    members: (count: number) =>
      count === 0
        ? "Aucun membre n'a encore rejoint"
        : count === 1
          ? "Un membre s'est joint"
          : `${count} membres se sont joints`,
    options: (name: string) => `Options pour ${name}`,
    remove: 'Déconnecter',
    removeTitle: (name: string) => `Déconnecter ${name}?`,
    removeText:
      "Le bot quitte votre serveur. Les rôles déjà donnés restent là jusqu'à ce que vous les supprimiez vous-même.",
    removed: 'Serveur déconnecté',
    roles: 'Rôle par niveau',
    rolesText:
      "Vos membres se joignent à eux dans leur compte. En quelques minutes, les changements ici s'appliquent également à tous ceux qui ont déjà rejoint.",
    noTiers: "Vous n'avez pas encore un niveau.",
    toOffers: 'Créer un niveau',
    noRole: 'Aucun rôle',
    tooHigh: (role: string) => `${role} (au-dessus de notre bot)`,
    order:
      'Un rôle manque ou ne peut pas être sélectionné ? Dans les paramètres du serveur Discord, placez le rôle de notre bot au-dessus de ce rôle, puis rechargez cette page.',
    gone: (role: string) => `Le rôle « ${role} » n’existe plus sur Discord. Choisissez-en un autre.`,
    refused: (role: string) =>
      `Discord won=t donnons le rôle -${role}=. Faites glisser notre rôle bot=s au-dessus de lui et économisez à nouveau.`,
    noAnswer:
      'Discord ne répond pas maintenant. Rechargez la page en quelques minutes pour changer les rôles.',
  },
  myDiscord: {
    title: 'Discord',
    text: "Votre adhésion inclut une place sur ces serveurs. Pour vous joindre, vous vous connectez à Discord. Nous n'y stockons que votre nom et votre ID.",
    join: 'Joindre',
    joinOf: (server: string) => `Joignez-vous au ${server}`,
    joined: 'Joigné',
    account: (name: string) => `Votre compte Discord: ${name}`,
    unlink: 'Déconnecter',
    unlinkOf: 'Déconnecter Discord',
    unlinkTitle: 'Déconnecter le Discord ?',
    unlinkText: 'Sur tous les serveurs, vous perdez les rôles que vous avez reçus grâce à vos abonnements.',
    unlinked: 'Discord déconnecté',
    welcome: 'Vous êtes sur le serveur. Vous pouvez voir votre rôle en Discord.',
    failed: {
      abgelaufen: 'Ça a pris trop de temps.',
      abgebrochen: 'Vous avez annulé de vous joindre.',
      anbieter: "Discord n'a pas répondu correctement. Réessayez en quelques minutes.",
      kein_zugang: "Vous avez besoin d'une adhésion active avec le bon niveau pour ce serveur.",
      konto_vergeben: "Ce compte Discord est déjà lié à un autre compte ici. Déconnectez-le d'abord.",
      gesperrt: 'Vous êtes banni de ce serveur. Contactez le créateur.',
      zu_viele: "Vous avez atteint le nombre de serveurs Discord permet. Laissez un d'abord.",
      beitritt: "Rejoindre n'a pas fonctionné. Essayez encore dans quelques minutes.",
    },
  },
};
