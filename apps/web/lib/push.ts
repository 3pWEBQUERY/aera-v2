import { api } from './api';

/** Merkt sich, für welches Konto dieses Gerät Mitteilungen bekommt. Ein anderes Konto muss selbst einschalten. */
const OWNER = 'push';
/** In diesem Fenster ist die Anmeldung schon erneuert. */
const FRESH = 'push-fresh';

export type PushState = 'on' | 'off' | 'denied' | 'install' | 'unsupported';

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
/** Ein iPad gibt sich als Mac aus, hat aber einen Touchscreen. */
export const isAppleMobile = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const registration = () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
export const startServiceWorker = () =>
  'serviceWorker' in navigator ? registration().then(() => undefined) : Promise.resolve();

const current = async () =>
  (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null;

export async function pushState(userId: string): Promise<PushState> {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window))
    // Auf iPhone und iPad gibt es Mitteilungen nur in der installierten Web-App.
    return isAppleMobile() && !isStandalone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const on = Notification.permission === 'granted' && localStorage.getItem(OWNER) === userId;
  return on && (await current()) ? 'on' : 'off';
}

async function save(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON();
  await api('PUT', '/me/push-subscription', { endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
  sessionStorage.setItem(FRESH, '1');
}

/** Fragt nach der Erlaubnis, darum nur nach einem Klick aufrufen. Ergibt den neuen Stand. */
export async function enablePush(userId: string, key: string): Promise<PushState> {
  if ((await Notification.requestPermission()) !== 'granted') return pushState(userId);
  await registration();
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: key };
  const subscription = await pushManager.subscribe(options).catch(async (err: unknown) => {
    // Mit einem anderen Schlüssel angemeldet, etwa nach einem Umzug des Servers.
    const old = await pushManager.getSubscription();
    if (!old) throw err;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  });
  await save(subscription);
  localStorage.setItem(OWNER, userId);
  return 'on';
}

export async function disablePush() {
  await api('DELETE', '/me/push-subscription');
  localStorage.removeItem(OWNER);
  await (await current())?.unsubscribe();
}

/** Mitteilungen hängen an der Sitzung. Nach einer neuen Anmeldung meldet sich das Gerät darum wieder an. */
export async function renewPush(userId: string) {
  if (sessionStorage.getItem(FRESH) || (await pushState(userId)) !== 'on') return;
  const subscription = await current();
  if (subscription) await save(subscription);
}
