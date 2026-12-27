'use client';
import { useEffect, useState } from 'react';
import { blank, clock, type Desk, type Content, type Episode, type Reading } from '@aera/core/episodes';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { mediaPath } from '@/lib/images';
import { useArea } from '../area/area';
import { useLocale } from '../i18n';
import { Shell } from '../studio/shell';
import { CommunityConsole, Copy } from './community-console';
import { Template } from './template';
import { Editor } from './editor';
import { formats, goalsText, nextStep } from './formats';
import { Dialog } from '../dialog';
import { Price, Banner, OfferBanner, useSignal } from './signal';
import styles from './episodes.module.css';

/** This is a read-only rehearsal. The QR goes directly to the offer without attributing a sale to a broadcast. */
function Rehearsal({ item, handle }: { item: Episode; handle: string }) {
  const de = useLocale() === 'de';
  const [open, show] = useState(false);
  const [selected, choose] = useState('');
  const [reading, load] = useState<Reading | null>();
  useEffect(() => {
    if (!open) return;
    let stop = false;
    const path = '/episodes/read?' + new URLSearchParams({ handle, id: item.id });
    void api<Reading>('GET', path)
      .then((data) => {
        if (!stop) load(data);
      })
      .catch(() => {
        if (!stop) load(null);
      });
    return () => {
      stop = true;
    };
  }, [open, handle, item.id]);
  if (!item.content.offers.length) return null;
  const eligible = reading?.offers.filter((o) => !o.restricted && o.left !== 0) ?? [];
  const offer = eligible.find((o) => o.id === selected) ?? eligible[0];
  const title = de ? 'Einblendung testen' : 'Preview overlay';
  return (
    <>
      <button
        className="btn"
        onClick={() => {
          load(undefined);
          show(true);
        }}
      >
        {title}
      </button>
      {open && (
        <Dialog
          title={title}
          onClose={() => show(false)}
          style={{ width: 'min(1060px, calc(100vw - 32px))' }}
        >
          <div className={styles.stack}>
            {reading === undefined ? (
              <p role="status">{de ? 'Angebote werden geprüft …' : 'Checking offers…'}</p>
            ) : !reading || reading.episode.live || reading.episode.ended ? (
              <p role="alert">
                {de
                  ? 'Die Folge ist nicht mehr für die Vorschau verfügbar. Lade die Seite neu.'
                  : 'Preview is no longer available. Reload the episode.'}
              </p>
            ) : !offer ? (
              <p role="status">
                {de
                  ? 'Kein Angebot ist öffentlich verfügbar. Prüfe Bestand, Freigabe und Auszahlung.'
                  : 'No public offer is available. Check stock, visibility and payouts.'}
              </p>
            ) : (
              <>
                {eligible.length > 1 && (
                  <label>
                    {de ? 'Angebot' : 'Offer'}
                    <select value={offer.id} onChange={(e) => choose(e.target.value)}>
                      {eligible.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className={styles.stage}>
                  <OfferBanner
                    offer={offer}
                    url={reading.home + offer.path}
                    label={de ? 'VORSCHAU' : 'PREVIEW'}
                  />
                </div>
                <p>
                  {de
                    ? 'Nur du siehst die Vorschau. OBS bleibt unverändert und es wird kein Rabatt gestartet. Der QR-Code führt zum echten Angebot.'
                    : 'Only you can see this preview. OBS stays unchanged and no discount starts. The QR code opens the actual offer.'}
                </p>
                <a href={reading.home + offer.path} target="_blank" rel="noopener noreferrer">
                  {de ? 'Angebot prüfen' : 'Check offer'} ↗
                </a>
              </>
            )}
            <button className="btn" onClick={() => show(false)}>
              {de ? 'Schliessen' : 'Close'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Numbers({ desk, item }: { desk: Desk; item: Episode }) {
  const de = useLocale() === 'de';
  const rows = desk.revenue.filter((r) => r.episode === item.id);
  return (
    <>
      {!!item.content.question && (
        <div className={styles.sub}>
          <b>{item.content.question}</b>
          {item.content.choices.map((choice, i) => (
            <div key={choice} className={styles.row}>
              <span>{choice}</span>
              <strong>{item.votes[i]}</strong>
            </div>
          ))}
        </div>
      )}
      {!!item.content.offers.length && (
        <div className={styles.sub}>
          <h3>{de ? 'Verkäufe über diese Folge' : 'Sales through this episode'}</h3>
          {rows.length ? (
            rows.map((r) => (
              <div key={[r.id, r.source, r.currency].join('/')} className={styles.row}>
                <span>
                  {r.source === 'ovateo-live' ? 'Live' : 'Replay'} ·{' '}
                  {desk.offers.find((o) => o.id === r.id)?.name ??
                    (de ? 'Früheres Angebot' : 'Previous offer')}
                </span>
                <b>
                  {r.count} {de ? (r.count === 1 ? 'Kauf' : 'Käufe') : r.count === 1 ? 'sale' : 'sales'} ·{' '}
                  {formatPrice(r.amount, r.currency)}
                </b>
              </div>
            ))
          ) : (
            <p>{de ? 'Noch keine bezahlten Bestellungen.' : 'No paid orders yet.'}</p>
          )}
          <small>
            {de
              ? 'Umsatz je angeklicktem Angebot nach Erstattungen, vor Gebühren. Bei Abos zählt die erste Zahlung.'
              : 'Revenue by clicked offer after refunds, before fees. Only the first subscription payment counts.'}
          </small>
        </div>
      )}
    </>
  );
}
const revision = (item: Episode) => ({ id: item.id, version: item.version });
export function Director({ initial, origin, welcome }: { initial: Desk; origin: string; welcome: boolean }) {
  const de = useLocale() === 'de';
  const { open, say } = useArea();
  const [desk, setDesk] = useState(initial);
  const [selected, select] = useState(initial.items.find((i) => i.live)?.id ?? initial.items[0]?.id);
  const [draft, edit] = useState<{ initial: Content; prior?: Episode } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [minutes, time] = useState(10);
  const [extraOffer, include] = useState('');
  const [percent, discount] = useState(0);
  const item = desk.items.find((i) => i.id === selected) ?? desk.items[0];
  const live = desk.items.find((i) => i.live);
  const signal = useSignal(desk.handle, !!item?.live);
  const plan = desk.plan;
  const names = formats(de);
  const obs = origin + '/stream-shop/' + desk.handle;
  useEffect(() => {
    setDesk(initial);
  }, [initial]);
  useEffect(() => {
    if (draft || busy || (!desk.stream && !live)) return;
    let stop = false;
    let pending = false;
    const wasLive = !!live;
    async function refresh() {
      if (!wasLive) {
        const remote = await api<Pick<Desk, 'panel'>>('GET', '/episodes/studio?view=remote');
        if (stop || !remote.panel) return;
      }
      const current = await api<Desk>('GET', '/episodes/studio');
      if (stop) return;
      if (!wasLive && current.panel) select(current.panel.id);
      setDesk(current);
    }
    const timer = setInterval(
      () => {
        if (pending || document.hidden) return;
        pending = true;
        void refresh()
          .catch(() => {
            if (!stop)
              setError(
                de ? 'Live-Daten konnten nicht aktualisiert werden.' : 'Live data could not be refreshed.',
              );
          })
          .finally(() => {
            pending = false;
          });
      },
      live ? 8000 : 25000,
    );
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [live?.id, desk.stream, draft, busy, de]);
  async function change(path: string, data: object) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ id: string }>('POST', '/episodes/' + path, data);
      edit(null);
      select(result.id);
      if (path !== 'panel') {
        discount(0);
        include('');
      }
      setDesk(await api<Desk>('GET', '/episodes/studio'));
      if (path === 'save') say(de ? 'Folge gespeichert' : 'Episode saved');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      if (!draft && ['episode_changed', 'episode_live', 'goal_missing', 'poll_missing'].includes(code)) {
        const current = await api<Desk>('GET', '/episodes/studio').catch(() => null);
        if (current) setDesk(current);
      }
      const messages: Record<string, string> = de
        ? {
            episode_changed: 'Die Folge wurde inzwischen geändert. Prüfe vor dem Senden den aktuellen Stand.',
            goal_missing: 'Das Community-Ziel ist nicht mehr aktiv.',
            poll_missing: 'Die Folge enthält keine Abstimmung.',
            poll_locked: 'Es wurde bereits abgestimmt. Behalte die Frage und die Antworten bei.',
            offer_unavailable:
              'Das Angebot ist aktuell nicht verfügbar. Prüfe Bestand, Preis und Auszahlung.',
            stream_off: 'Aktiviere die Stream-Werkzeuge und veröffentliche die Seite.',
            episode_live: 'Beende zuerst die laufende Folge.',
            too_many_promo_codes: 'Archiviere zuerst abgelaufene Rabatte.',
            invalid_input: 'Prüfe die ausgewählten Angebote, Beiträge und Bilder.',
          }
        : {
            episode_changed: 'The episode has changed. Check its current state before sending.',
            goal_missing: 'The community goal is no longer active.',
            poll_missing: 'This episode does not have a poll.',
            poll_locked: 'Votes have been cast. Keep the original question and choices.',
            offer_unavailable: 'Check stock, price and payouts.',
            stream_off: 'Enable stream tools and publish your page.',
            episode_live: 'End the current session first.',
            too_many_promo_codes: 'Archive expired sales first.',
          };
      setError(
        messages[code] ??
          (de
            ? 'Aktion fehlgeschlagen. Prüfe den aktuellen Stand und versuche es erneut.'
            : 'Action failed. Check the current state and try again.'),
      );
    } finally {
      setBusy(false);
    }
  }
  const control = (action: string, extra: object = {}) =>
    item && void change('control', { ...revision(item), action, ...extra });
  const create = () => {
    setError('');
    edit({ initial: blank(plan?.field ?? item?.content.field ?? 'gaming') });
  };
  return (
    <Shell
      view="episodes"
      actions={
        !draft && (
          <button className="btn primary" disabled={busy} onClick={create}>
            + {de ? 'Neue Folge' : 'New episode'}
          </button>
        )
      }
    >
      <div className={styles.stack}>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {draft ? (
          <Editor
            {...draft}
            desk={desk}
            busy={busy}
            cancel={() => {
              edit(null);
              setError('');
            }}
            save={(content, publish) =>
              void change('save', { prior: draft.prior ? revision(draft.prior) : null, content, publish })
            }
          />
        ) : (
          <>
            {plan && (welcome || !desk.online) && (
              <section className={styles.card}>
                <small>
                  {names[plan.field].name} · {goalsText(de)[plan.goal]}
                </small>
                <h2>{de ? 'Deine Vorlage ist eingerichtet.' : 'Your template is ready.'}</h2>
                <p>
                  {de
                    ? 'Passe die Seite an, verbinde deine Angebote und prüfe vor dem Veröffentlichen die Vorschau.'
                    : 'Customize your page, connect offers and review the preview before publishing.'}
                </p>
                <div className={styles.actions}>
                  <a className="btn primary" href="/seite">
                    {de ? 'Seite prüfen' : 'Review page'}
                  </a>
                  <a className="btn" href={nextStep[plan.goal]}>
                    {goalsText(de)[plan.goal]} ↗
                  </a>
                  {!desk.paid && (
                    <button className="btn" onClick={() => open({ kind: 'payout' })}>
                      {de ? 'Auszahlung einrichten' : 'Set up payouts'}
                    </button>
                  )}
                </div>
              </section>
            )}
            {!live && <Template current={plan} />}
            {!item ? (
              <section className={styles.card}>
                <h2>{de ? 'Vom Livestream zur eigenen Serie' : 'Turn a stream into a series'}</h2>
                <p>
                  {de
                    ? 'Wähle ein Format. Verbinde Schritte, Bilder, Abstimmungen und Angebote auf einer Seite. Die Folge kannst du auch ohne Stream veröffentlichen.'
                    : 'Choose a format. Combine steps, photos, votes and offers on one page, with or without a live stream.'}
                </p>
                <div className={styles.fields}>
                  {Object.entries(names).map(([key, f]) => (
                    <button
                      key={key}
                      aria-pressed={key === plan?.field}
                      onClick={() => edit({ initial: blank(key as Content['field']) })}
                    >
                      <b>{f.name}</b>
                      <small>{f.series} ↗</small>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <div className={styles.desk}>
                <nav className={styles.library} aria-label={de ? 'Folgen' : 'Episodes'}>
                  {desk.items.map((x) => (
                    <button
                      aria-pressed={item.id === x.id}
                      key={x.id}
                      disabled={busy}
                      onClick={() => {
                        select(x.id);
                        discount(0);
                        setError('');
                      }}
                    >
                      {x.content.cover && (
                        <img className={styles.thumb} src={mediaPath(x.content.cover)} alt="" />
                      )}
                      <span>
                        <small>
                          {x.live
                            ? '● LIVE'
                            : x.published
                              ? names[x.content.field].series
                              : de
                                ? 'Entwurf'
                                : 'Draft'}
                        </small>
                        <b>{x.content.title}</b>
                      </span>
                    </button>
                  ))}
                </nav>
                <div className={styles.stack}>
                  <section className={styles.card}>
                    <div className={styles.row}>
                      <small>
                        {names[item.content.field].name} / {names[item.content.field].series}
                      </small>
                      <small>
                        {item.live
                          ? '● LIVE'
                          : item.published
                            ? de
                              ? 'Öffentlich'
                              : 'Public'
                            : de
                              ? 'Entwurf'
                              : 'Draft'}
                      </small>
                    </div>
                    <h2>{item.content.title}</h2>
                    {item.sponsor && (
                      <strong>
                        {de ? 'Bezahlte Partnerschaft mit ' : 'Paid partnership with '}
                        <bdi>{item.sponsor}</bdi>
                      </strong>
                    )}
                    {item.published && (
                      <Copy
                        address={desk.url + '/serie/' + item.id}
                        label={de ? 'Link kopieren' : 'Copy link'}
                      />
                    )}
                    <div className={styles.actions}>
                      {item.published && (
                        <a
                          className="btn"
                          href={desk.url + '/serie/' + item.id}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {de ? 'Fan-Ansicht' : 'Fan view'} ↗
                        </a>
                      )}
                      {!item.live && (
                        <button
                          className="btn"
                          disabled={busy}
                          onClick={() => edit({ initial: item.content, prior: item })}
                        >
                          {de ? 'Bearbeiten' : 'Edit'}
                        </button>
                      )}
                      <button
                        className="btn quiet"
                        disabled={busy}
                        onClick={() =>
                          edit({
                            initial: { ...item.content, title: '', closed: false, replay: '', extra: null },
                          })
                        }
                      >
                        {de ? 'Als Vorlage nutzen' : 'Use as template'}
                      </button>
                      {!item.published && (
                        <button
                          className="btn quiet"
                          disabled={busy}
                          onClick={() => {
                            if (
                              confirm(
                                de
                                  ? 'Entwurf und Stimmen endgültig löschen?'
                                  : 'Permanently delete this draft and its votes?',
                              )
                            )
                              control('delete');
                          }}
                        >
                          {de ? 'Löschen' : 'Delete'}
                        </button>
                      )}
                    </div>
                    {!item.live && item.ended && (
                      <p>
                        {de
                          ? 'Hinterlege die Aufzeichnung unter „Bearbeiten“. Die Zeitmarken stammen aus der Live-Regie.'
                          : 'Add your replay under Edit. Timestamps come from your live session.'}
                      </p>
                    )}
                  </section>
                  {!item.ended && (
                    <section className={styles.card}>
                      <h2>{de ? 'Live-Regie' : 'Live controls'}</h2>
                      {!item.live ? (
                        <>
                          {!desk.stream ? (
                            <button className="btn" onClick={() => open({ kind: 'features' })}>
                              {de ? 'Stream-Werkzeuge aktivieren' : 'Enable stream tools'}
                            </button>
                          ) : !item.published ? (
                            <p>{de ? 'Veröffentliche zuerst die Folge.' : 'Publish this episode first.'}</p>
                          ) : live ? (
                            <button className="btn" onClick={() => select(live.id)}>
                              {de ? 'Zur laufenden Folge' : 'Go to live episode'}
                            </button>
                          ) : (
                            <>
                              <p>
                                {de
                                  ? 'Starte deinen Stream wie gewohnt. Starte hier gleichzeitig die Regie, damit die Zeitmarken zur Aufzeichnung passen.'
                                  : 'Start your broadcast as usual. Start this session at the same time to sync the replay timestamps.'}
                              </p>
                              <Rehearsal key={item.id} item={item} handle={desk.handle} />
                              <button
                                className="btn primary"
                                disabled={busy}
                                onClick={() => control('start')}
                              >
                                {de ? 'Live-Regie starten' : 'Start session'}
                              </button>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <div className={styles.stage}>
                            {signal?.offer ? (
                              <Banner signal={signal} />
                            ) : (
                              <small>
                                {de
                                  ? 'OBS ist transparent. Wähle ein Angebot.'
                                  : 'OBS is transparent. Select an offer.'}
                              </small>
                            )}
                          </div>
                          <div className={styles.columns}>
                            <label>
                              {de ? 'Einblendung in Minuten' : 'Minutes on screen'}
                              <select value={minutes} onChange={(e) => time(Number(e.target.value))}>
                                {[1, 3, 5, 10, 15, 30, 60, 120, 240].map((n) => (
                                  <option key={n}>{n}</option>
                                ))}
                              </select>
                            </label>
                            <label>
                              {de ? 'Temporärer Rabatt' : 'Temporary discount'}
                              <select value={percent} onChange={(e) => discount(Number(e.target.value))}>
                                {[0, 5, 10, 15, 20, 25, 30, 40, 50].map((n) => (
                                  <option key={n} value={n}>
                                    {n}%
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <small>
                            {de
                              ? 'Ein Rabatt gilt für alle auf der Seite und endet beim Ausblenden, Wechsel oder Ablauf. Bei Abos gilt er für die erste Monats- oder Jahreszahlung. Bei Waren können Mitgliedervorteile hinzukommen.'
                              : 'Discounts apply sitewide to this offer until hidden, replaced or expired. Subscriptions receive the discount on their first monthly or annual payment. Member benefits may also apply to goods.'}
                          </small>
                          {!desk.paid && (
                            <p>
                              {de
                                ? 'Richte für den Verkauf die Auszahlung ein.'
                                : 'Set up payouts to start selling.'}
                            </p>
                          )}
                          {desk.offers.length === 0 && (
                            <a href="/studio/angebote" target="_blank" rel="noreferrer">
                              {de ? 'Angebote einrichten' : 'Set up offers'} ↗
                            </a>
                          )}
                          {item.content.offers.length < 30 &&
                            desk.offers.some((o) => !item.content.offers.includes(o.id)) && (
                              <label>
                                {de
                                  ? 'Weiteres Angebot beim Einblenden zur Folge hinzufügen'
                                  : 'Add another offer to this episode when pinned'}
                                <select value={extraOffer} onChange={(e) => include(e.target.value)}>
                                  <option value="">—</option>
                                  {desk.offers
                                    .filter((o) => !item.content.offers.includes(o.id))
                                    .map((o) => (
                                      <option key={o.id} value={o.id}>
                                        {o.name}
                                      </option>
                                    ))}
                                </select>
                              </label>
                            )}
                          {desk.offers
                            .filter((o) => o.id === extraOffer || item.content.offers.includes(o.id))
                            .map((o) => (
                              <div className={styles.row} key={o.id}>
                                <div>
                                  <b>{o.name}</b>
                                  <br />
                                  <Price offer={o} />
                                </div>
                                <button
                                  className="btn primary"
                                  disabled={
                                    busy ||
                                    o.left === 0 ||
                                    o.restricted ||
                                    !desk.paid ||
                                    (!o.fixed && percent > 0)
                                  }
                                  onClick={() => {
                                    if (
                                      !percent ||
                                      confirm(
                                        (de
                                          ? 'Dieses Angebot für alle rabattieren? '
                                          : 'Discount this offer for everyone? ') +
                                          o.name +
                                          ' · ' +
                                          percent +
                                          '% · ' +
                                          minutes +
                                          ' min',
                                      )
                                    )
                                      control('pin', {
                                        offer: o.id,
                                        minutes,
                                        ...(percent && { discount: percent }),
                                      });
                                  }}
                                >
                                  {de ? 'Einblenden' : 'Pin'}
                                </button>
                              </div>
                            ))}
                          <div className={styles.actions}>
                            <button
                              className="btn"
                              disabled={busy || !item.activeUntil}
                              onClick={() => control('hide')}
                            >
                              {de ? 'Ausblenden' : 'Hide offer'}
                            </button>
                            <button
                              className="btn danger"
                              disabled={busy}
                              onClick={() => {
                                if (
                                  confirm(
                                    de
                                      ? 'Regie beenden und Zeitmarken sichern? Für einen neuen Stream legst du eine neue Folge an.'
                                      : 'End session and save timestamps? Each broadcast needs a new episode.',
                                  )
                                )
                                  control('end');
                              }}
                            >
                              {de ? 'Regie beenden' : 'End session'}
                            </button>
                          </div>
                        </>
                      )}
                    </section>
                  )}
                  {item.moments.length > 0 && (
                    <section className={styles.card}>
                      <h3>{de ? 'Zeitmarken' : 'Timestamps'}</h3>
                      {item.moments.map((m, i) => (
                        <div key={i}>
                          {clock(m.second)} · {desk.offers.find((o) => o.id === m.id)?.name ?? '—'}
                        </div>
                      ))}
                    </section>
                  )}
                  <Numbers item={item} desk={desk} />
                </div>
              </div>
            )}
            <CommunityConsole
              key={item?.id}
              desk={desk}
              item={item}
              origin={origin}
              busy={busy}
              send={(command) => void change('panel', command)}
            />
            <section className={styles.card}>
              <h3>OBS / Streamlabs</h3>
              <p>
                {de
                  ? 'Als Browserquelle einfügen, 960 × 260 Pixel. Beim Einblenden erscheinen Produkt, Preis, Restzeit und QR-Code. Die Adresse bleibt für jede Folge gleich.'
                  : 'Add a browser source at 960 × 260 pixels. Pin an offer to show its price, timer and QR code. The address works across episodes.'}
              </p>
              <Copy address={obs} label={de ? 'Quelle kopieren' : 'Copy source'} />
              <div className={styles.actions}>
                <a href="/hilfe/artikel/live-shopping" target="_blank" rel="noopener noreferrer">
                  {de ? 'Anleitung für OBS und Live Shopping' : 'OBS and live shopping guide'} ↗
                </a>
                <a href="/studio/erweiterungen">{de ? 'Community-Ziele' : 'Community goals'} ↗</a>
                <a href="/studio/kanaele">Twitch · Kick · YouTube ↗</a>
                <a href="/studio/stream-alerts">Stream Alerts ↗</a>
              </div>
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}
