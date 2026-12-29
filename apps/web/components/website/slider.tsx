'use client';

import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { Block } from '@aera/core/website';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useReducedMotion } from '../home/motion';
import styles from './slider.module.css';

export const defaultSliderSize = 34;
type Navigation = Block['sliderNav'];
const HeadingSlot = createContext<{
  host: HTMLDivElement | null;
  mount: (element: HTMLDivElement | null) => void;
} | null>(null);

/** Ein eigener Platz je Abschnitt, auch wenn Titel und Karten getrennte Eltern haben. */
export function SliderSection({
  children,
  heading,
  enabled = true,
}: {
  children: ReactNode;
  heading?: ReactNode;
  enabled?: boolean;
}) {
  const [host, mount] = useState<HTMLDivElement | null>(null);
  if (!enabled)
    return (
      <>
        {heading}
        {children}
      </>
    );
  return (
    <HeadingSlot.Provider value={{ host, mount }}>
      {heading && <SliderHeading>{heading}</SliderHeading>}
      {children}
    </HeadingSlot.Provider>
  );
}

export function SliderHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const slot = useContext(HeadingSlot);
  if (!slot && !action) return children;
  return (
    <div className={styles.heading}>
      {children}
      <div className={styles.tools}>
        {action}
        {slot && <div className={styles.slot} ref={slot.mount} />}
      </div>
    </div>
  );
}

// Die Spur muss schon beim ersten Rendern eine einzige Zeile bilden, unabhängig von
// den Rasterregeln der Vorlage. Nur schmale Container reduzieren die sichtbare Anzahl.
const trackStyle = {
  display: 'grid',
  gridTemplateColumns: 'none',
  gridAutoFlow: 'column',
  alignItems: 'stretch',
  gridAutoColumns: 'calc((100% + var(--ow-gap)) / var(--ow-visible, var(--slides)) - var(--ow-gap))',
  '--ow-gap': 'clamp(10px, 1.75cqi, 28px)',
  gap: 'var(--ow-gap)',
  minWidth: 0,
  overflowX: 'auto',
} as CSSProperties;

/** Finger und Trackpad scrollen nativ. Mit Maus oder Stift lässt sich die Reihe direkt ziehen. */
function useDrag(last: number, move: (index: number) => void): HTMLAttributes<HTMLElement> {
  const start = useRef<{ id: number; x: number; y: number; left: number } | null>(null);
  const dragged = useRef(false);

  function finish(e: PointerEvent<HTMLElement>) {
    const from = start.current;
    if (from?.id !== e.pointerId) return;
    start.current = null;
    if (!dragged.current) return;
    const track = e.currentTarget;
    const distance = track.scrollLeft - from.left;
    const step = last && (track.scrollWidth - track.clientWidth) / last;
    const nearest = firstVisible(track, last);
    delete track.dataset.dragging;
    if (!step) return;
    // Auch ein kurzer, deutlicher Zug bewegt eine breite Karte um einen ganzen Platz.
    const initial = Math.round(from.left / step);
    const advance =
      e.type === 'pointerup' && initial === nearest && Math.abs(distance) >= Math.min(40, step / 5);
    move(advance ? initial + Math.sign(distance) : nearest);
  }

  return {
    onPointerDown(e) {
      if (start.current && e.pointerId !== start.current.id) return;
      dragged.current = false;
      const target = e.target as Element;
      if (
        !last ||
        e.pointerType === 'touch' ||
        !e.isPrimary ||
        e.button !== 0 ||
        e.defaultPrevented ||
        target.closest('.ow-grid.slider') !== e.currentTarget ||
        target.closest(
          'input, textarea, select, label, button, audio, video, [contenteditable], [role="slider"]',
        )
      )
        return;
      // Ein einfacher Klick muss weiterhin den Link oder das Bild unter dem Zeiger treffen.
      target.setPointerCapture(e.pointerId);
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft };
    },
    onDragStart(e) {
      if (start.current) e.preventDefault();
    },
    onPointerMove(e) {
      const from = start.current;
      if (from?.id !== e.pointerId) return;
      const distance = from.x - e.clientX;
      if (!dragged.current) {
        if (Math.abs(distance) < Math.max(6, Math.abs(from.y - e.clientY))) return;
        dragged.current = true;
        e.currentTarget.dataset.dragging = '';
      }
      e.currentTarget.scrollLeft = from.left + distance;
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
    onClickCapture(e) {
      // Den nach dem Ziehen erzeugten Klick vor Links und Abschnittsbearbeitung abfangen.
      if (!dragged.current || e.detail === 0) return;
      dragged.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

export function Slider({
  children,
  label,
  as: Track = 'div',
  cols = 1,
  autoplaySeconds,
  sliderNav = 'center',
  sliderRadius,
  sliderSize = defaultSliderSize,
  ratio = 'wideimg',
  className = '',
}: {
  children: ReactNode;
  label: string;
  as?: 'div' | 'ul';
  cols?: number;
  autoplaySeconds?: number;
  sliderNav?: Navigation;
  sliderRadius?: number;
  sliderSize?: number;
  ratio?: Block['ratio'];
  className?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLElement>(null);
  const attach = useCallback((node: HTMLElement | null) => {
    ref.current = node;
  }, []);
  const count = Children.toArray(children).length;
  const [first, setFirst] = useState(0);
  const [last, setLast] = useState(0);
  useEffect(() => {
    const track = ref.current;
    if (!track) return;
    const [one, two] = track.children;
    const measure = () => {
      // Entscheidend ist die tatsächliche Kartenbreite, auch beim Wechsel zur Handyvorschau.
      const width = one && two ? two.getBoundingClientRect().left - one.getBoundingClientRect().left : 0;
      const max = track.scrollWidth - track.clientWidth;
      const end = width > 0 ? Math.round(max / width) : 0;
      setLast(end);
      setFirst(firstVisible(track, end));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    if (one) observer.observe(one);
    measure();
    return () => observer.disconnect();
  }, [children, cols, Track]);

  const move = useCallback(
    (index: number) => {
      const track = ref.current;
      if (!track || last < 1 || index < 0 || index > last) return;
      track.scrollTo({ left: ((track.scrollWidth - track.clientWidth) * index) / last });
    },
    [last],
  );

  const drag = useDrag(last, move);
  if (!count) return null;
  const controls = last > 0 && (
    <Controls
      id={id}
      track={ref}
      first={first}
      last={last}
      count={count}
      move={move}
      seconds={autoplaySeconds}
      position={sliderNav}
      radius={sliderRadius}
      size={sliderSize}
    />
  );
  return (
    <div
      className={`ow-slider ${styles.root}`}
      style={{ '--slides': Math.min(cols, count) } as CSSProperties}
    >
      {sliderNav === 'title' && controls}
      <Track
        {...drag}
        style={trackStyle}
        className={`ow-grid slider ${styles.track} ${ratio} ${className}`}
        ref={attach}
        id={id}
        role={Track === 'ul' ? undefined : 'group'}
        aria-label={label || 'Slider'}
        tabIndex={last > 0 ? 0 : undefined}
        onScroll={(e) => setFirst(firstVisible(e.currentTarget, last))}
        onKeyDown={(e) => {
          if (!last || e.target !== e.currentTarget) return;
          const keys: Record<string, number> = {
            ArrowLeft: first - 1,
            ArrowRight: first + 1,
            Home: 0,
            End: last,
          };
          const target = keys[e.key];
          if (target === undefined) return;
          e.preventDefault();
          move(target);
        }}
      >
        {children}
      </Track>
      {sliderNav !== 'title' && controls}
    </div>
  );
}

function firstVisible(track: HTMLElement, last: number) {
  const max = track.scrollWidth - track.clientWidth;
  if (max <= 0) return 0;
  return Math.max(0, Math.min(last, Math.round((track.scrollLeft * last) / max)));
}

function Controls({
  id,
  track,
  first,
  last,
  count,
  move,
  seconds,
  position,
  radius,
  size,
}: {
  id: string;
  track: RefObject<HTMLElement | null>;
  first: number;
  last: number;
  count: number;
  move: (index: number) => void;
  seconds?: number;
  position: Navigation;
  radius?: number;
  size: number;
}) {
  const { onboarding, page, site } = useMessages();
  const slot = useContext(HeadingSlot);
  const reduce = useReducedMotion();
  const [manual, setManual] = useState<boolean>();
  const playing = !!seconds && (manual ?? !reduce);

  useEffect(() => {
    const el = track.current;
    if (!el || !playing || !seconds) return;
    let visible = false;
    let timer: number | undefined;
    // Beim Blättern beginnt die Wartezeit neu. Ausserhalb des sichtbaren Bereichs
    // oder beim Lesen mit der Tastatur bleibt die aktuelle Karte stehen.
    const schedule = () => {
      window.clearInterval(timer);
      if (!visible || document.hidden) return;
      timer = window.setInterval(() => {
        if (el.matches(':focus-visible, :active, [data-dragging]') || el.querySelector(':focus')) return;
        if (first === last) el.scrollTo({ left: 0, behavior: 'instant' });
        else move(first + 1);
      }, seconds * 1000);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      schedule();
    });
    observer.observe(el);
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearInterval(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [playing, seconds, track, first, last, move]);

  const iconSize = Math.max(14, Math.round(size * 0.45));
  const controls = (
    <div
      className={`ow-slider-controls ${styles.controls}`}
      data-position={position}
      style={
        {
          '--ow-slider-size': size + 'px',
          '--ow-slider-radius': radius === undefined ? undefined : radius + 'px',
        } as CSSProperties
      }
    >
      {seconds && (
        <button
          type="button"
          aria-controls={id}
          aria-label={playing ? site.player.pause : site.play}
          onClick={() => setManual(!playing)}
        >
          <Icon name={playing ? 'pause' : 'play'} size={iconSize} />
        </button>
      )}
      <button
        type="button"
        aria-controls={id}
        aria-label={onboarding.back}
        aria-disabled={first === 0}
        onClick={() => move(first - 1)}
      >
        <Icon name="left" size={iconSize} />
      </button>
      <span aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
        {page.tierRange(first + 1, first + count - last, count)}
      </span>
      <button
        type="button"
        aria-controls={id}
        aria-label={onboarding.next}
        aria-disabled={first === last}
        onClick={() => move(first + 1)}
      >
        <Icon name="right" size={iconSize} />
      </button>
    </div>
  );
  return position === 'title' && slot?.host ? createPortal(controls, slot.host) : controls;
}
