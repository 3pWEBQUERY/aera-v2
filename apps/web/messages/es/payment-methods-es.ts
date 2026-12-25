import type { paymentMethodsDe } from '../payment-methods-de';

/** Zahlungsarten im Konto. */
export const paymentMethodsEs: typeof paymentMethodsDe = {
  paymentMethods: {
    hint: 'Cuando cambia el valor predeterminado, se aplica a todas sus membresías en esa moneda. Introduzca los datos de tarjeta y cuenta directamente con Stripe.',
    empty: 'Aún no has guardado un método de pago. Esto sucede automáticamente con tu primera membresía.',
    unavailable: 'Los pagos todavía no están disponibles. Inténtelo de nuevo más tarde.',
    wallets: { apple_pay: 'Apple Pay', google_pay: 'Google Pay' },
    expires: (month, year) => `Gastos ${String(month).padStart(2, '0')}/${year}`,
    expired: 'Gastos',
    current: 'Predeterminado',
    use: 'Hacer predeterminado',
    useLabel: (name) => `Hacer ${name} el predeterminado`,
    used: (currency) => `Ahora utilizado para sus membresías en ${currency}.`,
    remove: 'Quitar',
    removeLabel: (name) => `Eliminar ${name}`,
    removeTitle: '¿Retirar el método de pago?',
    removeText: (name) => `Ya no podrás elegir ${name}.`,
    removed: 'Método de pago eliminado',
    add: 'Agregar método de pago',
    addText: (currency) =>
      `Se convierte en el predeterminado para todas sus membresías en ${currency}. Retrataremos los cargos abiertos de inmediato.`,
    currency: 'Moneda',
    type: 'Tipo',
    types: { card: 'Tarjeta, Apple Pay o Google Pay', twint: 'TWINT', sepa_debit: 'SEPA débito directo' },
    next: 'Continuar',
    save: 'Guardar',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    loading: 'Cargando...',
    added: 'Método de pago ahorrado',
    late: 'Esto está tomando más tiempo de lo habitual. Recargar la página en un minuto.',
    failed: 'Eso no funcionó. Pruebe de nuevo o elija otro método de pago.',
  },
};
