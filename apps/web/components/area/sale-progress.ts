'use client';
import { useSyncExternalStore } from 'react';
import type { Creator } from '@/lib/types';

// Nur Bedienhandlungen, nie Zahlungsdaten. Ein geänderter Link muss neu geprüft und geteilt werden.
const updates = 'ovateo:first-sale';
const memory = new Map<string, string>();
const key = (creator: Creator) => `${updates}:${creator.id}:${creator.url}`;

function subscribe(update: () => void) {
  window.addEventListener('storage', update);
  window.addEventListener(updates, update);
  return () => {
    window.removeEventListener('storage', update);
    window.removeEventListener(updates, update);
  };
}

function read(scope: string) {
  try {
    return memory.get(scope) ?? localStorage.getItem(scope) ?? '';
  } catch {
    return memory.get(scope) ?? '';
  }
}

function save(scope: string, value: string) {
  try {
    if (value) localStorage.setItem(scope, value);
    else localStorage.removeItem(scope);
    memory.delete(scope);
  } catch {
    memory.set(scope, value);
  }
  window.dispatchEvent(new Event(updates));
}

/** Erst nach dem tatsächlichen Öffnen der Vorschau, auch wenn vorher noch gespeichert werden muss. */
export function sawOffer(creator: Creator) {
  if (!read(key(creator))) save(key(creator), 'visited');
}

export function useSaleProgress(creator: Creator) {
  const hiddenKey = `${updates}:${creator.id}:hidden`;
  const hidden = useSyncExternalStore(
    subscribe,
    () => !!read(hiddenKey),
    () => false,
  );
  const progress = useSyncExternalStore(
    subscribe,
    () => read(key(creator)),
    () => '',
  );
  return {
    hidden,
    toggle: () => save(hiddenKey, hidden ? '' : 'yes'),
    visited: progress === 'visited' || progress === 'link',
    usedLink: progress === 'link',
    linkUsed: () => save(key(creator), 'link'),
  };
}
