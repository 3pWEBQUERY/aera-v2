import type { streamDe } from '../stream-de';

export const streamIt: typeof streamDe = {
  stream: {
    overlays: 'Overlays',
    overlaysIntro:
      'Mostra sul tuo flusso che ti ha supportato per ultimo, che ha dato il massimo, o quanto sei vicino al tuo obiettivo di finanziamento.',
    add: 'Aggiungi sovrapposizione',
    kinds: { recent: 'Nuovi sostenitori', top: 'Classifica', goal: 'Obiettivo del finanziamento' },
    periods: {
      day: 'Ultime 24 ore',
      week: 'Ultimi 7 giorni',
      month: 'Ultimi 30 giorni',
      all: 'Tutto il tempo',
    },
    recentTitle: 'Nuovi sostenitori',
    topTitle: {
      day: 'Top oggi',
      week: 'Top questa settimana',
      month: 'Top questo mese',
      all: 'I migliori sostenitori',
    },
    nobody: 'Qualcuno mi ha chiamato.',
    nobodyYet: 'Non ancora, sii il primo!',
    editLabel: (name) => `Personalizzare ${name}`,
    editTitle: 'Personalizza il sovrapposizione',
    count: 'Numero di post',
    period: 'Periodo',
    showAmount: 'Mostra gli importi',
    showAmountRecent: "L'importo appare accanto ad ogni nome.",
    showAmountTop: 'Il totale nella tua valuta appare accanto a ogni nome. I fan senza un nome non contano.',
    showAmountGoal: 'Senza importi, mostra solo la percentuale raggiunta.',
    goalExample: 'Nuovo microfono',
    goalNote: "L'overlay mostra l'obiettivo sulla tua pagina. Se non c'è, rimane vuoto in streaming.",
    toGoal: 'Vai al finanziamento obiettivo',
    removeText: 'Questo sovrapposizione non apparirà più nel OBS. Questo non può essere annullato.',
    linkText:
      'Copialo ora, non lo mostreremo di nuovo. Chiunque con questo link può vedere questo overlay, quindi non mostrarlo in streaming.',
    steps: [
      'Nel OBS o Streamlabs, aggiungere una fonte di browser sotto “Fonti”.',
      'Incolla il collegamento come il URL, con larghezza 400 e altezza 600.',
      "Sposta l'overlay dove vuoi.",
    ],

    messages: 'Messaggi sul flusso',
    messagesIntro:
      "Questo vale per i fan dei messaggi scrivere con una mancia. Essi appaiono nell'avviso se la vostra fonte li mostra.",
    approval: "Mostra solo dopo l'approvazione",
    approvalHint:
      "L'allerta aspetta che tu o il tuo moderatore decida. Se rifiutato, viene eseguito senza il messaggio.",
    readAloud: 'Leggi il messaggio aloud',
    readAloudHint: 'Dopo il suono, una voce del computer legge il testo.',
    minimum: 'Messaggio da questo importo',
    minimumHint:
      "Sotto di esso, l'avviso viene eseguito senza il messaggio. Lascia vuoto per includerlo sempre.",
    moderatorLink: 'Link per il tuo moderatore',
    moderatorHint: 'Consente a qualcuno di approvare i messaggi per voi, senza un account.',
    moderatorOn: "C'è un link valido. Non lo mostreremo di nuovo.",
    moderatorCreate: 'Creare link',
    moderatorRevoke: 'Revoca',
    moderatorRevoked: 'Il link non funziona più.',
    moderatorRenew: "L'attuale link smetterà di funzionare. Invia il nuovo al tuo moderatore.",
    moderatorText:
      'Copialo ora, non lo mostreremo di nuovo. Chiunque con questo link può vedere i messaggi di attesa e decidere su di loro.',
    pending: "Attendere l'approvazione",
    nonePending: 'Non ci sono messaggi in attesa, quelli nuovi appaiono qui da soli.',
    approve: 'Approvo',
    approveLabel: (name) => `Approvo messaggio da ${name}`,
    reject: 'Rifiuti',
    rejectLabel: (name) => `Rifiutare il messaggio dal ${name}`,

    moderationTitle: (name) => `Messaggi sul flusso di ${name}`,
    moderationLead: 'I messaggi approvati appaiono subito. Nessuno vede quelli respinti in streaming.',
    moderationLoading: 'Caricamento di messaggi...',
    moderationOffline: 'Nessun collegamento in questo momento. Continueremo a provare.',
    moderationInvalid: 'Questo link non funziona più',
    moderationInvalidLead: 'Chiedi alla persona che sta trasmettendo per una nuova.',
  },
};
