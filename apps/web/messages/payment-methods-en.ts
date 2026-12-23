import type { paymentMethodsDe } from './payment-methods-de';

/** Zahlungsarten im Konto. */
export const paymentMethodsEn: typeof paymentMethodsDe = {
  paymentMethods: {
    hint: 'When you change the default, it applies to all your memberships in that currency. You enter card and account details directly with Stripe.',
    empty: 'You haven’t saved a payment method yet. This happens automatically with your first membership.',
    unavailable: 'Payments aren’t available yet. Try again later.',
    wallets: { apple_pay: 'Apple Pay', google_pay: 'Google Pay' },
    expires: (month, year) => `Expires ${String(month).padStart(2, '0')}/${year}`,
    expired: 'Expired',
    current: 'Default',
    use: 'Make default',
    useLabel: (name) => `Make ${name} the default`,
    used: (currency) => `Now used for your memberships in ${currency}.`,
    remove: 'Remove',
    removeLabel: (name) => `Remove ${name}`,
    removeTitle: 'Remove payment method?',
    removeText: (name) => `You won’t be able to choose ${name} anymore.`,
    removed: 'Payment method removed',
    add: 'Add payment method',
    addText: (currency) =>
      `It becomes the default for all your memberships in ${currency}. We’ll retry any open charges right away.`,
    currency: 'Currency',
    type: 'Type',
    types: { card: 'Card, Apple Pay or Google Pay', twint: 'TWINT', sepa_debit: 'SEPA direct debit' },
    next: 'Continue',
    save: 'Save',
    saving: 'Saving …',
    cancel: 'Cancel',
    loading: 'Loading …',
    added: 'Payment method saved',
    late: 'This is taking longer than usual. Reload the page in a minute.',
    failed: 'That didn’t work. Try again or choose another payment method.',
  },
};
