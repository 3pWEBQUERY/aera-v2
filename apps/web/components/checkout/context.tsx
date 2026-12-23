'use client';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import type { CheckoutStatus, PublicPage } from '@/lib/types';
import { CheckoutDialog } from './dialog';

/** Was ein Knopf verkauft. Den Preis bestimmt die API, die Währung und bei Stufen der Preis sind nur der Startwert. */
export type BuyItem =
  | { kind: 'tier'; id: string; price_id: string; currency: string }
  | { kind: 'post' | 'product' | 'message_unlock'; id: string; currency: string }
  | { kind: 'tip'; currency: string }
  | { kind: 'paid_message'; message: string; days: number; currency: string; currencies: string[] };

const CheckoutContext = createContext<((item: BuyItem) => void) | null>(null);

/** Ohne Kasse, etwa in der Ansicht als Fan, ergibt sich null. */
export const useCheckout = () => useContext(CheckoutContext);

/** Kasse einer öffentlichen Seite. Sie liegt über der Seite, damit niemand den Beitrag dafür verlässt. */
export function CheckoutProvider({
  creator,
  stripeKey,
  origin,
  onBought,
  children,
}: {
  creator: Pick<PublicPage['creator'], 'id' | 'handle' | 'name'>;
  stripeKey: string | null;
  /** Hauptdomain, für Anmeldung und Nutzungsbedingungen. */
  origin: string;
  /** Der Kauf ist bestätigt und die Kasse wieder zu. */
  onBought?: (kind: CheckoutStatus['kind']) => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<{ item: BuyItem } | { returned: string } | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  // Zurück aus TWINT oder der Bank: Die Adresse nennt den Kauf.
  useEffect(() => {
    const url = new URL(location.href);
    const token = url.searchParams.get('kasse');
    if (!token) return;
    // Stripe hängt eigene Angaben an, die niemand teilen soll.
    history.replaceState(null, '', url.pathname);
    setOpen({ returned: token });
  }, []);

  if (!stripeKey) return children;
  return (
    <CheckoutContext value={(item) => setOpen({ item })}>
      <div className="shop" data-unlocked={unlocked || undefined}>
        {children}
      </div>
      {open && (
        <CheckoutDialog
          creator={creator}
          stripeKey={stripeKey}
          origin={origin}
          start={open}
          onClose={(bought) => {
            setOpen(null);
            if (!bought) return;
            // Die Seite holt sich den freigeschalteten Inhalt, ohne neu zu laden (M-10).
            setUnlocked(true);
            onBought?.(bought);
            router.refresh();
          }}
        />
      )}
    </CheckoutContext>
  );
}

/** Schaltfläche zum Kaufen. In der Ansicht als Fan bleibt sie ohne Wirkung, ohne Kasse fehlt sie. */
export function BuyButton({
  item,
  preview,
  label,
  className = 'bbtn',
  children,
}: {
  item: BuyItem;
  preview?: boolean;
  /** Voller Name für Screenreader, wenn mehrere gleiche Knöpfe auf der Seite stehen. */
  label?: string;
  /** Ausserhalb der Seite eines Creators fehlen ihre Farben. */
  className?: string;
  children: React.ReactNode;
}) {
  const buy = useCheckout();
  if (!preview && !buy) return null;
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      onClick={preview ? undefined : () => buy?.(item)}
    >
      {children}
    </button>
  );
}
