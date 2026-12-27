// Ovateo · von derselben Maschine wie deine Anwendung mit Node.js 22+ ausführen.
// Der Schlüssel kommt nur aus OVATEO_KEY. Keine Kontodaten oder Inhalte ausgeben.
import { pathToFileURL } from 'node:url';

export async function checkKey(key, request = fetch) {
  if (!key?.trim()) throw new Error('OVATEO_KEY fehlt.');
  let response;
  try {
    response = await request('https://ovateo.com/v1/extensions/feed', {
      headers: { Authorization: 'Bearer ' + key.trim() },
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      cache: 'no-store',
    });
  } catch {
    throw new Error('Feed nicht erreichbar. Prüfe die Verbindung.');
  }
  if (response.status === 401 || response.status === 403)
    throw new Error('Kein Zugriff. Schlüssel und Veröffentlichung der Creator-Seite prüfen.');
  if (response.status === 429) throw new Error('Zu viele Anfragen. Versuche es in einer Minute erneut.');
  if (!response.ok) throw new Error('Feed nicht verfügbar (HTTP ' + response.status + ').');
  const data = await response.json().catch(() => null);
  const valid = {
    profile: typeof data?.profile?.handle === 'string',
    episodes: Array.isArray(data?.episodes),
    activity: Number.isInteger(data?.activity?.completed),
    sponsoring: data?.sponsoring === null || Array.isArray(data?.sponsoring?.packages),
  };
  const granted = Object.keys(valid).filter((name) => valid[name]);
  if (data?.version !== 1 || !granted.length || Object.keys(data).length !== granted.length + 1)
    throw new Error('Unerwartete Feed-Antwort. Bitte aktualisiere das Prüfprogramm.');
  return (
    'Verbindung bestätigt · ' +
    granted.join(', ') +
    (data.sponsoring === null ? ' (Media-Kit ist privat)' : '')
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkKey(process.env.OVATEO_KEY).then(
    (message) => console.log(message),
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
