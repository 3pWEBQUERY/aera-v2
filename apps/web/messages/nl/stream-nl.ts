import type { streamDe } from '../stream-de';

export const streamNl: typeof streamDe = {
  stream: {
    overlays: 'Overlays',
    overlaysIntro:
      'Toon op uw stream die u het laatst ondersteund, wie gaf de meeste, of hoe dicht je bent bij uw financiering doel. Elke overlay is een browser bron van zijn eigen.',
    add: 'Overlay toevoegen',
    kinds: { recent: 'Recente supporters', top: 'Ranglijst', goal: 'Financieringsdoelstelling' },
    periods: {
      day: 'Afgelopen 24 uur',
      week: 'Afgelopen 7 dagen',
      month: 'Afgelopen 30 dagen',
      all: 'Altijd',
    },
    recentTitle: 'Recente supporters',
    topTitle: {
      day: 'Top vandaag',
      week: 'Top deze week',
      month: 'Top deze maand',
      all: 'Grootste supporters',
    },
    nobody: 'Iemand',
    nobodyYet: 'Nog niemand, wees de eerste.',
    editLabel: (name) => `Aanpassen ${name}`,
    editTitle: 'Overlay aanpassen',
    count: 'Aantal plaatsen',
    period: 'Periode',
    showAmount: 'Bedragen tonen',
    showAmountRecent: 'Het bedrag verschijnt naast elke naam.',
    showAmountTop: 'Het totaal in uw valuta verschijnt naast elke naam. Fans zonder een naam niet tellen.',
    showAmountGoal: 'Zonder bedragen geeft het alleen het bereikte percentage weer.',
    goalExample: 'Nieuwe microfoon',
    goalNote: 'De overlay toont het doel op uw pagina. Als er geen, het blijft leeg op stream.',
    toGoal: 'Ga naar de financieringsdoelstelling',
    removeText: 'Deze overlay zal niet meer verschijnen in OBS. Dit kan niet ongedaan worden gemaakt.',
    linkText:
      'Kopieer het nu, we zullen het niet weer laten zien. Iedereen met deze link kan deze overlay zien, dus laat het niet zien op de stream.',
    steps: [
      'In OBS of Streamlabs, voeg een browser bron onder',
      'Plak de link als de URL, met breedte 400 en hoogte 600.',
      'Verplaats de overlay waar je het wilt. Het update vanzelf.',
    ],

    messages: 'Berichten op stream',
    messagesIntro:
      'Dit geldt voor berichten die fans schrijven met een tip. Ze verschijnen in de waarschuwing als uw bron ze toont.',
    approval: 'Alleen tonen na goedkeuring',
    approvalHint:
      'Het alarm wacht tot u of uw moderator beslist. Indien afgewezen, draait het zonder het bericht.',
    readAloud: 'Bericht hardop lezen',
    readAloudHint: 'Na het geluid leest een computerstem de tekst.',
    minimum: 'Bericht van dit bedrag',
    minimumHint: 'Hieronder draait het alarm zonder het bericht. Laat leeg om het altijd op te nemen.',
    moderatorLink: 'Link voor uw moderator',
    moderatorHint: 'Laat iemand berichten goedkeuren voor u, zonder een account.',
    moderatorOn: 'Er is een geldige link. We zullen het niet meer laten zien.',
    moderatorCreate: 'Koppeling maken',
    moderatorRevoke: 'Herroepen',
    moderatorRevoked: 'De link werkt niet meer.',
    moderatorRenew: 'De huidige link zal stoppen met werken. Stuur de nieuwe naar uw moderator.',
    moderatorText:
      'Kopieer het nu, zullen we het niet weer te laten zien. Iedereen met deze link kan wachten berichten zien en beslissen over hen. Geef het alleen aan mensen die je vertrouwt.',
    pending: 'Wachten op goedkeuring',
    nonePending: 'Er wachten geen berichten. Nieuwe verschijnen hier in hun eentje.',
    approve: 'Goedkeuring',
    approveLabel: (name) => `Bericht van de goedkeuring van ${name}`,
    reject: 'Weigeren',
    rejectLabel: (name) => `Bericht van ${name} weigeren`,

    moderationTitle: (name) => `Berichten op ${name} stream`,
    moderationLead:
      'Er verschijnen meteen goedgekeurde berichten. Niemand ziet afgewezen berichten op stream.',
    moderationLoading: 'Berichten worden geladen ...',
    moderationOffline: 'We blijven het proberen.',
    moderationInvalid: 'Deze link werkt niet meer',
    moderationInvalidLead: 'Vraag het aan de persoon die een nieuwe streamt.',
  },
};
