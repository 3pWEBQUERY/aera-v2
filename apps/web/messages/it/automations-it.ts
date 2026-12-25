import type { automationsDe } from '../automations-de';

const delay = (hours: number) =>
  hours === 0
    ? 'subito.'
    : hours === 1
      ? "dopo un'ora"
      : hours % 24
        ? `dopo ${hours} ore`
        : hours === 24
          ? 'dopo un giorno'
          : `dopo ${hours / 24} giorni`;
const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export const automationsIt: typeof automationsDe = {
  automations: {
    title: 'Automazioni',
    lead: 'Decidi cosa succede in quale occasione. Ovateo fa il resto, anche quando sei via.',
    inboxOff:
      'La tua casella di posta è disattivata, quindi nessun messaggio viene inviato. Puoi accenderlo nelle tue impostazioni.',
    add: 'Nuova automazione',
    edit: "Modifica dell'automazione",
    ideas: 'Dove vorresti iniziare?',
    ideasText: "Prendere un suggerimento e farlo da soli, o iniziare con un'automazione vuota.",
    use: 'Uso',
    useIdea: (name) => `Utilizzare “${name}”`,
    templates: [
      {
        name: 'Ringraziamenti per una soffiata',
        trigger: 'tipped',
        delay_hours: 0,
        text: 'Ciao {name}, grazie mille per la tua mancia!',
      },
      {
        name: "Check-in dopo l'acquisto",
        trigger: 'purchased',
        delay_hours: 72,
        text: 'Ciao {name}, ti piace quello che hai comprato? Se qualcosa non funziona, basta rispondere qui.',
      },
      {
        name: 'Chiedi perché qualcuno cancella',
        trigger: 'member_canceling',
        delay_hours: 24,
        text: 'Ciao {name}, mi dispiace vederti andare.',
      },
    ],
    triggers: {
      member_started: 'Qualcuno diventa un membro',
      member_canceling: 'Un membro cancella',
      member_ended: "L'adesione termina",
      followed: 'Qualcuno ti segue',
      purchased: 'Qualcuno compra qualcosa.',
      tipped: 'Qualcuno lascia una mancia',
    },
    names: {
      member_started: 'Nuovo membro',
      member_canceling: 'Cancellazione',
      member_ended: "Fine dell'adesione",
      followed: 'Nuovo follower',
      purchased: 'Acquisto',
      tipped: 'Mancia',
    },
    hints: {
      member_started:
        'Il vostro benvenuto per i nuovi membri vive sotto “Keep membri”. Entrambi gestiscono fianco a fianco.',
      member_canceling: "Conta appena qualcuno cancella, il tempo pagato e' ancora in funzione.",
      member_ended:
        "Conta quando l'accesso finisce davvero, chiunque si ricongiunge prima che questo venga lasciato fuori.",
      followed: 'Conta una volta a persona. Seguendo un acquisto non conta.',
      purchased: 'Coperte post venduti singolarmente e prodotti. Gli acquisti rimborsati non contano.',
      tipped: 'Conta non appena il pagamento è arrivato.',
    },
    when: (trigger, only) => (only.length ? `${trigger} (${only.join(', ')})` : trigger),
    then: (hours, what) => `${delay(hours)} ${what}`,
    messageStep: 'un messaggio',
    accessStep: (name) => `accesso a “${name}”`,
    gone: 'Non più disponibile',
    runs: ({ done, waiting, failed }) =>
      [
        done === 1 ? '1 passo compiuto' : `${done} passi fatti`,
        ...(waiting ? [`${waiting} programmato`] : []),
        ...(failed ? [`${failed} guasto`] : []),
      ].join(' · '),
    toggle: (name) => `Accensione ${name}`,
    turnedOn: 'Automazione attivata',
    turnedOff: "L'automazione si è spenta. I passaggi programmati non verranno eseguiti.",
    change: (name) => `Modifica ${name}`,
    remove: (name) => `Eliminare ${name}`,
    removeTitle: (name) => `Eliminare “${name}”?`,
    removeText: (waiting) =>
      waiting
        ? `${waiting === 1 ? 'Un passo programmato' : `${waiting} passi programmati`} non correrà. Ciò che è già accaduto rimane.`
        : 'Quello che è già successo rimane.',
    removeAction: 'Elimina',
    removed: 'Automazione cancellata',
    full: (limit) => `Non si possono avere più di ${limit} automazioni.`,

    name: 'Nome',
    nameHint: 'Solo per te, nessun altro lo vede.',
    nameMissing: "Date un nome all'automazione.",
    ifTitle: 'Quando',
    trigger: 'Occasioni',
    tiers: 'Solo per questi livelli',
    tiersHint: 'Se non si sceglie nessuno, si applica a tutti i livelli.',
    item: 'Che cosa comprano',
    anyItem: 'Qualsiasi cosa.',
    once: 'Solo la prima volta',
    onceText: "Succede una volta a persona, anche se l'occasione si presenta di nuovo.",
    thenTitle: 'Allora',
    step: (n) => `Fase ${n}`,
    removeStep: (n) => `Rimuovi il passaggio ${n}`,
    addStep: 'Un altro passo',
    types: { message: 'Messaggio alla loro casella di posta', access: 'Dare accesso' },
    delayOf: (n) => `Rilevamento del passo ${n}`,
    delay: (hours) => upper(delay(hours)),
    text: (n) => `Messaggio al passo ${n}`,
    textHint: '{name} viene sostituito con il nome della persona.',
    textMissing: 'Scrivi prima un messaggio.',
    accessTo: (n) => `Accesso al passo ${n}`,
    accessHint: 'Essi scoprire solo se si inviano anche loro un messaggio.',
    accessMissing: 'Scegli a cosa hanno accesso. Deve essere pubblicato.',
    daysOf: (n) => `Lunghezza dell'accesso al passo ${n}`,
    forever: 'Nessuna data di fine',
    days: (n) => (n === 365 ? 'Un anno' : `${n} giorni`),
    on: 'Acceso',
    onText: "Riguarda tutto quello che succede d'ora in poi.",
    saved: 'Automazione salvata',
    savedOff: "Salvata, non succede niente finche' non lo accenda.",
  },
};
