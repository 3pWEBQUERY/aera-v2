import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { guestErrorsDe, guestsDe } from '../guests-de';

const most = SPLIT_MAX_BPS / 100;

export const guestsIt: typeof guestsDe = {
  guests: {
    title: 'I messaggi degli ospiti',
    none: 'Invita qualcuno a scrivere un post per la tua pagina. Inviti a presentarti anche qui.',
    invite: 'Invita un ospite',
    to: 'Chi stai invitando?',
    toHint: "L'indirizzo della loro pagina o solo il nome in esso, per esempio lea.",
    percent: 'La quota degli ospiti in percentuale',
    percentHint: `0 a ${most}. La quota si applica quando qualcuno compra o regala questo singolo post.`,
    topic: 'Argomento (opzionale)',
    topicHint: 'Di cosa si tratta?',
    send: 'Invia invito',
    sent: "L'invito sta arrivando.",
    wrong: {
      required: "Inserisci l'indirizzo di una pagina.",
      not_found: "Questa pagina non esiste. Controlla l'indirizzo.",
      own_page: 'Questa è la tua pagina.',
      percent: `Inserisci un numero da 0 a ${most}.`,
    },

    hosting: 'Ospite nella tua pagina',
    writing: 'Stai scrivendo come ospite',
    share: (percent) => `${percent} % della quota`,
    noShare: 'nessuna parte',
    topicIs: (topic) => `Argomento: ${topic}`,
    noteIs: (note) => `Nota: ${note}`,
    host: {
      invited: 'Attendere il post',
      submitted: 'La bozza è tra i vostri post.',
      published: 'Pubblicato',
      removed: 'Eliminato',
      declined: 'Declinato',
      ended: 'Fine',
    },
    returned: 'Ritornato, in attesa di una nuova versione',
    guest: {
      invited: 'Attendere il tuo post',
      submitted: 'Inviato, non pubblicato ancora',
      published: 'Pubblicato',
      removed: 'Togliti dalla pagina',
      declined: 'Declinato',
      ended: 'Fine',
    },
    needsChange: 'Si prega di rivedere e inviarlo di nuovo',

    withdraw: 'Ritiro',
    inviteWithdrawn: 'Invito ritirato',
    open: 'Progetto aperto',
    view: 'Vista',
    giveBack: 'Ritorno',
    giveBackTitle: (name) => `Ritorna l'articolo a ${name}`,
    giveBackText: 'La bozza scompare dai tuoi post, incluso qualsiasi cosa tu abbia cambiato.',
    note: 'Cosa manca?',
    noteMissing: 'Brevemente dire che cosa dovrebbe cambiare.',
    givenBack: 'Ritornato',

    decline: 'Declinazione',
    declined: 'Declinato',
    submit: 'Inviare',
    submitTitle: (name) => `Invia un messaggio per ${name}`,
    pickPost: 'Quale post?',
    pick: 'Seleziona',
    pickHint: 'Scrivere come qualsiasi altro post e salvarlo come una bozza.',
    noPosts: 'Non hai ancora un post. Scrivine uno prima e salvalo come bozza.',
    terms: (name) =>
      `${name} riceve una copia come bozza e decide sul prezzo, l'accesso e la pubblicazione. Una volta pubblicato, il post rimane lì, con il tuo nome.`,
    termsShare: (percent) => `Si ottiene il ${percent} % di ogni singolo acquisto, dopo tutte le tasse.`,
    submitted: 'Inviato',
    postWrong: {
      required: 'Seleziona un post.',
      not_found: 'Questo post non esiste più. Ricarica la pagina.',
      incomplete: 'Qualcosa manca ancora da questo post, come un titolo, un testo o un file.',
      processing: 'Un file è ancora in fase di preparazione. Prova di nuovo in pochi minuti.',
    },
    takeBack: 'Ritiro',
    takeBackTitle: 'Ritira questo post?',
    takeBackText: (name) =>
      `Il progetto scompare per il ${name}. Il tuo post rimane. Per inviare di nuovo hai bisogno di un nuovo invito.`,
    takenBack: 'Posto ritirato',

    by: 'Posto ospite da',
    editorHint: (name) =>
      `Posto ospite di ${name}. È possibile modificare qualsiasi cosa. Una volta pubblicato, il nome appare con il post.`,
  },
};

export const guestErrorsIt: typeof guestErrorsDe = {
  already_published: 'Il post è già stato pubblicato.',
  host_storage_full: "L'altra pagina non ha più spazio per questo video.",
  too_many_guests: `Non si possono avere più di ${GUEST_POST_LIMIT} inviti aperti.`,
};
