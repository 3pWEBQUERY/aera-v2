import type { automationsDe } from '../automations-de';

const delay = (hours: number) =>
  hours === 0
    ? 'meteen'
    : hours === 1
      ? 'na een uur'
      : hours % 24
        ? `na ${hours} uur`
        : hours === 24
          ? 'na een dag'
          : `na ${hours / 24} dagen`;
const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export const automationsNl: typeof automationsDe = {
  automations: {
    title: 'Automatiseringen',
    lead: 'U beslist wat er gebeurt bij welke gelegenheid. Ovateo doet de rest, zelfs als je weg bent.',
    inboxOff:
      'Uw postvak IN is uitgeschakeld, dus er worden geen berichten verzonden. U kunt het in uw instellingen inschakelen.',
    add: 'Nieuwe automatisering',
    edit: 'Automatisering bewerken',
    ideas: 'Waar wil je beginnen?',
    ideasText: 'Neem een suggestie en maak het je eigen, of begin met een lege automatisering.',
    use: 'Gebruik',
    useIdea: (name) => `Gebruiken${name}”`,
    templates: [
      {
        name: 'Bedankt voor een tip.',
        trigger: 'tipped',
        delay_hours: 0,
        text: 'Hi {name}, heel erg bedankt voor uw tip! Het helpt echt.',
      },
      {
        name: 'Check in na een aankoop',
        trigger: 'purchased',
        delay_hours: 72,
        text: 'Hi {name}, vind je het leuk wat je gekocht? Als er iets niet werkt, gewoon antwoord hier.',
      },
      {
        name: 'Vraag waarom iemand annuleert',
        trigger: 'member_canceling',
        delay_hours: 24,
        text: 'Hallo {name}, het spijt me dat u weggaat.',
      },
    ],
    triggers: {
      member_started: 'Iemand wordt lid',
      member_canceling: 'Een lid annuleert',
      member_ended: 'Een lidmaatschap eindigt',
      followed: 'Iemand volgt je.',
      purchased: 'Iemand koopt iets.',
      tipped: 'Iemand laat een tip achter.',
    },
    names: {
      member_started: 'Nieuw lid',
      member_canceling: 'Annulering',
      member_ended: 'Einde van het lidmaatschap',
      followed: 'Nieuwe volger',
      purchased: 'Aankoop',
      tipped: 'Fooi',
    },
    hints: {
      member_started: 'Uw welkom voor nieuwe leden woont onder de leden. Beide run zij aan zij.',
      member_canceling: 'Telt zodra iemand annuleert, hun betaalde tijd loopt dan nog.',
      member_ended: 'Telt als de toegang echt eindigt, iedereen die terugkomt voordat dat wordt weggelaten.',
      followed: 'Telt één keer per persoon. Na een aankoop telt niet.',
      purchased: 'Omvat individueel verkochte posten en producten. Gerefinancierde aankopen tellen niet mee.',
      tipped: 'Telt zodra de betaling is aangekomen.',
    },
    when: (trigger, only) => (only.length ? `${trigger} (${only.join(', ')})` : trigger),
    then: (hours, what) => `${delay(hours)} ${what}`,
    messageStep: 'een bericht',
    accessStep: (name) => `toegang tot${name}”`,
    gone: 'Niet meer beschikbaar',
    runs: ({ done, waiting, failed }) =>
      [
        done === 1 ? '1 stap gedaan' : `${done} stappen gezet`,
        ...(waiting ? [`${waiting} gepland`] : []),
        ...(failed ? [`${failed} is mislukt`] : []),
      ].join(' · '),
    toggle: (name) => `Zet ${name} aan`,
    turnedOn: 'Automatisering ingeschakeld',
    turnedOff: 'Automatisering uitgeschakeld. Geplande stappen zullen niet lopen.',
    change: (name) => `${name} bewerken`,
    remove: (name) => `Schrappen: ${name}`,
    removeTitle: (name) => `Verwijderen${name}”?`,
    removeText: (waiting) =>
      waiting
        ? `${waiting === 1 ? 'Een geplande stap' : `${waiting} geplande stappen`} zal niet lopen. Wat is er al gebeurd blijft.`
        : 'Wat al gebeurd is, blijft bestaan.',
    removeAction: 'Verwijderen',
    removed: 'Automatisering verwijderd',
    full: (limit) => `U kunt niet hebben meer dan ${limit} automatiseringen. Verwijder eerst een.`,

    name: 'Naam',
    nameHint: 'Alleen voor jou, niemand anders ziet het.',
    nameMissing: 'Geef de automatisering een naam.',
    ifTitle: 'Wanneer',
    trigger: 'Aanleiding',
    tiers: 'Alleen voor deze niveaus',
    tiersHint: 'Als je er geen kiest, is het van toepassing op alle niveaus.',
    item: 'Wat ze kopen.',
    anyItem: 'Alles',
    once: 'Alleen de eerste keer.',
    onceText: 'Gebeurt een keer per persoon, zelfs als de gelegenheid komt weer.',
    thenTitle: 'Daarna',
    step: (n) => `Stap ${n}`,
    removeStep: (n) => `Stap ${n} verwijderen`,
    addStep: 'Nog een stap.',
    types: { message: 'Bericht aan hun postvak IN', access: 'Toegang geven' },
    delayOf: (n) => `Tijdschema van stap ${n}`,
    delay: (hours) => upper(delay(hours)),
    text: (n) => `Bericht in stap ${n}`,
    textHint: '{name} wordt vervangen door de naam van de persoon.',
    textMissing: 'Schrijf eerst een bericht.',
    accessTo: (n) => `Toegang in stap ${n}`,
    accessHint: 'Ze komen er alleen achter als je ze ook een bericht stuurt.',
    accessMissing: 'Kies waar ze toegang toe krijgen, het moet gepubliceerd worden.',
    daysOf: (n) => `Duur van de toegang in stap ${n}`,
    forever: 'Geen einddatum',
    days: (n) => (n === 365 ? 'Eén jaar' : `${n} dagen`),
    on: 'Aangeschakeld',
    onText: 'Geldt voor alles wat er vanaf nu gebeurt.',
    saved: 'Automatisering opgeslagen',
    savedOff: 'Er gebeurt niets tot je hem aanzet.',
  },
};
