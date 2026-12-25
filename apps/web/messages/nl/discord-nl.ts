import type { discordDe } from '../discord-de';

export const discordNl: typeof discordDe = {
  discord: {
    title: 'Discord',
    connect: 'Server verbinden',
    intro:
      'Verbind uw Discord server. Nieuwe leden krijgen automatisch de rol voor hun niveau en verliezen deze wanneer hun lidmaatschap eindigt.',
    permissions:
      'Discord zal u vragen om twee permissies voor onze bot: het beheren van rollen en het maken van uitnodigingen. Het doet niet lezen berichten. Discord toont ons ook uw gebruikersnaam, die we niet opslaan.',
    notReady: 'Discord kan hier nu niet verbonden zijn.',
    connected: 'Uw server is verbonden. Kies nu een rol voor elk niveau.',
    failed: {
      abgelaufen: 'Dat duurde te lang.',
      abgebrochen: 'Je hebt de verbinding verbroken.',
      anbieter: 'Discord reageerde niet goed. Probeer het opnieuw in een paar minuten.',
      vergeben: 'Deze server is al verbonden met een andere pagina. Verbreek deze eerst daar.',
    },
    active: 'Verbonden',
    disconnected: 'Verbinding verbroken',
    disconnectedText:
      'Onze bot staat niet meer op uw server. Verbind het opnieuw, uw rollen per niveau worden bewaard.',
    reconnect: 'Verbinding herstellen',
    members: (count: number) =>
      count === 0
        ? 'Er is nog geen lid bijgekomen'
        : count === 1
          ? 'Eén lid is toegetreden'
          : `${count} leden zijn toegetreden`,
    options: (name: string) => `Opties voor ${name}`,
    remove: 'Verbinding verbreken',
    removeTitle: (name: string) => `Verbinding verbreken${name}”?`,
    removeText: 'De bot verlaat uw server. Roles al gegeven blijven daar totdat u ze zelf verwijdert.',
    removed: 'Server verbroken',
    roles: 'Rol per niveau',
    rolesText:
      'Uw leden zijn lid van de leden in hun account. Binnen een paar minuten, wijzigingen hier ook van toepassing op iedereen die al is toegetreden.',
    noTiers: 'Je hebt nog geen niveau.',
    toOffers: 'Een niveau aanmaken',
    noRole: 'Geen rol',
    tooHigh: (role: string) => `${role} (boven onze bot)`,
    order:
      'Ontbreekt een rol of kun je deze niet selecteren? Open in Discord de serverinstellingen, kies Rollen, sleep de rol van onze bot erboven en herlaad deze pagina.',
    gone: (role: string) => `De rol${role}Er bestaat niet langer meer op DiscordKies er nog een.`,
    refused: (role: string) =>
      `Discord laat ons de rol niet geven .${role}Sleep onze robot rol erboven en sla weer op.`,
    noAnswer: 'Discord reageert nu niet. Herlaad de pagina in een paar minuten om rollen te veranderen.',
  },
  myDiscord: {
    title: 'Discord',
    text: 'Uw lidmaatschap omvat een plaats op deze servers. Om toe te treden, u zich aanmeldt bij Discord. Wij bewaren alleen uw naam en ID daar.',
    join: 'Sluit je aan',
    joinOf: (server: string) => `Doe mee met ${server}`,
    joined: 'Verbonden',
    account: (name: string) => `Uw Discord account: ${name}`,
    unlink: 'Verbinding verbreken',
    unlinkOf: 'Verbinding verbreken Discord',
    unlinkTitle: 'De verbinding verbreken Discord?',
    unlinkText: 'Op alle servers verlies je de rollen die je via je lidmaatschappen hebt gekregen.',
    unlinked: 'Discord afgesloten',
    welcome: 'U bevindt zich op de server. U ziet uw rol in Discord.',
    failed: {
      abgelaufen: 'Dat duurde te lang.',
      abgebrochen: 'Je hebt afgezegd om mee te doen.',
      anbieter: 'Discord reageerde niet goed. Probeer het opnieuw in een paar minuten.',
      kein_zugang: 'Je hebt een actief lidmaatschap nodig met de juiste niveau voor deze server.',
      konto_vergeben:
        'Deze Discord account is hier al gekoppeld aan een ander account. Verbreek het daar eerst.',
      gesperrt: 'Je bent verbannen van deze server. Neem contact op met de maker.',
      zu_viele: 'U heeft bereikt het aantal servers Discord staat. Laat eerst een.',
      beitritt: 'Doe mee met het werk niet. Probeer het opnieuw in een paar minuten.',
    },
  },
};
