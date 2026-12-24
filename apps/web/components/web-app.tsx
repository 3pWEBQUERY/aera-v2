'use client';
import { appPath } from '@aera/core/page';
import { useEffect, useState } from 'react';
import { install, useInstall, watchInstall } from '@/lib/install';
import { isAppleMobile, isStandalone, renewPush, startServiceWorker } from '@/lib/push';
import { forgetReadingList, syncReadingList } from '@/lib/reading-list';
import { useMessages } from './i18n';
import { Icon } from './icons';

/**
 * Web-App auf der Hauptdomain (F-8). Installiert bleibt sie beim Wechsel auf die Seite eines Creators im selben Fenster:
 * name.<Domain> wäre für das Gerät eine fremde Adresse, auf dem iPhone sogar ohne Anmeldung.
 */
export function WebApp({ origin, userId }: { origin: string; userId: string | null | undefined }) {
  useEffect(watchInstall, []);
  useEffect(() => {
    if (userId === null) void forgetReadingList();
    if (!userId) return;
    startServiceWorker()
      .then(() => Promise.all([renewPush(userId), syncReadingList(userId)]))
      .catch((err) => console.error(err));
  }, [userId]);
  useEffect(() => {
    if (!isStandalone()) return;
    const stay = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest('a');
      if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const path = link.target === '_blank' || link.download ? null : appPath(origin, link.href);
      if (!path) return;
      event.preventDefault();
      event.stopPropagation();
      // Neu laden statt weiterblättern, weil Seiten von Creatorn eigene Regeln für Inhalte haben (proxy.ts).
      location.assign(path);
    };
    document.addEventListener('click', stay, true);
    return () => document.removeEventListener('click', stay, true);
  }, [origin]);
  return null;
}

/** Zeile zum Installieren. Fehlt, wo es nicht geht oder die Web-App schon läuft. */
export function InstallRow() {
  const t = useMessages().webApp;
  const offer = useInstall();
  const [apple, setApple] = useState(false);
  useEffect(() => setApple(isAppleMobile() && !isStandalone()), []);
  if (!offer && !apple) return null;
  return (
    <div className="switch-row still">
      <Icon name="device" />
      <span>
        <strong>{t.install}</strong>
        <small>{offer ? t.installText : t.installApple}</small>
      </span>
      {offer && (
        <button type="button" className="btn small" onClick={() => void install()}>
          {t.installNow}
        </button>
      )}
    </div>
  );
}
