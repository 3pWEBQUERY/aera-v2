import type { paymentMethodsDe } from '../payment-methods-de';

/** Zahlungsarten im Konto. */
export const paymentMethodsIt: typeof paymentMethodsDe = {
  paymentMethods: {
    hint: "Quando si cambia il default, si applica a tutti i membri in quella valuta. Inserisci i dati della carta e dell'account direttamente con Stripe.",
    empty:
      'Non hai ancora salvato un metodo di pagamento. Questo accade automaticamente con il tuo primo abbonamento.',
    unavailable: 'I pagamenti non sono ancora disponibili. Riprova più tardi.',
    wallets: { apple_pay: 'Apple Pay', google_pay: 'Google Pay' },
    expires: (month, year) => `Scadenze ${String(month).padStart(2, '0')}/${year}`,
    expired: 'Scadenza',
    current: 'Predefinito',
    use: 'Fare il default',
    useLabel: (name) => `Rendere ${name} il default`,
    used: (currency) => `Ora usato per i vostri membri nel ${currency}.`,
    remove: 'Rimuovi',
    removeLabel: (name) => `Rimuovi ${name}`,
    removeTitle: 'Rimuovere il metodo di pagamento?',
    removeText: (name) => `Non sarai più in grado di scegliere ${name}.`,
    removed: 'Metodo di pagamento rimosso',
    add: 'Aggiungere il metodo di pagamento',
    addText: (currency) =>
      `Diventa il default per tutti i tuoi membri nel ${currency}. Provvederemo subito a tutte le spese aperte.`,
    currency: 'Valuta',
    type: 'Tipologia',
    types: { card: 'Carta, Apple Pay o Google Pay', twint: 'TWINT', sepa_debit: 'SEPA addebito diretto' },
    next: 'Continua',
    save: 'Salva',
    saving: 'Salvataggio…',
    cancel: 'Annulla',
    loading: 'Caricamento...',
    added: 'Metodo di pagamento salvato',
    late: 'Questo richiede più tempo del solito. Ricarica la pagina in un minuto.',
    failed: 'Questo non ha funzionato. Prova di nuovo o scegli un altro metodo di pagamento.',
  },
};
