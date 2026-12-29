'use client';
import { useState } from 'react';
import { scopes, type Scope, type StudioKit, type Setup } from '@aera/core/ecosystem';
import { brandUrl } from '@aera/core/market';
import { creatorUrl, sponsoringUrl } from '@aera/core/page';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { useLocale, useMessages } from '../i18n';
import { useHydrated } from '../use-hydrated';
import { Shell } from '../studio/shell';
import { useArea } from '../area/area';
import styles from './ecosystem.module.css';

function toggle<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export function Ecosystem({
  initial,
  origin,
  start,
}: {
  initial: StudioKit;
  origin: string;
  start?: string;
}) {
  const de = useLocale() === 'de';
  const ready = useHydrated();
  const { open } = useArea();
  const statuses: Record<string, string> = useMessages().requests.studio.status;
  const [tab, select] = useState(start === 'sponsoring' || start === 'api' ? start : 'community');
  const [current, setCurrent] = useState(initial);
  const { handle, setup, online, available, apps, jobs, activity, inbox, posts } = current;
  const [form, setForm] = useState<Setup>(setup);
  const [goal, setGoal] = useState(String(setup.challenge_goal));
  const [post, choose] = useState(posts[0]?.id ?? '');
  const [brand, setBrand] = useState(posts[0]?.sponsor_name ?? '');
  const [name, setName] = useState('');
  const [rights, setRights] = useState<Scope[]>([]);
  const [issued, reveal] = useState<{ id: string; token: string; scopes: Scope[] } | null>(null);
  const [report, setReport] = useState('');
  const token = issued?.token;
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [message, say] = useState('');
  const [copied, copy] = useState(false);
  const [embedNote, setEmbedNote] = useState('');
  const widget = new URL('/einbetten/' + encodeURIComponent(handle), sponsoringUrl(origin));
  widget.searchParams.set('lang', de ? 'de' : 'en');
  const embedCode =
    '<iframe src="' +
    widget.href +
    '" title="Ovateo Media-Kit" loading="lazy" width="100%" height="420" style="border:0" referrerpolicy="no-referrer" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>';
  const homepage = creatorUrl(origin, handle);
  const kit = sponsoringUrl(origin, handle);
  const feed = origin + '/v1/extensions/feed';
  const names: Record<string, string> = de
    ? {
        profile: 'Name, Handle und Link',
        episodes: 'Veröffentlichte Folgen und Live-Status',
        activity: 'Follower, Beiträge und Fortschritt als Summen',
        sponsoring: 'Öffentliches Media-Kit und buchbare Pakete',
      }
    : {
        profile: 'Name, handle and link',
        episodes: 'Published episodes and live status',
        activity: 'Follower, post and progress totals',
        sponsoring: 'Public media kit and bookable packages',
      };
  const tabs = [
    ['community', de ? 'Community-Ziele' : 'Community goals'],
    ['sponsoring', 'Sponsoring'],
    ['api', de ? 'Entwicklerzugänge' : 'Developer access'],
  ] as const;
  const disabled = !ready || busy;
  async function run(action: () => Promise<void>) {
    if (disabled) return;
    setBusy(true);
    say('');
    fail('');
    try {
      await action();
      say(de ? 'Gespeichert' : 'Saved');
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      fail(
        code === 'revision_changed'
          ? de
            ? 'Die Einstellungen haben sich geändert. Bitte neu laden.'
            : 'Settings changed. Please reload.'
          : code === 'page_offline'
            ? de
              ? 'Veröffentliche zuerst deine Creator-Seite.'
              : 'Publish your creator page first.'
            : de
              ? 'Änderung fehlgeschlagen. Bitte prüfe die Eingaben und versuche es erneut.'
              : 'Could not save. Check your entries and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function checkAccess() {
    if (!issued || disabled) return;
    setBusy(true);
    fail('');
    say('');
    setReport('');
    try {
      // Der Schlüssel allein muss genügen. Eine Studio-Sitzung darf den Test nicht beeinflussen.
      const response = await fetch('/v1/extensions/feed', {
        headers: { Authorization: 'Bearer ' + issued.token },
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
      });
      if (response.status === 401) {
        fail(
          de
            ? 'Schlüssel inaktiv. Prüfe, ob die Seite veröffentlicht und der Zugang noch gültig ist.'
            : 'Inactive key. Check that your page is published and the key is still valid.',
        );
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (
        data.version !== 1 ||
        Object.keys(data).length !== issued.scopes.length + 1 ||
        !issued.scopes.every((scope) => Object.hasOwn(data, scope))
      ) {
        fail(
          de
            ? 'Die Antwort stimmt nicht mit den erteilten Rechten überein.'
            : 'The response does not match the granted permissions.',
        );
        return;
      }
      const count = (n: number, singular: string, plural: string) => n + ' ' + (n === 1 ? singular : plural);
      const areas = issued.scopes.map((scope) => {
        if (scope === 'episodes')
          return count(data.episodes.length, de ? 'Folge' : 'episode', de ? 'Folgen' : 'episodes');
        if (scope === 'activity')
          return count(data.activity.followers, de ? 'Follower' : 'follower', de ? 'Follower' : 'followers');
        if (scope === 'sponsoring')
          return data.sponsoring
            ? count(data.sponsoring.packages.length, de ? 'Paket' : 'package', de ? 'Pakete' : 'packages')
            : de
              ? 'Media-Kit ist privat'
              : 'Media kit is private';
        return '@' + data.profile.handle;
      });
      setReport((de ? 'Verbindung bestätigt' : 'Connection verified') + ' · ' + areas.join(' · '));
      const now = new Date().toISOString();
      setCurrent((value) => ({
        ...value,
        apps: value.apps.map((app) => (app.id === issued.id ? { ...app, last_used_at: now } : app)),
      }));
    } catch {
      fail(
        de
          ? 'Verbindungstest fehlgeschlagen. Versuche es später erneut.'
          : 'Connection check failed. Try again later.',
      );
    } finally {
      setBusy(false);
    }
  }
  function save(sponsoring: boolean) {
    void run(async () => {
      const next = {
        ...(sponsoring ? form : setup),
        revision: setup.revision,
        challenge_goal: sponsoring ? setup.challenge_goal : Number(goal),
      };
      if (sponsoring) next.package_ids = next.package_ids.filter((id) => available.some((x) => x.id === id));
      const { revision } = await api<{ revision: number }>('PUT', '/ecosystem/setup', next);
      const saved = { ...next, revision };
      setCurrent({ ...current, setup: saved });
      if (sponsoring) {
        setForm(saved);
        const refreshed = await api<StudioKit>('GET', '/ecosystem/studio');
        setCurrent(refreshed);
      }
    });
  }
  const feedback = (
    <>
      {error && <p role="alert">{error}</p>}
      <span role="status">{busy ? '…' : message}</span>
    </>
  );
  return (
    <Shell view="ecosystem">
      <div className={styles.stack}>
        <nav aria-label={de ? 'Erweiterungen' : 'Extensions'} className={styles.tabs}>
          {tabs.map(([id, title]) => (
            <button
              key={id}
              disabled={disabled}
              aria-pressed={tab === id}
              onClick={() => {
                select(id);
                say('');
                fail('');
                reveal(null);
              }}
            >
              {title}
            </button>
          ))}
        </nav>
        {tab === 'community' && (
          <>
            <form
              className={styles.box}
              onChange={() => say('')}
              onSubmit={(e) => {
                e.preventDefault();
                save(false);
              }}
            >
              <div className={styles.row}>
                <h2>{de ? 'Gemeinsam abschliessen' : 'Complete together'}</h2>
                <a className="btn" href="/studio/serien">
                  {de ? 'Folgen bearbeiten' : 'Edit episodes'} ↗
                </a>
              </div>
              <p>
                {de
                  ? 'Setze ein Ziel für jede deiner Anleitungen. Ein Fan zählt pro Folge einmal, sobald alle Schritte im Fan-Pass gespeichert sind. Notizen und Termine bleiben privat.'
                  : 'Set a goal for each guide. Fans count once per episode after saving every step in their Fan Pass. Notes and dates stay private.'}
              </p>
              <a href="/studio/serien#community-overlay">
                {de ? 'Fortschritt in OBS zeigen' : 'Show progress in OBS'} ↗
              </a>
              <label className={styles.field}>
                {de ? 'Abschlüsse pro Folge' : 'Completions per episode'}
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  required
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                />
              </label>
              <small>
                {de
                  ? 'Mit 0 blendest du das Ziel auf allen Folgen aus.'
                  : 'Set to 0 to hide the goal on all episodes.'}
              </small>
              <div className={styles.actions}>
                <button className="btn primary" disabled={disabled}>
                  {de ? 'Ziel speichern' : 'Save goal'}
                </button>
                {feedback}
              </div>
            </form>
            <section className={styles.box}>
              <h2>{de ? 'Fortschritt je Folge' : 'Episode progress'}</h2>
              {activity.length === 0 ? (
                <p>
                  {de
                    ? 'Veröffentliche eine Folge mit Schritten, um hier die Beteiligung zu verfolgen.'
                    : 'Publish an episode with steps to track participation here.'}
                </p>
              ) : (
                <ul className={styles.rows}>
                  {activity.map((item) => (
                    <li key={item.id}>
                      <a className={styles.grow} href={homepage + '/serie/' + item.id}>
                        <strong>{item.title} ↗</strong>
                        <small>
                          {item.saved} {de ? 'gespeichert' : 'saved'} · {item.completed}{' '}
                          {de ? 'abgeschlossen' : 'completed'}
                        </small>
                      </a>
                      {setup.challenge_goal > 0 && (
                        <b>
                          {item.completed} / {setup.challenge_goal}
                        </b>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        {tab === 'sponsoring' && (
          <>
            <form
              className={styles.box}
              onChange={() => say('')}
              onSubmit={(e) => {
                e.preventDefault();
                save(true);
              }}
            >
              <div className={styles.row}>
                <h2>Media-Kit</h2>
                <a className="btn" href={sponsoringUrl(origin)}>
                  {de ? 'Verzeichnis' : 'Directory'} ↗
                </a>
              </div>
              <p>
                {de
                  ? 'Beschreibe, wen du erreichst und welche Kooperationen zu deinen Inhalten passen.'
                  : 'Describe your audience and the partnerships that fit your work.'}
              </p>
              <div className={styles.actions}>
                <a className="btn" href={brandUrl(sponsoringUrl(origin)).href}>
                  {de ? 'Offene Kampagnen' : 'Open campaigns'} ↗
                </a>
                <a className="btn" href="/kooperationen?tab=creator">
                  {de ? 'Meine Bewerbungen' : 'My applications'}
                </a>
              </div>
              <label className={styles.field}>
                {de ? 'Kurzprofil für Marken' : 'Brand introduction'}
                <textarea
                  rows={4}
                  required={form.listed}
                  maxLength={700}
                  value={form.pitch}
                  onChange={(e) => setForm({ ...form, pitch: e.target.value })}
                />
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={form.show_stats}
                  onChange={(e) => setForm({ ...form, show_stats: e.target.checked })}
                />
                {de
                  ? 'Anzahl Follower, Beiträge und Folgen anzeigen'
                  : 'Show follower, post and episode counts'}
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={form.show_audience ?? false}
                  onChange={(e) => setForm({ ...form, show_audience: e.target.checked })}
                />
                {de
                  ? 'Besuche und aktive Mitglieder der letzten 30 abgeschlossenen Tage im öffentlichen Media-Kit und PDF anzeigen'
                  : 'Show visits and active members over the last 30 complete days in the public media kit and PDF'}
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={form.show_channels}
                  onChange={(e) => setForm({ ...form, show_channels: e.target.checked })}
                />
                {de ? 'Verknüpfte Kanäle anzeigen' : 'Show connected channels'}
              </label>
              <div className={styles.row}>
                <h3>{de ? 'Buchbare Pakete' : 'Bookable packages'}</h3>
                {inbox ? (
                  <a href="/studio/anfragen/angebote/neu?art=sponsoring" className="btn">
                    {de ? 'Paket erstellen' : 'Create package'}
                  </a>
                ) : (
                  <button className="btn" type="button" onClick={() => open({ kind: 'features' })}>
                    {de ? 'Postfach aktivieren' : 'Enable inbox'}
                  </button>
                )}
              </div>
              {!available.length && (
                <p>
                  {de
                    ? 'Für Buchungen brauchst du das Postfach, aktive Auszahlungen und ein veröffentlichtes Angebot mit Preis. Speichere dein Kurzprofil, bevor du ein Paket erstellst.'
                    : 'Bookings require the inbox, active payouts and a published offer with a price. Save your introduction before creating a package.'}
                </p>
              )}
              {available.map((o) => (
                <label className={styles.check} key={o.id}>
                  <input
                    type="checkbox"
                    checked={form.package_ids.includes(o.id)}
                    onChange={() => setForm({ ...form, package_ids: toggle(form.package_ids, o.id) })}
                  />
                  {o.title} · {o.prices.map((p) => formatPrice(p.amount_minor, p.currency)).join(' / ')}
                </label>
              ))}
              <label className={styles.check}>
                <input
                  type="checkbox"
                  disabled={!online && !form.listed}
                  checked={form.listed}
                  onChange={(e) => setForm({ ...form, listed: e.target.checked })}
                />
                <b>
                  {de
                    ? 'Media-Kit auf der Creator-Seite und im Verzeichnis veröffentlichen'
                    : 'Publish media kit on my page and in the directory'}
                </b>
              </label>
              {!online && (
                <small>
                  {de ? 'Deine Seite muss dafür veröffentlicht sein.' : 'Publish your page first.'}
                </small>
              )}
              <div className={styles.actions}>
                <button className="btn primary" disabled={disabled || (form.listed && !form.pitch.trim())}>
                  {de ? 'Media-Kit speichern' : 'Save media kit'}
                </button>
                {setup.listed && online && (
                  <>
                    <a className="btn" href={kit}>
                      {de ? 'Media-Kit ansehen' : 'View media kit'} ↗
                    </a>
                    <a
                      className="btn"
                      href={'/v1/sponsoring/kit.pdf?handle=' + handle + '&lang=' + (de ? 'de' : 'en')}
                    >
                      PDF ↓
                    </a>
                  </>
                )}
              </div>
            </form>
            {feedback}
            {setup.listed && online && (
              <section className={styles.box}>
                <h2>{de ? 'Media-Kit auf deiner Website' : 'Media kit on your website'}</h2>
                <p>
                  {de
                    ? 'Füge den HTML-Code auf deiner Website ein. Die Vorschau zeigt beim Laden das aktuelle Kurzprofil und bis zu drei Pakete. Wenn du das Media-Kit zurückziehst, bleibt nur ein Hinweis.'
                    : 'Paste this HTML into your website. Each load shows the current pitch and up to three packages. If you unpublish the kit, visitors see an availability notice.'}
                </p>
                <label className={styles.field}>
                  {de ? 'Einbettungscode' : 'Embed code'}
                  <textarea readOnly value={embedCode} rows={4} onFocus={(e) => e.target.select()} />
                </label>
                <div className={styles.actions}>
                  <button
                    className="btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(embedCode);
                        setEmbedNote(de ? 'Code kopiert.' : 'Code copied.');
                      } catch {
                        setEmbedNote(de ? 'Bitte Code manuell kopieren.' : 'Please copy the code manually.');
                      }
                    }}
                  >
                    {de ? 'Code kopieren' : 'Copy code'}
                  </button>
                  <a href={widget.href} target="_blank" rel="noopener noreferrer">
                    {de ? 'Vorschau öffnen' : 'Preview widget'} ↗
                  </a>
                  <span role="status">{embedNote}</span>
                </div>
              </section>
            )}
            <section className={styles.box}>
              <div className={styles.row}>
                <h2>{de ? 'Aufträge' : 'Orders'}</h2>
                <a href="/studio/anfragen">{de ? 'Alle Anfragen' : 'All requests'} ↗</a>
              </div>
              {!jobs.length ? (
                <p>
                  {de
                    ? 'Bezahlte Anfragen zu gespeicherten Paketen erscheinen hier.'
                    : 'Paid requests for saved packages appear here.'}
                </p>
              ) : (
                <ul className={styles.rows}>
                  {jobs.map((x) => (
                    <li key={x.id}>
                      <a href={'/studio/anfragen/' + x.id}>{x.title}</a>
                      <b>{statuses[x.status] ?? x.status}</b>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <form
              className={styles.box}
              onChange={() => say('')}
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await api('PUT', '/ecosystem/disclosure', { post_id: post, name: brand });
                  setCurrent({
                    ...current,
                    posts: posts.map((p) =>
                      p.id === post ? { ...p, sponsor_name: brand.trim() || null } : p,
                    ),
                  });
                });
              }}
            >
              <h2>{de ? 'Anzeige kennzeichnen' : 'Disclose a sponsorship'}</h2>
              {posts.length ? (
                <>
                  <label className={styles.field}>
                    {de ? 'Veröffentlichter Beitrag' : 'Published post'}
                    <select
                      value={post}
                      onChange={(e) => {
                        choose(e.target.value);
                        setBrand(posts.find((p) => p.id === e.target.value)?.sponsor_name ?? '');
                      }}
                    >
                      {posts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    {de ? 'Name des Sponsors' : 'Sponsor name'}
                    <input maxLength={90} value={brand} onChange={(e) => setBrand(e.target.value)} />
                  </label>
                  <p>
                    {brand.trim()
                      ? (de ? 'Anzeige · ' : 'Sponsored · ') + brand
                      : de
                        ? 'Ein leeres Feld entfernt die Kennzeichnung.'
                        : 'Leave blank to remove the disclosure.'}
                  </p>
                  <div>
                    <button className="btn" disabled={disabled}>
                      {de ? 'Kennzeichnung speichern' : 'Save disclosure'}
                    </button>
                  </div>
                </>
              ) : (
                <p>{de ? 'Veröffentliche zuerst einen Beitrag.' : 'Publish a post first.'}</p>
              )}
            </form>
          </>
        )}
        {tab === 'api' && (
          <>
            <form
              className={styles.box}
              onChange={() => say('')}
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const result = await api<{ token: string; id: string }>('POST', '/extensions/create', {
                    name,
                    scopes: rights,
                  });
                  reveal({ ...result, scopes: rights });
                  setReport('');
                  copy(false);
                  setName('');
                  setRights([]);
                  setCurrent({
                    ...current,
                    apps: [
                      {
                        id: result.id,
                        name: name.trim(),
                        scopes: rights,
                        created_at: new Date().toISOString(),
                        last_used_at: null,
                      },
                      ...apps,
                    ],
                  });
                });
              }}
            >
              <h2>{de ? 'Eigene Anwendung verbinden' : 'Connect an application'}</h2>
              <p>
                {de
                  ? 'Erteile einer Anwendung Lesezugriff auf ausgewählte Daten. Sie kann keine Inhalte ändern und erhält keine einzelnen Fan-Daten.'
                  : 'Give an app read access to selected data. It cannot edit content or read individual fan records.'}
              </p>
              <label className={styles.field}>
                {de ? 'Name der Anwendung' : 'Application name'}
                <input
                  required
                  maxLength={68}
                  placeholder={de ? 'Mein Stream-Bot' : 'My stream bot'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              {scopes.map((s) => (
                <label key={s} className={styles.check}>
                  <input
                    type="checkbox"
                    checked={rights.includes(s)}
                    onChange={() => setRights(toggle(rights, s))}
                  />
                  {names[s]}
                </label>
              ))}
              <div className={styles.actions}>
                <button
                  className="btn primary"
                  disabled={disabled || !rights.length || !name.trim() || !!token || apps.length >= 12}
                >
                  {de ? 'Schlüssel erstellen' : 'Create key'}
                </button>
                <small>{apps.length} / 12</small>
                {feedback}
              </div>
              {token && (
                <div className={styles.stack}>
                  <p>
                    {de
                      ? 'Kopiere den Schlüssel jetzt. Beim Schliessen oder Tabwechsel verschwindet er. Verwahre ihn nur auf deinem Server oder Streaming-Rechner.'
                      : 'Copy the key now. Closing or changing sections hides it. Only store it on your server or streaming computer.'}
                  </p>
                  <label className={styles.field}>
                    {de ? 'Einmaliger Schlüssel' : 'One-time key'}
                    <input
                      type="text"
                      readOnly
                      autoComplete="off"
                      id="issued-key"
                      value={token}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(token);
                          copy(true);
                        } catch {
                          fail(de ? 'Bitte manuell kopieren.' : 'Copy the key manually.');
                        }
                      }}
                    >
                      {copied ? (de ? 'Kopiert' : 'Copied') : de ? 'Kopieren' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={disabled || !online}
                      onClick={() => void checkAccess()}
                    >
                      {de ? 'Zugang testen' : 'Test connection'}
                    </button>
                    <button type="button" disabled={busy} className="btn" onClick={() => reveal(null)}>
                      {de ? 'Schliessen' : 'Close'}
                    </button>
                  </div>
                  <strong role="status">{report}</strong>
                  <small>
                    {de
                      ? 'Der Test ruft den Feed mit diesem Schlüssel ab und zählt als Zugriff.'
                      : 'The check calls the feed with this key and counts as an access.'}
                  </small>
                </div>
              )}
            </form>
            <section className={styles.box}>
              <h2>{de ? 'Verbundene Anwendungen' : 'Connected applications'}</h2>
              {!online && (
                <p>
                  {de
                    ? 'Der Zugriff funktioniert erst, wenn deine Seite veröffentlicht ist.'
                    : 'Access starts when your page is published.'}
                </p>
              )}
              {apps.length ? (
                <ul className={styles.rows}>
                  {apps.map((app) => (
                    <li key={app.id}>
                      <div className={styles.grow}>
                        <strong>{app.name}</strong>
                        <small>{app.scopes.map((x) => names[x]).join(' · ')}</small>
                        <small>
                          {app.last_used_at
                            ? (de ? 'Letzter Zugriff am ' : 'Last used ') +
                              new Date(app.last_used_at).toLocaleString(de ? 'de-CH' : 'en-GB', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                                timeZone: 'UTC',
                              }) +
                              ' UTC'
                            : de
                              ? 'Noch nicht verwendet'
                              : 'Not used yet'}
                        </small>
                      </div>
                      <button
                        className="btn"
                        disabled={disabled || !!issued}
                        onClick={() => {
                          if (
                            !window.confirm(
                              de
                                ? 'Schlüssel für „' +
                                    app.name +
                                    '“ ersetzen? Der bisherige Schlüssel wird sofort ungültig. Trage danach den neuen in der Anwendung ein.'
                                : 'Replace the key for ' +
                                    app.name +
                                    '? The old key stops working immediately. Update the application with the new key.',
                            )
                          )
                            return;
                          void run(async () => {
                            const next = await api<{ id: string; token: string }>(
                              'POST',
                              '/extensions/rotate',
                              { id: app.id },
                            );
                            reveal({ ...next, scopes: scopes.filter((s) => app.scopes.includes(s)) });
                            copy(false);
                            setReport('');
                            setCurrent({
                              ...current,
                              apps: apps.map((item) =>
                                item.id === app.id
                                  ? {
                                      ...item,
                                      id: next.id,
                                      created_at: new Date().toISOString(),
                                      last_used_at: null,
                                    }
                                  : item,
                              ),
                            });
                            requestAnimationFrame(() => document.getElementById('issued-key')?.focus());
                          });
                        }}
                      >
                        {de ? 'Schlüssel wechseln' : 'Replace key'}
                      </button>
                      <button
                        className="btn"
                        disabled={disabled}
                        onClick={() => {
                          if (
                            window.confirm(
                              de
                                ? 'Zugriff für „' + app.name + '“ sofort widerrufen?'
                                : 'Revoke access for ' + app.name + ' now?',
                            )
                          )
                            void run(async () => {
                              await api('POST', '/extensions/revoke', { id: app.id });
                              if (issued?.id === app.id) reveal(null);
                              setCurrent({ ...current, apps: apps.filter((x) => x.id !== app.id) });
                            });
                        }}
                      >
                        {de ? 'Widerrufen' : 'Revoke'}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{de ? 'Noch keine Zugänge erstellt.' : 'No keys yet.'}</p>
              )}
            </section>
            <section className={styles.box}>
              <h2>Community in OBS</h2>
              <p>
                {de
                  ? 'Zeige die aktuelle Folge, die Abstimmung oder den gemeinsamen Fortschritt mit einem QR-Code im Stream. Die Browserquelle funktioniert ohne Schlüssel.'
                  : 'Show your episode, live poll or community goal with a QR code on stream. This browser source works without a key.'}
              </p>
              <a href="/studio/serien#community-overlay">
                {de ? 'Zur Community-Regie' : 'Open community controls'} ↗
              </a>
            </section>
            <section className={styles.box}>
              <h2>{de ? 'Live-Titel für OBS' : 'Live title for OBS'}</h2>
              <p>
                {de
                  ? 'Die Erweiterung schreibt den aktuellen Folgentitel in eine Textdatei. Wenn die Regie endet, wird die Datei geleert. Du brauchst Node.js ab Version 22 und einen Schlüssel mit dem Leserecht für Folgen.'
                  : 'The extension writes the current episode title to a text file and clears it when you end the broadcast. Use Node.js 22 or later and a key with episode access.'}
              </p>
              <div>
                <a className="btn" href="/erweiterungen/ovateo-live.mjs" download>
                  {de ? 'Erweiterung herunterladen' : 'Download extension'} ↓
                </a>
              </div>
              <p>
                {de
                  ? 'Setze OVATEO_KEY auf dem Streaming-Rechner als Umgebungsvariable. Starte im Download-Ordner den folgenden Befehl und wähle den ausgegebenen Pfad in OBS als Textquelle aus.'
                  : 'Set the OVATEO_KEY environment variable on the streaming computer. Run this command from the download folder and select the displayed file as a text source in OBS.'}
              </p>
              <code className={styles.code}>node ovateo-live.mjs</code>
            </section>
            <section className={styles.box}>
              <h2>{de ? 'Bestehenden Zugang prüfen' : 'Check an existing key'}</h2>
              <p>
                {de
                  ? 'Starte die Prüfung auf dem Rechner deiner Anwendung mit Node.js ab Version 22 und gesetzter Umgebungsvariable OVATEO_KEY. Die Ausgabe nennt die aktiven Rechte. Der Schlüssel bleibt verborgen.'
                  : 'Run the check on the computer hosting your app with Node.js 22 or later and OVATEO_KEY set. It prints active permissions and keeps your key hidden.'}
              </p>
              <a href="/erweiterungen/ovateo-check.mjs" download>
                {de ? 'Prüfprogramm herunterladen' : 'Download checker'} ↓
              </a>
              <code className={styles.code}>node ovateo-check.mjs</code>
            </section>
            <section className={styles.box}>
              <h2>{de ? 'Daten abrufen' : 'Read data'}</h2>
              <p>
                {de
                  ? 'Setze OVATEO_KEY als Umgebungsvariable. Der Server liefert JSON für die gewählten Bereiche.'
                  : 'Set OVATEO_KEY as an environment variable. The server returns JSON for the selected scopes.'}
              </p>
              <code className={styles.code}>
                curl -H &quot;Authorization: Bearer $OVATEO_KEY&quot; {feed}
              </code>
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}
