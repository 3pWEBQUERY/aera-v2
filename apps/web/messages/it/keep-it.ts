import type { keepDe } from '../keep-de';

export const keepIt: typeof keepDe = {
  keep: {
    welcome: {
      title: 'Benvenuto',
      text: 'I nuovi membri ottengono automaticamente questi messaggi da voi nella loro casella di posta.',
      on: 'Invia automaticamente',
      onText: "Riguarda tutti coloro che diventano membri d'ora in poi.",
      suggestion:
        'Ciao {name}, bello averti qui! Guardati intorno. Se hai una domanda, rispondi solo a questo messaggio.',
      when: (n: number) => `Quando inviare il messaggio ${n}`,
      delay: (hours: number) =>
        hours === 0
          ? "Subito dopo l'adesione"
          : hours % 24
            ? `Dopo ${hours} ore`
            : hours === 24
              ? 'Dopo un giorno'
              : `Dopo ${hours / 24} giorni`,
      message: (n: number) => `Messaggio ${n}`,
      remove: (n: number) => `Rimuovi il messaggio ${n}`,
      add: 'Aggiungi un messaggio',
      hint: '{name} viene sostituito con il nome del membro. I membri di ritorno non ottengono nuovamente questi messaggi.',
      missing: 'Scrivi prima almeno un messaggio.',
      empty: 'Un messaggio è ancora vuoto. Scrivere qualcosa o rimuoverlo.',
      save: 'Salva il benvenuto',
      saved: "I nuovi membri riceveranno questi messaggi d'ora in poi.",
      savedOff: "Salvata, niente viene mandato finche' non lo accenda.",
    },
    loyalty: {
      title: 'Fedeltà di ricompensa',
      text: 'Chiunque sia stato membro abbastanza a lungo automaticamente ottiene qualcosa da voi. Pauses non conta.',
      none: 'Non ci sono ancora premi.',
      add: 'Aggiungere la ricompensa',
      after: (n: number) => (n === 1 ? 'Dopo un mese' : `Dopo ${n} mesi`),
      change: (name: string) => `${name}: modifica la ricompensa`,
      remove: (name: string) => `${name}: ricompensa finale`,
      types: { badge: 'Badge', post: 'Post', product: 'Prodotto', discount: 'Sconto' },
      discount: (percent: number, months: number) =>
        months === 1 ? `${percent}% per un mese` : `${percent}% per ${months} mesi`,
      granted: (n: number) => `${n} dati`,
      months: 'Mesi come membro',
      monthsWrong: 'Inserisci un numero da 1 a 120.',
      reach: (n: number) =>
        n === 0
          ? "Nessuno e' ancora qui da tanto tempo."
          : n === 1
            ? 'Un membro è già stato qui così a lungo e sarà ricompensato anche.'
            : `${n} membri sono già stati qui a lungo e saranno ricompensati anche.`,
      reward: 'Premio',
      badge: 'Testo sul distintivo',
      badgeHint:
        'Per esempio “Qui per un anno”. Si mostra accanto al membro mentre l’appartenenza è in esecuzione.',
      badgeWrong: 'Date un messaggio al distintivo.',
      which: { post: 'Quale post?', product: 'Quale prodotto?' },
      whichHint: 'Rimane accessibile anche dopo una cancellazione.',
      fields: {
        percent: 'Sconto',
        months: 'Durata',
        month: (n: number) => (n === 1 ? 'Un mese' : `${n} mesi`),
      },
      discountHint:
        'Si applica al pagamento successivo e solo ai pagamenti mensili. Se uno sconto è già in esecuzione, questo segue.',
      message: 'Messaggio con esso, opzionale',
      messageHint: '{name} è sostituito dal nome del membro.',
      messageOff: 'I messaggi vengono inviati solo una volta che si accende la casella di posta.',
      suggestion: 'Grazie per la vostra lealtà, {name}!',
      save: 'Risparmiare la ricompensa',
      saved: 'Salvataggio. I premi vengono dati automaticamente.',
      end: 'Finire questa ricompensa?',
      endText: 'Ciò che è stato dato rimane, solo i distintivi spariscono.',
      endNow: 'Fine',
      ended: 'Ricompenso',
    },
    annual: {
      title: 'Offerta fatturazione annuale',
      text: 'Dopo due mesi pagati, i membri vedono quanto il prezzo annuale salva sulla loro pagina di adesione e ottenere una e-mail su di esso.',
      on: 'Offerta automaticamente',
      onText: 'Si applica ai livelli il cui prezzo annuale è inferiore a dodici prezzi mensili.',
      saved: 'La fatturazione annuale è offerta.',
      savedOff: 'La fatturazione annuale non è più disponibile.',
    },
    winBack: {
      title: 'Vinci gli ex membri',
      text: "Le persone che non sono più membri ricevono un'e-mail con uno sconto personale in questi tempi.",
      after: (days) => `${days} giorni dopo la fine`,
      fields: {
        percent: 'Sconto',
        none: 'Nessuna offerta',
        months: 'Durata',
        month: (n) => (n === 1 ? 'Un mese' : `${n} mesi`),
      },
      hint: "L'offerta è valida per 14 giorni e si applica ai prezzi mensili; si tratta solo di persone che raggiungono quel periodo d'ora in poi o lo hanno fatto negli ultimi giorni, e può essere utilizzata al massimo una volta in dodici mesi.",
      save: 'Risparmiare offerte',
      saved: 'Le offerte escono automaticamente.',
      savedOff: 'Non ci sono offerte fuori.',
    },
  },
};
