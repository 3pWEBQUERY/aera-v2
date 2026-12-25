import type { paymentMethodsDe } from '../payment-methods-de';

/** Zahlungsarten im Konto. */
export const paymentMethodsPt: typeof paymentMethodsDe = {
  paymentMethods: {
    hint: 'Quando você altera o padrão, ele se aplica a todos os seus membros nessa moeda. Você digita cartões e detalhes da conta diretamente com Stripe.',
    empty:
      'Você ainda não salvou um método de pagamento. Isso acontece automaticamente com sua primeira assinatura.',
    unavailable: 'Os pagamentos ainda não estão disponíveis. Tente novamente mais tarde.',
    wallets: { apple_pay: 'Apple Pay', google_pay: 'Google Pay' },
    expires: (month, year) => `Caduca ${String(month).padStart(2, '0')}/${year}`,
    expired: 'Expirado',
    current: 'Predefinição',
    use: 'Tornar por omissão',
    useLabel: (name) => `Fazer ${name} o padrão`,
    used: (currency) => `Agora usado para os seus membros em ${currency}.`,
    remove: 'Remover',
    removeLabel: (name) => `Remover ${name}`,
    removeTitle: 'Remover o método de pagamento?',
    removeText: (name) => `Você não será mais capaz de escolher ${name}.`,
    removed: 'Método de pagamento removido',
    add: 'Adicionar método de pagamento',
    addText: (currency) =>
      `Torna-se o padrão para todos os seus membros em ${currency}. Vamos tentar novamente quaisquer acusações abertas imediatamente.`,
    currency: 'Moeda',
    type: 'Tipo',
    types: {
      card: 'Cartão, Apple Pay ou Google Pay',
      twint: 'TWINT',
      sepa_debit: 'SEPA débito directo',
    },
    next: 'Continuar',
    save: 'Guardar',
    saving: 'A guardar…',
    cancel: 'Cancelar',
    loading: 'A carregar...',
    added: 'Método de pagamento salvo',
    late: 'Isto está a demorar mais do que o habitual.',
    failed: 'Isso não funcionou. Tente novamente ou escolha outro método de pagamento.',
  },
};
