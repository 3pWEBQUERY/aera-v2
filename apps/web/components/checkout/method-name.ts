import type { SavedMethod } from '@/lib/types';
import { useMessages } from '../i18n';

/** Name einer gespeicherten Zahlungsart, zum Beispiel «Visa •••• 4242». */
export function useMethodName() {
  const { saved } = useMessages().checkout;
  return ({ type, brand, last4 }: SavedMethod) => {
    if (type === 'twint') return saved.twint;
    if (type === 'sepa_debit') return saved.sepa_debit(last4 ?? '');
    return saved.card(
      (brand ?? '').replace(/^./, (c) => c.toUpperCase()),
      last4 ?? '',
    );
  };
}
