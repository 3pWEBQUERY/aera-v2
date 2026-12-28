'use client';
import { isDemoCreator } from '@aera/core/demo';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import { BUY_PARAM, readItem, writeItem, type BuyItem } from '@/lib/buy-link';
import type { CheckoutStatus, PublicPage } from '@/lib/types';
import { BasketProvider } from '../shop/cart';
import { CheckoutDialog } from './dialog';

export type { BuyItem };

const CheckoutContext = createContext<((item: BuyItem) => void) | null>(null);

/** Ohne Kasse, etwa in der Ansicht als Fan, ergibt sich null. */
export const useCheckout = () => useContext(CheckoutContext);

/** Kasse einer öffentlichen Seite. Sie liegt über der Seite, damit niemand den Beitrag dafür verlässt. */
export function CheckoutProvider({
  creator,
  stripeKey,
  origin,
  color,
  elsewhere,
  elsewherePath,
  onBought,
  children,
}: {
  creator: Pick<PublicPage['creator'], 'id' | 'handle' | 'name'>;
  stripeKey: string | null;
  /** Hauptdomain, für Anmeldung und Nutzungsbedingungen. */
  origin: string;
  /** Farbe der Seite, auf der die Kasse liegt. */
  color?: string;
  /** Seite des Creators unter name.<Domain>, wenn gerade eine eigene Domain offen ist. */
  elsewhere?: string;
  /** Auf der kurzen Domain entspricht /name/seite dem Pfad /links/seite beim Creator. */
  elsewherePath?: string;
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
    if (
      url.pathname.includes('/vereinsheft/') ||
      (url.pathname.split('/').length === 3 && url.hostname.startsWith('fm.'))
    ) {
      for (const key of Array.from(url.searchParams.keys()))
        if (!['episode', 'stand', 'section', 'detail'].includes(key)) url.searchParams.delete(key);
      history.replaceState(null, '', url);
    } else history.replaceState(null, '', url.pathname);
    setOpen({ returned: token });
  }, []);

  const buy = (item: BuyItem) => {
    if (!elsewhere) return setOpen({ item });
    if (item.kind === 'cart') return;
    const target = new URL((elsewherePath ?? location.pathname) + location.search, elsewhere);
    target.searchParams.set(BUY_PARAM, writeItem(item));
    location.assign(target);
  };

  if (!stripeKey || isDemoCreator(creator.id)) return children;
  return (
    <CheckoutContext value={buy}>
      <BasketProvider creator={creator} elsewhere={elsewhere} buy={buy}>
        <div className="checkout-shell" data-unlocked={unlocked || undefined}>
          {children}
        </div>
      </BasketProvider>
      {open && (
        <CheckoutDialog
          creator={creator}
          stripeKey={stripeKey}
          origin={origin}
          color={color}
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
