import type { discordDe } from './discord-de';

export const discordEn: typeof discordDe = {
  discord: {
    title: 'Discord',
    connect: 'Connect server',
    intro:
      'Connect your Discord server. New members get the role for their tier automatically and lose it when their membership ends.',
    permissions:
      'Discord will ask you for two permissions for our bot: manage roles and create invites. It doesn’t read messages. Discord also shows us your username, which we don’t store.',
    notReady: 'Discord can’t be connected here right now.',
    connected: 'Your server is connected. Now choose a role for each tier.',
    failed: {
      abgelaufen: 'That took too long. Try again.',
      abgebrochen: 'You canceled the connection.',
      anbieter: 'Discord didn’t respond properly. Try again in a few minutes.',
      vergeben: 'This server is already connected to another page. Disconnect it there first.',
    },
    active: 'Connected',
    disconnected: 'Disconnected',
    disconnectedText: 'Our bot is no longer on your server. Reconnect it, your roles per tier are kept.',
    reconnect: 'Reconnect',
    members: (count: number) =>
      count === 0
        ? 'No member has joined yet'
        : count === 1
          ? 'One member has joined'
          : `${count} members have joined`,
    options: (name: string) => `Options for ${name}`,
    remove: 'Disconnect',
    removeTitle: (name: string) => `Disconnect “${name}”?`,
    removeText: 'The bot leaves your server. Roles already given stay there until you remove them yourself.',
    removed: 'Server disconnected',
    roles: 'Role per tier',
    rolesText:
      'Your members join from “Memberships” in their account. Within a few minutes, changes here also apply to everyone who has already joined.',
    noTiers: 'You don’t have a tier yet.',
    toOffers: 'Create a tier',
    noRole: 'No role',
    tooHigh: (role: string) => `${role} (above our bot)`,
    order:
      'Is a role missing or can’t be selected? In Discord, open “Server Settings”, “Roles”, drag our bot’s role above it and reload this page.',
    gone: (role: string) => `The role “${role}” no longer exists on Discord. Choose another one.`,
    refused: (role: string) =>
      `Discord won’t let us give the role “${role}”. Drag our bot’s role above it there and save again.`,
    noAnswer: 'Discord isn’t responding right now. Reload the page in a few minutes to change roles.',
  },
  myDiscord: {
    title: 'Discord',
    text: 'Your membership includes a place on these servers. To join, you sign in to Discord. We only store your name and ID there.',
    join: 'Join',
    joinOf: (server: string) => `Join ${server}`,
    joined: 'Joined',
    account: (name: string) => `Your Discord account: ${name}`,
    unlink: 'Disconnect',
    unlinkOf: 'Disconnect Discord',
    unlinkTitle: 'Disconnect Discord?',
    unlinkText: 'On all servers, you lose the roles you received through your memberships.',
    unlinked: 'Discord disconnected',
    welcome: 'You’re on the server. You can see your role in Discord.',
    failed: {
      abgelaufen: 'That took too long. Try again.',
      abgebrochen: 'You canceled joining.',
      anbieter: 'Discord didn’t respond properly. Try again in a few minutes.',
      kein_zugang: 'You need an active membership with the right tier for this server.',
      konto_vergeben:
        'This Discord account is already linked to another account here. Disconnect it there first.',
      gesperrt: 'You’re banned from this server. Contact the creator.',
      zu_viele: 'You’ve reached the number of servers Discord allows. Leave one first.',
      beitritt: 'Joining didn’t work. Try again in a few minutes.',
    },
  },
};
