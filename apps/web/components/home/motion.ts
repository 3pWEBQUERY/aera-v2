'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const REDUCE = '(prefers-reduced-motion: reduce)';
const watchReduce = (change: () => void) => {
  const list = window.matchMedia(REDUCE);
  list.addEventListener('change', change);
  return () => list.removeEventListener('change', change);
};
const never = () => () => {};

/** Der Mensch wünscht weniger Bewegung; auf dem Server gilt das als Annahme. */
export const useReducedMotion = () =>
  useSyncExternalStore(
    watchReduce,
    () => window.matchMedia(REDUCE).matches,
    () => true,
  );

/** Auf dem Server und beim ersten Zeichnen falsch, danach wahr. */
export const useHydrated = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

const COUNT_MS = 280;

/** Zahl, die in 280 ms zum neuen Wert zählt. */
export function useCountUp(value: number) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const began = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = reduced ? 1 : Math.min(1, Math.max(0, now - began) / COUNT_MS);
      from.current = Math.round(start + (value - start) * (1 - (1 - k) ** 3));
      setShown(from.current);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return shown;
}

/** Ruft beim Start, bei jeder Änderung von `again` und höchstens einmal je Bild beim Scrollen auf. */
export function useScrollFrame(onFrame: () => void, again?: unknown) {
  const latest = useRef(onFrame);
  useEffect(() => {
    latest.current = onFrame;
  });
  useEffect(() => latest.current(), [again]);
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        latest.current();
      });
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
}
