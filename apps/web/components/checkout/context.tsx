'use client';
import { isDemoCreator } from '@aera/core/demo';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import { BUY_PARAM, readItem, writeItem, type BuyItem } from '@/lib/buy-link';
import type { CheckoutStatus, PublicPage } from '@/lib/types';
import { BasketProvider } from '../shop/cart';
import { CheckoutDialog } from './dialog';
import { afterBank } from './return';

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
    // Auch den Router auf die bereinigte Adresse setzen. Sonst stellt ein späteres
    // refresh() nach der Freischaltung die ursprünglichen Bankparameter wieder her.
    const clean = afterBank(creator.handle, url);
    history.replaceState(null, '', clean);
    router.replace(clean.pathname + clean.search + clean.hash, { scroll: false });
    setOpen({ returned: token });
  }, [creator.handle, router]);

  // Bei einer gerade bestätigten Freischaltung entsteht die Kommentarüberschrift erst nach router.refresh().
  useEffect(() => {
    if (!unlocked || !location.hash) return;
    const target = afterBank(creator.handle, new URL(location.href)).hash.slice(1);
    if (!target) return;
    const focus = () => {
      const heading = document.getElementById(target);
      if (!heading || location.hash !== '#' + target) return false;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'center' });
      return true;
    };
    if (focus()) return;
    const observer = new MutationObserver(() => {
      if (focus()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(() => observer.disconnect(), 8000);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [unlocked, creator.handle]);

  const buy = (item: BuyItem) => {
    if (!elsewhere) return setOpen({ item });
    if (item.kind === 'cart') return;
    const target = new URL(elsewhere);
    target.pathname = target.pathname.replace(/\/$/, '') + (elsewherePath ?? location.pathname);
    target.search = location.search;
    target.hash = afterBank(creator.handle, new URL(location.href)).hash;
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
