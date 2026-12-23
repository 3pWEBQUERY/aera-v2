'use client';
import { useEffect } from 'react';

/**
 * Merkt sich am <html>, ob gerade mit Maus oder Finger bedient wird. Der Browser zeigt den Fokusrahmen
 * sonst auch dann, wenn ein Dialog nach einem Klick den Fokus setzt. globals.css blendet ihn damit aus.
 */
export function InputMode() {
  useEffect(() => {
    const root = document.documentElement;
    const pointer = () => root.toggleAttribute('data-pointer', true);
    const key = (event: KeyboardEvent) => event.key === 'Tab' && root.removeAttribute('data-pointer');
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', key, true);
    };
  }, []);
  return null;
}
