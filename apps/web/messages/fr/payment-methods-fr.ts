import type { paymentMethodsDe } from '../payment-methods-de';

/** Zahlungsarten im Konto. */
export const paymentMethodsFr: typeof paymentMethodsDe = {
  paymentMethods: {
    hint: "Lorsque vous changez la valeur par défaut, elle s'applique à tous vos abonnements dans cette devise. Vous entrez les détails de la carte et du compte directement avec Stripe.",
    empty:
      "Vous n'avez pas encore enregistré de mode de paiement. Cela se produit automatiquement avec votre premier abonnement.",
    unavailable: 'Les paiements ne sont pas encore disponibles. Essayez encore plus tard.',
    wallets: { apple_pay: 'Apple Pay', google_pay: 'Google Pay' },
    expires: (month, year) => `Expiration ${String(month).padStart(2, '0')}/${year}`,
    expired: 'Expiré',
    current: 'Par défaut',
    use: 'Marque par défaut',
    useLabel: (name) => `Faire ${name} par défaut`,
    used: (currency) => `Maintenant utilisé pour vos abonnements en ${currency}.`,
    remove: 'Retirer',
    removeLabel: (name) => `Supprimer ${name}`,
    removeTitle: 'Supprimer le mode de paiement?',
    removeText: (name) => `Vous n'avez plus le droit de choisir ${name}.`,
    removed: 'Mode de paiement supprimé',
    add: 'Ajouter le mode de paiement',
    addText: (currency) =>
      `Ce mode de paiement sera utilisé par défaut pour vos abonnements en ${currency}. Nous réessaierons immédiatement les paiements en attente.`,
    currency: 'Monnaie',
    type: 'Type',
    types: { card: 'Carte, Apple Pay ou Google Pay', twint: 'TWINT', sepa_debit: 'SEPA débit direct' },
    next: 'Continuer',
    save: 'Enregistrer',
    saving: 'Enregistrement…',
    cancel: 'Annuler',
    loading: 'Chargement ...',
    added: 'Mode de paiement enregistré',
    late: "Cela prend plus de temps que d'habitude. Rechargez la page dans une minute.",
    failed: "Cela n'a pas fonctionné. Essayez encore ou choisissez une autre méthode de paiement.",
  },
};
