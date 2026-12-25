import type { paymentMethodsDe } from '../payment-methods-de';

/** Zahlungsarten im Konto. */
export const paymentMethodsNl: typeof paymentMethodsDe = {
  paymentMethods: {
    hint: 'Wanneer u de standaard wijzigt, is het van toepassing op al uw lidmaatschappen in die valuta. U voert kaart en accountgegevens direct in met Stripe.',
    empty: 'U hebt nog geen betaalmethode opgeslagen. Dit gebeurt automatisch met uw eerste lidmaatschap.',
    unavailable: 'Betalingen zijn nog niet beschikbaar. Probeer het later nog eens.',
    wallets: { apple_pay: 'Apple Pay', google_pay: 'Google Pay' },
    expires: (month, year) => `Vervalt ${String(month).padStart(2, '0')}/${year}`,
    expired: 'Verlopen',
    current: 'Standaard',
    use: 'Standaard maken',
    useLabel: (name) => `Maak ${name} de standaard`,
    used: (currency) => `Nu gebruikt voor uw lidmaatschap in ${currency}.`,
    remove: 'Verwijderen',
    removeLabel: (name) => `Verwijderen ${name}`,
    removeTitle: 'Betaalmethode verwijderen?',
    removeText: (name) => `U zult niet in staat zijn om te kiezen ${name} meer.`,
    removed: 'Betaalmethode verwijderd',
    add: 'Wijze van betaling toevoegen',
    addText: (currency) =>
      `Het wordt de standaard voor al uw lidmaatschappen in ${currency}. We zullen opnieuw proberen eventuele open kosten meteen.`,
    currency: 'Valuta',
    type: 'Type',
    types: {
      card: 'Kaart, Apple Pay of Google Pay',
      twint: 'TWINT',
      sepa_debit: 'SEPA automatische incasso',
    },
    next: 'Doorgaan',
    save: 'Opslaan',
    saving: 'Opslaan…',
    cancel: 'Annuleren',
    loading: 'Laden ...',
    added: 'Betaalmethode opgeslagen',
    late: 'Dit duurt langer dan normaal. Herlaad de pagina in een minuut.',
    failed: 'Dat werkte niet. Probeer opnieuw of kies een andere betaalmethode.',
  },
};
