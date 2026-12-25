import type { discordDe } from '../discord-de';

export const discordIt: typeof discordDe = {
  discord: {
    title: 'Discord',
    connect: 'Collegare il server',
    intro:
      'Collega il tuo server Discord. I nuovi membri ottengono automaticamente il ruolo del loro livello e lo perdono quando la loro appartenenza termina.',
    permissions:
      'Discord vi chiederà due autorizzazioni per il nostro bot: gestire i ruoli e creare gli inviti. Non legge i messaggi. Discord ci mostra anche il vostro nome utente, che non memorizza.',
    notReady: 'Discord non può essere collegato qui in questo momento.',
    connected: 'Ora scegli un ruolo per ogni livello.',
    failed: {
      abgelaufen: "Ci e' voluto troppo tempo, riprova.",
      abgebrochen: 'Hai annullato la connessione.',
      anbieter: 'Discord non ha risposto correttamente. Riprova in pochi minuti.',
      vergeben: "Questo server è già collegato a un'altra pagina. Scollegare lì prima.",
    },
    active: 'Collegato',
    disconnected: 'Scollegato',
    disconnectedText:
      'Il nostro bot non è più sul tuo server. Ricollegalo, i tuoi ruoli per tier sono tenuti.',
    reconnect: 'Ricollegamento',
    members: (count: number) =>
      count === 0
        ? 'Nessun membro si è ancora unito'
        : count === 1
          ? 'Un membro si è unito'
          : `${count} membri hanno aderito`,
    options: (name: string) => `Opzioni per ${name}`,
    remove: 'Scollegamento',
    removeTitle: (name: string) => `Scollegare “${name}”?`,
    removeText:
      'Il bot lascia il tuo server. Roles già dato rimanere lì fino a quando non li rimuovi da solo.',
    removed: 'Server disconnesso',
    roles: 'Ruolo per tier',
    rolesText:
      'I vostri membri si uniscono a “Memberships” nel loro conto. In pochi minuti, i cambiamenti qui si applicano anche a tutti coloro che hanno già aderito.',
    noTiers: 'Non hai ancora un livello.',
    toOffers: 'Creare un livello',
    noRole: 'Nessun ruolo',
    tooHigh: (role: string) => `${role} (sopra il nostro bot)`,
    order:
      'Nel Discord, aprire “Impostazioni di livello”, “Roles”, trascinare il ruolo del nostro bot sopra di esso e ricaricare questa pagina.',
    gone: (role: string) => `Il ruolo “${role}” non esiste più su Discord. Scegliere un altro.`,
    refused: (role: string) =>
      `Discord non ci permette di dare il ruolo “${role}”. Trascinare il ruolo del nostro bot sopra di esso e salvare di nuovo.`,
    noAnswer:
      'Discord non risponde in questo momento. Ricaricare la pagina in pochi minuti per cambiare i ruoli.',
  },
  myDiscord: {
    title: 'Discord',
    text: 'Il tuo abbonamento include un post su questi server. Per iscriverti, accedi al Discord.',
    join: 'Iscriviti',
    joinOf: (server: string) => `Iscriviti ${server}`,
    joined: 'Adeguato',
    account: (name: string) => `Il tuo account Discord: ${name}`,
    unlink: 'Scollegamento',
    unlinkOf: 'Discollegare Discord',
    unlinkTitle: 'Disconnettere Discord?',
    unlinkText: 'Su tutti i server, si perde i ruoli ricevuti attraverso i membri.',
    unlinked: 'Discord scollegato',
    welcome: 'Sei sul server. Puoi vedere il tuo ruolo nel Discord.',
    failed: {
      abgelaufen: "Ci e' voluto troppo tempo, riprova.",
      abgebrochen: "Hai annullato l'adesione.",
      anbieter: 'Discord non ha risposto correttamente. Riprova in pochi minuti.',
      kein_zugang: "Hai bisogno di un'iscrizione attiva con il livello giusto per questo server.",
      konto_vergeben: 'Questo account Discord è già collegato a un altro account qui. Scollegare lì prima.',
      gesperrt: 'Sei vietato da questo server. Contatta il creatore.',
      zu_viele: 'Hai raggiunto il numero di server Discord permette. Lasciare uno prima.',
      beitritt: "L'unione non ha funzionato. Prova di nuovo in pochi minuti.",
    },
  },
};
