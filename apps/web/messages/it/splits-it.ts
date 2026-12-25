import { SPLIT_INVITE_DAYS, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { splitErrorsDe, splitsDe } from '../splits-de';

const most = SPLIT_MAX_BPS / 100;

export const splitsIt: typeof splitsDe = {
  splits: {
    lead: 'Passa automaticamente a parte dei tuoi guadagni, per un post che hai fatto insieme o come una quota fissa, ad esempio per la modifica o la moderazione.',
    share: 'Ricavi collettivi',
    given: 'Tu dai.',
    givenNone: 'Non stai condividendo i ricavi con nessuno.',
    received: 'Tu sei',
    receivedNone: 'Quando qualcuno ti offre una parte, si presenta qui.',
    income: 'Azioni ricevute',
    incomeNone: 'Non ci sono ancora pagamenti. Questo è dove vedrai cosa hai ottenuto e per cosa.',
    incomeFrom: (name) => `dal ${name}`,
    incomeReturned: (amount) => `${amount} rimborsato`,
    secure: 'Per condividere i ricavi o accettare una quota, è necessario un secondo fattore.',

    to: 'Con chi?',
    toHint: `Indirizzo e-mail o indirizzo della pagina. Hanno ${SPLIT_INVITE_DAYS} giorni da accettare.`,
    what: 'Di cosa?',
    scope: { post: 'Un post', product: 'Un prodotto', course: 'Un corso', page: "L'intera pagina" },
    post: 'Post',
    product: 'Prodotto',
    course: 'Corso',
    pick: 'Seleziona',
    noPosts: 'Non hai ancora nessun post.',
    noProducts: 'Non hai ancora prodotti.',
    noCourses: 'Non hai ancora corsi.',
    kinds: 'Quali guadagni?',
    kind: {
      memberships: 'Abbonamenti',
      posts: 'Post e passaggi',
      products: 'Prodotti, corsi e pacchetti',
      contact: 'Messaggi, richieste e chiamate',
      tips: 'Mance',
    },
    kindShort: {
      memberships: 'adesioni',
      posts: 'Posti di lavoro',
      products: 'prodotti e corsi',
      contact: 'messaggi',
      tips: 'Consigli',
    },
    percent: 'Condividi in percentuale',
    percentHint: `1 a ${most}. Calcolato da ciò che è rimasto per voi dopo tutte le tasse.`,
    example: (given, all) => `Se sei lasciato con ${all} dopo le tasse, ${given} di esso è passato.`,
    role: 'Per cosa? (opzionale)',
    roleHint: 'Ad esempio modifica, moderazione o musica. Solo voi due vedete questo.',
    postNote:
      'Conta quando qualcuno compra o dona questo post da solo. I membri non appartengono a nessun singolo post.',
    send: 'Invia invito',
    sent: "L'invito sta arrivando.",
    wrong: {
      required: "Inserisci un indirizzo e-mail o l'indirizzo di una pagina.",
      not_found: "Questa pagina non esiste. Controllare l'indirizzo o utilizzare il loro indirizzo email.",
      own_page: 'Sei tu.',
      taken: "Questa persona ha gia' una parte qui.",
      target: 'Scegli a cosa si applica la quota.',
      kinds: 'Scegli almeno un tipo di guadagni.',
      percent: `Inserisci un numero da 1 a ${most}.`,
      too_much: `È possibile passare il ${most}% al massimo in totale. Abbassare questa quota o terminare un'altra.`,
    },

    of: (percent, about) => `${percent}% del ${about}`,
    gives: (percent, about) => `Hai il ${percent}% del ${about}`,
    quoted: (title) => `“${title}”`,
    status: {
      invited: 'Attendere una risposta',
      expired: 'Scadenza',
      active: 'Attivo',
      declined: 'Declinato',
      ended: 'Fine',
    },
    since: (date) => `dal ${date}`,
    until: (date) => `valido fino al ${date}`,
    withdraw: 'Ritiro',
    withdrawn: 'Invito ritirato',
    remove: 'Rimuovi',
    end: 'Fine',
    ended: 'Condividi finita',
    endTitle: (name) => `La quota di fine ${name}?`,
    endText:
      'Non si applica più ai nuovi pagamenti. Ciò che è già stato condiviso soggiorni condivisi condivisi.',
    leaveTitle: (name) => `Abbandona la tua parte dal ${name}?`,
    leaveText: 'Non otterrai nulla dai nuovi pagamenti. Quello che hai già ricevuto rimane il tuo.',
    accept: 'Accettare',
    accepted: "Accettato. D'ora in poi si ottiene la vostra parte di ogni pagamento.",
    decline: 'Declinazione',
    declined: 'Declinato',
    needsPage: [
      'Hai bisogno di una pagina per accettare',
      "La tua parte arriva attraverso il tuo account di pagamento, che appartiene a una pagina creatore. E 'libero e non è necessario pubblicare nulla.",
    ],
    needsPageAction: 'Impostare la pagina',
    needsPayout: [
      'Impostare i pagamenti prima',
      'Hai bisogno di un conto di pagamento per la tua parte per raggiungerti.',
    ],
    needsPayoutAction: 'Impostare i pagamenti',

    title: 'Quote',
    empty: 'Nessuno ti ha ancora offerto una parte.',
    emptyText: (email) =>
      `Siete firmati nel ${email}. Se l'invito è andato a un indirizzo diverso, firma con quello.`,
  },
};

export const splitErrorsIt: typeof splitErrorsDe = {
  payout_required: 'Impostare i pagamenti prima, poi si può accettare.',
  creator_required: 'Hai bisogno di una tua pagina per questo.',
  offer_changed: "L'offerta è appena cambiata. Ricarica la pagina e guarda un altro aspetto.",
  too_many_partners: 'Questo è il numero massimo di partner per un pacchetto.',
  too_many_splits: 'Questo è il numero massimo di azioni. Fine uno prima.',
};
