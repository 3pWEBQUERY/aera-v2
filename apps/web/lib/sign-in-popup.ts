import { safeRedirectPath } from '@aera/core/redirect';

/*
 * Anmeldung in einem Popup. Die beiden Fenster sprechen über einen BroadcastChannel statt über window.opener, denn
 * eine fremde Seite dazwischen kann die Verbindung zum ersten Fenster kappen. Der Kanal gilt nur für die eigene Adresse.
 */
const CHANNEL = 'anmeldung';
const WIDTH = 600;
const HEIGHT = 720;
/** So lange wartet das Popup auf das erste Fenster, danach geht es im Popup selbst weiter. */
const PATIENCE = 1500;

let listening: BroadcastChannel | undefined;

/** Ergibt false, wenn der Browser kein Popup öffnet oder es dort nicht passt. Dann genügt der gewöhnliche Link. */
export function openSignInPopup(url: string) {
  // Handys und Tablets machen aus einem Popup einen neuen Tab, der sich nicht zuverlässig schliesst.
  if (!('BroadcastChannel' in window) || !matchMedia('(pointer: fine) and (min-width: 700px)').matches)
    return false;
  const left = Math.round(window.screenX + (window.outerWidth - WIDTH) / 2);
  const top = Math.round(window.screenY + Math.max(0, (window.outerHeight - HEIGHT) / 2));
  const popup = window.open(
    url,
    'aera-anmeldung',
    `popup,width=${WIDTH},height=${HEIGHT},left=${left},top=${top}`,
  );
  if (!popup) return false;
  popup.focus();
  listening?.close();
  const channel = (listening = new BroadcastChannel(CHANNEL));
  channel.onmessage = ({ data }: MessageEvent<{ path?: unknown }>) => {
    const path = safeRedirectPath(data.path);
    if (!path) return;
    channel.postMessage({ taken: true });
    location.assign(path);
  };
  return true;
}

/** Im Popup: gibt das Ziel weiter und schliesst sich, sobald das erste Fenster übernimmt. */
export function finishSignInPopup(path: string, onTaken: () => void) {
  const channel = new BroadcastChannel(CHANNEL);
  const timer = setTimeout(() => location.replace(path), PATIENCE);
  channel.onmessage = ({ data }: MessageEvent<{ taken?: boolean }>) => {
    if (!data.taken) return;
    clearTimeout(timer);
    window.close();
    // Manche Browser lassen das nach einer fremden Seite nicht zu. Dann sagt es die Seite.
    onTaken();
  };
  channel.postMessage({ path });
  return () => {
    clearTimeout(timer);
    channel.close();
  };
}
