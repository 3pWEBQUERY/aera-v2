'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useMessages } from './i18n';
import { Icon } from './icons';

/** Kleine Gruppen teilen sich das bisherige Raster mit den übrigen Angeboten. */
export function MembershipTiers({ children }: { children: ReactNode[] }) {
  if (children.length < 3) return children;
  return (
    <div className="membership-tiers">
      {children.length === 3 ? (
        <div className="tier-track">{children}</div>
      ) : (
        <TierSlider>{children}</TierSlider>
      )}
    </div>
  );
}

// Das Scrollen kann an den Rändern kurz über das Ziel hinausschiessen (Safari).
function startIndex(list: HTMLElement, last: number) {
  const max = list.scrollWidth - list.clientWidth;
  const fraction = max > 0 ? list.scrollLeft / max : 0;
  return Math.max(0, Math.min(last, Math.round(fraction * last)));
}

export function TierSlider({ children, label }: { children: ReactNode[]; label?: string }) {
  const {
    page: t,
    linkStudio: { hub },
  } = useMessages();
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const count = children.length;
  const [visible, setVisible] = useState(label ? 2 : 3);
  const [first, setFirst] = useState(0);
  const last = count - visible;

  // Die Breite des Abschnitts entscheidet, auch in der Vorschau und beim Wechsel des Layouts.
  useEffect(() => {
    const list = track.current!;
    function measure() {
      const slots = Number(getComputedStyle(list).getPropertyValue('--visible'));
      setVisible(slots);
      setFirst(startIndex(list, count - slots));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    measure();
    return () => observer.disconnect();
  }, [count]);

  function move(index: number) {
    const list = track.current!;
    const target = Math.max(0, Math.min(last, index));
    list.scrollTo({ left: ((list.scrollWidth - list.clientWidth) * target) / last });
  }

  return (
    <>
      <div
        id={id}
        ref={track}
        className="tier-track sliding"
        role="group"
        aria-label={label ?? t.memberships}
        tabIndex={0}
        onScroll={(event) => setFirst(startIndex(event.currentTarget, last))}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const targets: Record<string, number> = {
            ArrowLeft: first - 1,
            ArrowRight: first + 1,
            Home: 0,
            End: last,
          };
          const target = targets[event.key];
          if (target === undefined) return;
          event.preventDefault();
          move(target);
        }}
      >
        {children}
      </div>
      <div className="tier-controls">
        <button
          type="button"
          className="icon-btn"
          aria-controls={id}
          aria-label={label ? hub.previousOffer : t.previousTier}
          aria-disabled={first === 0}
          onClick={() => move(first - 1)}
        >
          <Icon name="left" size={18} />
        </button>
        <span aria-live="polite" aria-atomic="true">
          {t.tierRange(first + 1, first + visible, count)}
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-controls={id}
          aria-label={label ? hub.nextOffer : t.nextTier}
          aria-disabled={first === last}
          onClick={() => move(first + 1)}
        >
          <Icon name="right" size={18} />
        </button>
      </div>
    </>
  );
}
