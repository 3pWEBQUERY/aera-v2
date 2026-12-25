import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { guestErrorsDe, guestsDe } from '../guests-de';

const most = SPLIT_MAX_BPS / 100;

export const guestsNl: typeof guestsDe = {
  guests: {
    title: 'Gastenposten',
    none: 'Nodig iemand uit om een bericht te schrijven voor uw pagina. Uitnodigingen naar u verschijnen hier ook.',
    invite: 'Nodig een gast uit',
    to: 'Wie nodig je uit?',
    toHint: 'Het adres van hun pagina of alleen de naam erin, bijvoorbeeld lea.',
    percent: 'Aandeel van gasten in procent',
    percentHint: `0 tot ${most}. Het aandeel is van toepassing wanneer iemand deze post koopt of geeft.`,
    topic: 'Onderwerp (facultatief)',
    topicHint: 'Waar zou het over moeten gaan?',
    send: 'Uitnodiging verzenden',
    sent: 'Uitnodiging is onderweg.',
    wrong: {
      required: 'Voer het adres van een pagina in.',
      not_found: 'Deze pagina bestaat niet. Controleer het adres.',
      own_page: 'Dat is je eigen pagina.',
      percent: `Voer een getal in van 0 tot ${most}.`,
    },

    hosting: 'Gast op uw pagina',
    writing: 'Je schrijft als gast',
    share: (percent) => `${percent} % aandeel`,
    noShare: 'geen aandeel',
    topicIs: (topic) => `Onderwerp: ${topic}`,
    noteIs: (note) => `Noot: ${note}`,
    host: {
      invited: 'Wachten op de post',
      submitted: 'Het ontwerp is een van uw posten.',
      published: 'Gepubliceerd',
      removed: 'Verwijderd',
      declined: 'Afgewezen',
      ended: 'Einde',
    },
    returned: 'Keer terug, wachtend op een nieuwe versie',
    guest: {
      invited: 'Wachten op je post',
      submitted: 'Ingediend, nog niet gepubliceerd',
      published: 'Gepubliceerd',
      removed: 'Van de pagina gehaald',
      declined: 'Afgewezen',
      ended: 'Einde',
    },
    needsChange: 'Gelieve het te herzien en opnieuw in te dienen',

    withdraw: 'Terugtrekken',
    inviteWithdrawn: 'Uitnodiging ingetrokken',
    open: 'Open concept',
    view: 'Beeld',
    giveBack: 'Terugkeer',
    giveBackTitle: (name) => `Keer de post terug naar ${name}`,
    giveBackText: 'Het ontwerp verdwijnt uit je posten, inclusief alles wat je veranderd hebt.',
    note: 'Wat ontbreekt er?',
    noteMissing: 'Zeg kort wat er moet veranderen.',
    givenBack: 'Teruggekeerd',

    decline: 'Afwijzen',
    declined: 'Afgewezen',
    submit: 'Verzenden',
    submitTitle: (name) => `Stuur een post voor ${name}`,
    pickPost: 'Welke post?',
    pick: 'Selecteren',
    pickHint: 'Schrijf het zoals elke andere post en sla het op als een concept.',
    noPosts: 'Je hebt nog geen post. Schrijf er eerst een en sla het op als een concept.',
    terms: (name) =>
      `${name} krijgt een kopie als concept en beslist over prijs, toegang en publicatie. Na publicatie blijft de post daar, met je naam. Er verandert niets aan je eigen naam.`,
    termsShare: (percent) => `U krijgt ${percent} % van elke aankoop, na alle kosten.`,
    submitted: 'Ingediend',
    postWrong: {
      required: 'Selecteer een bericht.',
      not_found: 'Deze post bestaat niet meer. Herlaad de pagina.',
      incomplete: 'Er ontbreekt nog iets in deze post, zoals een titel, tekst of een bestand.',
      processing: 'Er wordt nog een bestand voorbereid. Probeer het over een paar minuten opnieuw.',
    },
    takeBack: 'Terugtrekken',
    takeBackTitle: 'Deze post intrekken?',
    takeBackText: (name) =>
      `Het ontwerp verdwijnt voor ${name}. Je eigen post blijft. Om opnieuw in te dienen heb je een nieuwe uitnodiging nodig.`,
    takenBack: 'Uit de vaart genomen post',

    by: 'Gastpost door',
    editorHint: (name) =>
      `Gastpost door ${name}. U kunt alles veranderen. Zodra gepubliceerd, de naam verschijnt met de post.`,
  },
};

export const guestErrorsNl: typeof guestErrorsDe = {
  already_published: 'Het bericht is al gepubliceerd.',
  host_storage_full: 'De andere pagina heeft geen ruimte meer voor deze video.',
  too_many_guests: `U kunt niet meer dan ${GUEST_POST_LIMIT} open uitnodigingen. terugtrekken een eerst.`,
};
