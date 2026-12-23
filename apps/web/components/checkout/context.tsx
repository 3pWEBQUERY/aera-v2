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

/** Ein Kauf als Teil der Adresse, damit er den Wechsel von der eigenen Domain hierher übersteht (S-2). */
const BUY_PARAM = 'kaufen';
const ID = '[0-9a-f-]{36}';
const BUY = new RegExp(`^(?:(tip)|(tier)[.](${ID})[.](${ID})|(post|product)[.](${ID}))[.](CHF|EUR|USD)$`);
const writeItem = (item: BuyItem) =>
  [item.kind, 'id' in item && item.id, 'price_id' in item && item.price_id, item.currency]
    .filter(Boolean)
    .join('.');
function readItem(text: string): BuyItem | null {
  const [, tip, tier, tierId, price_id, kind, id, currency = ''] = BUY.exec(text) ?? [];
  if (tip) return { kind: 'tip', currency };
  if (tier) return { kind: 'tier', id: tierId!, price_id: price_id!, currency };
  return kind ? { kind: kind as 'post' | 'product', id: id!, currency } : null;
}

const CheckoutContext = createContext<((item: BuyItem) => void) | null>(null);

/** Ohne Kasse, etwa in der Ansicht als Fan, ergibt sich null. */
export const useCheckout = () => useContext(CheckoutContext);

/** Kasse einer öffentlichen Seite. Sie liegt über der Seite, damit niemand den Beitrag dafür verlässt. */
export function CheckoutProvider({
  creator,
  stripeKey,
  origin,
  elsewhere,
  onBought,
  children,
}: {
  creator: Pick<PublicPage['creator'], 'id' | 'handle' | 'name'>;
  stripeKey: string | null;
  /** Hauptdomain, für Anmeldung und Nutzungsbedingungen. */
  origin: string;
  /** Seite des Creators unter name.<Domain>, wenn gerade eine eigene Domain offen ist. */
  elsewhere?: string;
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
    const wanted = url.searchParams.get(BUY_PARAM);
    if (wanted && !elsewhere) {
      url.searchParams.delete(BUY_PARAM);
      history.replaceState(null, '', url);
      const item = readItem(wanted);
      if (item) setOpen({ item });
      return;
    }
    const token = url.searchParams.get('kasse');
    if (!token) return;
    // Stripe hängt eigene Angaben an, die niemand teilen soll.
    history.replaceState(null, '', url.pathname);
    setOpen({ returned: token });
  }, []);

  const buy = (item: BuyItem) => {
    if (!elsewhere) return setOpen({ item });
    const target = new URL(location.pathname + location.search, elsewhere);
    target.searchParams.set(BUY_PARAM, writeItem(item));
    location.assign(target);
  };

  if (!stripeKey) return children;
  return (
    <CheckoutContext value={buy}>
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
