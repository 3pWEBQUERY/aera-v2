import { useSyncExternalStore } from 'react';

/** Chrome und Edge melden so, dass sich die Web-App installieren lässt. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const change = (next: InstallPrompt | null) => {
  offer = next;
  for (const listener of listeners) listener();
};

/** Hebt das Angebot des Browsers auf, bis jemand auf «Installieren» klickt. */
export function watchInstall() {
  const keep = (event: Event) => {
    event.preventDefault();
    change(event as InstallPrompt);
  };
  const done = () => change(null);
  addEventListener('beforeinstallprompt', keep);
  addEventListener('appinstalled', done);
  return () => {
    removeEventListener('beforeinstallprompt', keep);
    removeEventListener('appinstalled', done);
  };
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useInstall = () =>
  useSyncExternalStore(
    subscribe,
    () => offer,
    () => null,
  );
/** Jedes Angebot gilt nur einmal. */
export async function install() {
  const prompt = offer;
  change(null);
  await prompt?.prompt();
}
