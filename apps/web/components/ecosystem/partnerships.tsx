'use client';
import { DesktopTransfer } from './desktop-transfer';
import { useEffect, useRef, useState, useTransition } from 'react';
import { EpisodePartner } from './episode-partner';
import { SponsorCenter } from './sponsor-center';
import { sponsorCopy } from '@/lib/sponsor-copy';
import { useLocale } from '../i18n';
import { useRouter } from 'next/navigation';
import { CREATOR_TYPES, CURRENCIES } from '@aera/core/onboarding';
import { sponsoringUrl } from '@aera/core/page';
import {
  brandUrl,
  canChoose,
  canDiscuss,
  listing,
  marketDate,
  type CampaignDetail,
  type CampaignRow,
  type MarketAction,
  type Workspace,
  type Proposal,
} from '@aera/core/market';
import { api, ApiError } from '@/lib/api';
import { priceText, formatPrice } from '@/lib/money';
import { sponsorPrice, type campaignInputs } from '@/lib/sponsoring';
import { useHydrated } from '../use-hydrated';
import { BriefDetails, desk, Facts, openDesk, Status, when } from './market-shared';
import s from './ecosystem.module.css';
import m from './market.module.css';

type Props = {
  imported?: ReturnType<typeof campaignInputs> | null;
  activity: import('@aera/core/market').MarketActivity | null;
  de: boolean;
  types: Record<string, string>;
  origin: string;
  data: CampaignDetail | null;
  list: Workspace | null;
  tab: 'brand' | 'creator' | 'review';
  page: number;
  thread?: string;
};
type Controls = { de: boolean; busy: boolean; run: (input: MarketAction) => Promise<void> };
const errors: Record<string, [string, string]> = {
  placement_changed: [
    'Die Folge oder der Auftrag hat sich geändert. Bitte aktualisiere die Ansicht.',
    'The episode or order has changed. Refresh this page.',
  ],
  category_reserved: [
    'Für diesen Creator ist die Branche in diesem Zeitraum bereits reserviert.',
    'This creator has an overlapping category reservation.',
  ],
  terms_required: ['Bestätige die Bedingungen der Kampagne.', 'Please accept the campaign terms.'],
  insufficient_budget: ['Das verbleibende Budget reicht nicht aus.', 'Not enough budget remaining.'],
  already_applied: ['Du hast dich bereits beworben.', 'You already applied.'],
  account_ineligible: [
    'Bestätige dein Konto. Minderjährige und zur Löschung vorgemerkte Konten können nicht teilnehmen.',
    'Confirm your account. Minors and accounts pending deletion cannot participate.',
  ],
  offer_changed: [
    'Das Paket hat sich geändert oder ist nicht mehr verfügbar.',
    'The package has changed or is no longer available.',
  ],
  pending_orders: [
    'Es gibt noch ausgewählte Bewerbungen oder offene Aufträge. Schliesse sie zuerst ab.',
    'Resolve active selections and orders before archiving.',
  ],
  invalid_deadline: [
    'Die Frist muss innerhalb der nächsten 366 Tage liegen.',
    'The deadline must be within the next 366 days.',
  ],
  revision_changed: [
    'Der Stand hat sich geändert. Lade die Seite neu.',
    'Things have changed. Reload this page.',
  ],
  invalid_input: ['Prüfe die Angaben und die Textlängen.', 'Check your inputs and text lengths.'],
  market_limit: ['Das Limit für diese Aktion ist erreicht.', 'You reached the limit for this action.'],
  unauthorized: ['Bitte melde dich erneut an.', 'Please sign in again.'],
  rate_limited: ['Bitte warte eine Minute.', 'Please wait a minute.'],
  offline: ['Keine Verbindung. Bitte erneut versuchen.', 'Connection lost. Please retry.'],
};
const studio = '/studio/erweiterungen?bereich=sponsoring';

export function Partnerships({
  imported,
  activity,
  de,
  types,
  origin,
  data,
  list,
  tab,
  page,
  thread,
}: Props) {
  const ready = useHydrated();
  const t = sponsorCopy(useLocale());
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sending, setSending] = useState(false);
  const [error, fail] = useState('');
  const [notice, say] = useState('');
  useEffect(() => {
    if (!notice) return;
    const clear = window.setTimeout(() => say(''), 2800);
    return () => window.clearTimeout(clear);
  }, [notice]);
  const feedback = useRef<HTMLDivElement>(null);
  const busy = !ready || pending || sending;
  const portal = sponsoringUrl(origin);
  const board = brandUrl(portal).href;
  const run = async (input: MarketAction) => {
    if (busy) return;
    setSending(true);
    fail('');
    say('');
    try {
      const { id } = await api<{ id: string }>('POST', '/sponsoring/manage', input);
      if (input.action === 'save' || input.action === 'delete' || input.action === 'archive') {
        window.location.assign(input.action === 'save' ? openDesk(id) : desk);
        return;
      }
      say(
        input.action === 'report'
          ? de
            ? 'Deine Meldung wird geprüft.'
            : 'Your report was submitted.'
          : de
            ? 'Gespeichert.'
            : 'Saved.',
      );
      start(() => router.refresh());
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      fail(
        errors[code]?.[de ? 0 : 1] ??
          (de
            ? 'Aktion nicht möglich. Bitte lade die Seite neu und prüfe den aktuellen Stand.'
            : 'Action unavailable. Reload and check the current status.'),
      );
      requestAnimationFrame(() => feedback.current?.focus());
    } finally {
      setSending(false);
    }
  };
  const controls = { de, busy, run };
  const pageUrl = (n: number) => desk + '?tab=' + tab + '&seite=' + n;
  return (
    <div className={s.stack + ' ' + m.work}>
      <div className={m.feedback} tabIndex={-1} ref={feedback}>
        {error ? (
          <p role="alert">
            {error} <a href="">{de ? 'Neu laden' : 'Reload'}</a>
          </p>
        ) : (
          <span role="status">{pending || sending ? (de ? 'Wird gespeichert …' : 'Saving …') : notice}</span>
        )}
      </div>
      {list ? (
        <>
          <div className={s.row}>
            <nav aria-label={de ? 'Bereich' : 'Section'} className={m.tabs}>
              <a aria-current={tab === 'brand' ? 'page' : undefined} href={desk}>
                {de ? 'Meine Kampagnen' : 'My campaigns'}{' '}
                {activity?.brand && <span className={m.new}>{de ? 'Neu' : 'New'}</span>}
              </a>
              <a aria-current={tab === 'creator' ? 'page' : undefined} href={desk + '?tab=creator'}>
                {de ? 'Meine Bewerbungen' : 'My applications'}{' '}
                {activity?.creator && <span className={m.new}>{de ? 'Neu' : 'New'}</span>}
              </a>
              <a href={desk + '?planung=1'}>{t('plan')}</a>
              {list.staff && (
                <a aria-current={tab === 'review' ? 'page' : undefined} href={desk + '?tab=review'}>
                  {de ? 'Meldungen' : 'Reports'}
                </a>
              )}
            </nav>
            {tab === 'brand' && (
              <a className="btn primary" href={desk + '?neu=1'}>
                + {de ? 'Kampagne erstellen' : 'Create campaign'}
              </a>
            )}
            {tab === 'creator' && (
              <a className="btn primary" href={board}>
                {de ? 'Kampagnen finden' : 'Find campaigns'} ↗
              </a>
            )}
          </div>
          {!list.items.length && !list.reports.length && (
            <div className={s.box}>
              <h2>
                {tab === 'review'
                  ? de
                    ? 'Keine offenen Meldungen'
                    : 'No pending reports'
                  : tab === 'brand'
                    ? de
                      ? 'Noch keine Kampagnen'
                      : 'No campaigns yet'
                    : de
                      ? 'Noch keine Bewerbungen'
                      : 'No applications yet'}
              </h2>
              {tab === 'brand' && (
                <p>
                  {de
                    ? 'Schreibe ein Briefing und lege dein Budget fest. Nach der Veröffentlichung kannst du Vorschläge vergleichen, Rückfragen stellen und passende Pakete buchen.'
                    : 'Write a brief and set your budget. Once published you can compare pitches, ask questions and book packages.'}
                </p>
              )}
              {tab === 'creator' && (
                <>
                  <p>
                    {de
                      ? 'Bewirb dich mit einem öffentlichen Paket. Hier findest du später deine Bewerbungen, Rückfragen und Zusagen.'
                      : 'Use a public package to apply. Your applications, messages and selections will appear here.'}
                  </p>
                  <a href={list.creator ? studio : '/studio'}>{de ? 'Zum Studio' : 'Open studio'} →</a>
                </>
              )}
            </div>
          )}
          {list.items.map(({ row, state, updated, unread }) => (
            <a key={row.id} className={m.item} href={openDesk(row.id)}>
              <div>
                <small>
                  {row.brand} · {types[row.field]}
                </small>
                <strong>
                  {row.title} {unread && <span className={m.new}>{de ? 'Neu' : 'New'}</span>}
                </strong>
                <small>
                  {de ? 'Aktualisiert' : 'Updated'} · {when(updated, de)}
                </small>
              </div>
              <div>
                {row.count !== undefined ? (
                  <span>
                    {de ? 'Bewerbungen' : 'Applications'} · {row.count}
                  </span>
                ) : (
                  <span>
                    {de ? 'Frist' : 'Deadline'} · {when(row.deadline, de)}
                  </span>
                )}
                <Status de={de} value={tab === 'creator' && state === 'open' ? 'pending' : state} />
              </div>
              <b aria-hidden="true">→</b>
            </a>
          ))}
          {list.reports.map(({ row, reasons }) => (
            <section key={row.id} className={s.box}>
              <h2>
                {row.brand} · {row.title}
              </h2>
              <Facts row={row} de={de} />
              <BriefDetails row={row} de={de} />
              <h3>{de ? 'Meldungen' : 'Reports'}</h3>
              {reasons.map((reason, i) => (
                <p key={i}>{reason}</p>
              ))}
              <div className={s.actions}>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => run({ action: 'clear', campaign: row.id, revision: row.revision })}
                >
                  {de ? 'Meldungen schliessen' : 'Dismiss reports'}
                </button>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        de
                          ? 'Kampagne ausblenden und offene Bewerbungen ablehnen?'
                          : 'Hide campaign and decline pending applications?',
                      )
                    )
                      void run({ action: 'hide', campaign: row.id, revision: row.revision });
                  }}
                >
                  {de ? 'Ausblenden' : 'Hide'}
                </button>
              </div>
            </section>
          ))}
          {(page > 1 || list.more) && (
            <div className={s.actions}>
              {page > 1 && (
                <a className="btn" href={pageUrl(page - 1)}>
                  {de ? 'Zurück' : 'Previous'}
                </a>
              )}
              {list.more && (
                <a className="btn" href={pageUrl(page + 1)}>
                  {de ? 'Weiter' : 'Next'}
                </a>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className={s.row}>
            <a href={desk + (data && !data.owner ? '?tab=creator' : '')}>
              ←{' '}
              {data && !data.owner
                ? de
                  ? 'Meine Bewerbungen'
                  : 'My applications'
                : de
                  ? 'Meine Kampagnen'
                  : 'My campaigns'}
            </a>
            {data?.row.state === 'open' && (
              <a href={brandUrl(portal, data.row.id).href}>
                {de ? 'Öffentliches Briefing' : 'Public brief'} ↗
              </a>
            )}
          </div>
          {!data ? (
            <Editor {...controls} types={types} imported={imported} />
          ) : (
            <Manage {...controls} data={data} types={types} thread={thread} origin={origin} />
          )}
        </>
      )}
    </div>
  );
}

function Editor({
  de,
  types,
  run,
  busy,
  row,
  imported,
}: { imported?: Props['imported']; types: Props['types']; row?: CampaignRow } & Controls) {
  const [error, fail] = useState('');
  const initial = row ?? imported;
  return (
    <form
      className={s.box}
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const parsed = listing.safeParse({
          ...Object.fromEntries(values),
          months: Number(values.get('months')),
          exclusive: values.has('exclusive'),
          destination: String(values.get('destination') ?? '').trim() || null,
          budget: sponsorPrice(String(values.get('budget'))),
        });
        if (!parsed.success) {
          if (parsed.error.issues.some((i) => i.path[0] === 'destination')) {
            fail(
              de
                ? 'Gib einen öffentlichen HTTPS-Link ohne Anmeldedaten ein.'
                : 'Enter a public HTTPS link without credentials.',
            );
            return;
          }
          fail(
            de
              ? 'Prüfe die Textlängen und gib ein Budget zwischen 0.01 und 999999.99 ein.'
              : 'Check the text lengths and enter a budget from 0.01 to 999999.99.',
          );
          return;
        }
        fail('');
        void run({
          action: 'save',
          prior: row ? { id: row.id, revision: row.revision } : null,
          data: parsed.data,
        });
      }}
    >
      <h2>{row ? (de ? 'Entwurf bearbeiten' : 'Edit draft') : de ? 'Neue Kampagne' : 'New campaign'}</h2>
      <p>
        {de
          ? 'Deine Angaben bleiben bis zur Veröffentlichung privat. Lass persönliche Kontaktdaten aus dem Briefing weg.'
          : 'Your brief stays private until you publish. Leave personal contact details out.'}
      </p>
      {imported !== undefined && (
        <p role="status">
          {imported
            ? de
              ? 'Briefing übernommen. Prüfe alle Angaben und ergänze den Titel und die Bewerbungsfrist.'
              : 'Brief imported. Review all fields and add a title and application deadline.'
            : de
              ? 'Dieser Import ist abgelaufen oder in einem anderen Browser. Öffne das Briefing erneut.'
              : 'This import has expired or belongs to another browser. Reopen your brief.'}
        </p>
      )}
      <div className={m.pair}>
        <label className={s.field}>
          {de ? 'Markenname' : 'Brand name'}
          <input name="brand" minLength={2} maxLength={80} defaultValue={initial?.brand} required />
        </label>
        <label className={s.field}>
          {de ? 'Branche' : 'Category'}
          <select name="field" defaultValue={initial?.field ?? ''} required>
            <option value="" disabled>
              {de ? 'Bitte wählen' : 'Select'}
            </option>
            {CREATOR_TYPES.map((x) => (
              <option value={x} key={x}>
                {types[x]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={s.field}>
        {de ? 'Kampagnentitel' : 'Campaign title'}
        <input
          name="title"
          required
          minLength={2}
          maxLength={100}
          defaultValue={row?.title}
          placeholder={de ? 'z. B. Drei Wanderrouten im Tessin' : 'e.g. Three hikes in Ticino'}
        />
      </label>
      <label className={s.field}>
        {de ? 'Ziel und Zielgruppe' : 'Goal and audience'}
        <textarea
          name="brief"
          required
          minLength={20}
          maxLength={1600}
          rows={4}
          defaultValue={initial?.brief}
          placeholder={
            de
              ? 'Wen möchtest du erreichen und was soll die Kampagne bewirken? Mindestens 20 Zeichen.'
              : 'Who do you want to reach and why? At least 20 characters.'
          }
        />
      </label>
      <label className={s.field}>
        {de ? 'Inhalte und Termine' : 'Deliverables and dates'}
        <textarea
          name="deliverables"
          required
          minLength={5}
          maxLength={650}
          rows={3}
          defaultValue={initial?.deliverables}
          placeholder={
            de
              ? 'Format, Kanal, Anzahl, Veröffentlichungszeitraum und Freigaben'
              : 'Format, channel, quantity, publishing window and approvals'
          }
        />
      </label>
      <label className={s.field}>
        {de ? 'Nutzungsrechte' : 'Usage rights'}
        <textarea
          name="rights"
          required
          minLength={3}
          maxLength={450}
          rows={2}
          defaultValue={initial?.rights}
          placeholder={
            de
              ? 'Wo und wie lange möchtest du die Inhalte nutzen?'
              : 'Where and for how long will you use the content?'
          }
        />
      </label>
      <div className={m.pair}>
        <div className={m.money}>
          <label className={s.field}>
            {de ? 'Gesamtbudget' : 'Total budget'}
            <input
              name="budget"
              required
              maxLength={16}
              inputMode="decimal"
              defaultValue={initial?.budget ? priceText(initial.budget) : ''}
              placeholder="1500.00"
            />
          </label>
          <label className={s.field}>
            {de ? 'Währung' : 'Currency'}
            <select name="currency" defaultValue={initial?.currency ?? 'CHF'}>
              {CURRENCIES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <label className={s.field}>
          {de ? 'Bewerbungsfrist (UTC)' : 'Deadline (UTC)'}
          <input
            name="deadline"
            type="date"
            required
            min={marketDate()}
            max={marketDate(new Date(Date.now() + 366 * 86400000))}
            defaultValue={row?.deadline}
          />
        </label>
      </div>
      <div className={m.pair}>
        <label className={s.field}>
          {de ? 'Laufzeit ab Auswahl' : 'Term from selection'}
          <select name="months" defaultValue={row?.months ?? 1}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i === 0
                  ? de
                    ? 'Einmalig · 1 Monat'
                    : 'One-off · 1 month'
                  : i + 1 + (de ? ' Monate' : ' months')}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          {de ? 'Öffentlicher Markenlink (optional)' : 'Public brand link (optional)'}
          <input
            type="url"
            name="destination"
            maxLength={500}
            placeholder="https://…"
            defaultValue={row?.destination ?? ''}
          />
        </label>
      </div>
      <label className={s.check}>
        <input name="exclusive" type="checkbox" defaultChecked={row?.exclusive} />
        {de ? 'Branchenexklusivität für die Laufzeit' : 'Category exclusivity for the full term'}
      </label>
      <small>
        {de
          ? 'Die Auswahl reserviert den Paketpreis für jeden Monat. Jeden Auftrag buchst und bezahlst du einzeln. Exklusivität sperrt parallele Auswahlen derselben Branche im Ovateo-Marktplatz ab Auswahl. Der Markenlink erscheint im Briefing und in der freigegebenen Folge.'
          : 'Selection reserves the package price for each month. Book and pay separately each month. Exclusivity blocks overlapping selections in this category on the Ovateo marketplace from selection. The brand link appears in the brief and in the approved episode.'}
      </small>
      <DesktopTransfer de={de} newCampaign={!row} />
      {error && <p role="alert">{error}</p>}
      <div>
        <button className="btn primary" disabled={busy}>
          {de ? 'Entwurf speichern' : 'Save draft'} →
        </button>
      </div>
    </form>
  );
}

type Management = Controls & { data: CampaignDetail; types: Props['types']; thread?: string; origin: string };
function Manage(props: Management) {
  const { de, run, busy, data, types, origin, thread } = props;
  const { row, owner, proposals } = data;
  const who = { campaign: row.id, revision: row.revision };
  const [filter, show] = useState('');
  const [low, sort] = useState(false);
  const [copied, copy] = useState('');

  const link = brandUrl(sponsoringUrl(origin), row.id).href;
  const results = proposals.filter((p) => !filter || filter === p.state);
  if (low) results.sort((a, b) => a.amount - b.amount);
  const chosen = proposals.find((p) => p.id === thread);
  return (
    <>
      <article className={s.box}>
        <div className={s.row}>
          <span className={m.kicker}>
            {row.brand} · {types[row.field]}
          </span>
          <Status value={row.state} de={de} />
        </div>
        <h2>{row.title}</h2>
        <Facts row={row} de={de} />
        {owner && row.available < row.budget && (
          <div className={m.bar}>
            <progress
              max={row.budget}
              value={row.budget - row.available}
              aria-label={de ? 'Verplantes Budget' : 'Allocated budget'}
            />
            <small>
              {formatPrice(row.budget - row.available, row.currency)}{' '}
              {de ? 'durch Auswahl und Buchungen verplant' : 'allocated to selections and bookings'}
            </small>
          </div>
        )}
        {owner && proposals.length > 0 && <Dashboard data={data} de={de} />}
        <details open={!owner || row.state === 'draft'} className={m.more}>
          <summary>{de ? 'Briefing' : 'Campaign brief'}</summary>
          <BriefDetails de={de} row={row} />
        </details>
        {owner && row.state === 'draft' && (
          <form
            className={s.stack}
            onSubmit={(e) => {
              e.preventDefault();
              void run({ ...who, action: 'publish', authorized: true });
            }}
          >
            <label className={m.check}>
              <input type="checkbox" required />
              {de
                ? 'Ich darf diese Marke vertreten. Briefing und verfügbare Mittel werden öffentlich. Nach dem Veröffentlichen kann ich die Bedingungen nur durch eine neue Ausschreibung ändern.'
                : 'I am authorised to represent this brand. The brief and available budget will be public. Published terms can only be changed by posting a new campaign.'}
            </label>
            <div className={s.actions}>
              <button className="btn primary" disabled={busy}>
                {de ? 'Kampagne veröffentlichen' : 'Publish campaign'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  if (confirm(de ? 'Diesen Entwurf löschen?' : 'Delete this draft?'))
                    void run({ ...who, action: 'delete' });
                }}
              >
                {de ? 'Entwurf löschen' : 'Delete draft'}
              </button>
            </div>
          </form>
        )}
        {owner && row.state === 'open' && (
          <>
            <div className={s.actions}>
              <button
                className="btn"
                disabled={busy}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    copy(de ? 'Link kopiert.' : 'Link copied.');
                  } catch {
                    copy(link);
                  }
                }}
              >
                {de ? 'Link kopieren' : 'Copy link'}
              </button>
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      de
                        ? 'Keine neuen Bewerbungen mehr zulassen? Bestehende Vorschläge kannst du weiterhin prüfen.'
                        : 'Stop accepting new applications? You can still review existing ones.',
                    )
                  )
                    void run({ ...who, action: 'close' });
                }}
              >
                {de ? 'Bewerbungsphase beenden' : 'Close applications'}
              </button>
            </div>
            {copied && <small role="status">{copied}</small>}
          </>
        )}
        {owner && ['closed', 'expired'].includes(row.state) && (
          <div>
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    de
                      ? 'Kampagne archivieren und unbeantwortete Bewerbungen ablehnen?'
                      : 'Archive this campaign and decline remaining applications?',
                  )
                )
                  void run({ ...who, action: 'archive' });
              }}
            >
              {de ? 'Kampagne archivieren' : 'Archive campaign'}
            </button>
          </div>
        )}
      </article>
      <SponsorCenter data={data} disabled={busy} />
      {row.state === 'draft' && owner && <Editor {...props} row={row} />}
      {!owner && !proposals.length && <Apply {...props} />}
      {owner && row.state !== 'draft' && (
        <>
          <div className={s.row}>
            <h2>
              {de ? 'Bewerbungen' : 'Applications'} · {proposals.length}
            </h2>
            {proposals.length > 0 && (
              <div className={s.actions}>
                <label className={s.field}>
                  {de ? 'Status' : 'Status'}
                  <select value={filter} onChange={(e) => show(e.target.value)}>
                    <option value="">{de ? 'Alle' : 'All'}</option>
                    <option value="submitted">{de ? 'Eingereicht' : 'Submitted'}</option>
                    <option value="shortlisted">{de ? 'Engere Auswahl' : 'Shortlisted'}</option>
                    <option value="selected">{de ? 'Ausgewählt' : 'Selected'}</option>
                    <option value="ordered">{de ? 'Gebucht' : 'Booked'}</option>
                    <option value="withdrawn">{de ? 'Zurückgezogen' : 'Withdrawn'}</option>
                    <option value="declined">{de ? 'Abgelehnt' : 'Declined'}</option>
                  </select>
                </label>
                <label className={m.check}>
                  <input type="checkbox" checked={low} onChange={(e) => sort(e.target.checked)} />
                  {de ? 'Günstigste zuerst' : 'Lowest price first'}
                </label>
              </div>
            )}
          </div>
          {!results.length && (
            <p>
              {proposals.length
                ? de
                  ? 'Keine Treffer in dieser Auswahl.'
                  : 'No results for this filter.'
                : de
                  ? 'Hier erscheinen eingehende Bewerbungen mit Paketpreis, Lieferfrist und Idee.'
                  : 'Applications will appear here with price, delivery time and pitch.'}
            </p>
          )}
        </>
      )}
      {chosen && owner && (
        <div id="dialog" className={s.stack}>
          <a href={openDesk(row.id)}>{de ? '← Alle Bewerbungen' : '← All applications'}</a>
          <Review {...props} p={chosen} expanded={true} />
        </div>
      )}
      {(owner ? results.filter((p) => p.id !== chosen?.id) : proposals).map((p) => (
        <Review key={p.id} p={p} expanded={!owner} {...props} />
      ))}
      {!owner && row.state === 'open' && (
        <details className={m.more} id="melden">
          <summary>{de ? 'Kampagne melden' : 'Report campaign'}</summary>
          {data.reported ? (
            <p>{de ? 'Du hast diese Kampagne gemeldet.' : 'You reported this campaign.'}</p>
          ) : (
            <form
              className={s.box}
              onSubmit={(e) => {
                e.preventDefault();
                void run({
                  campaign: row.id,
                  action: 'report',
                  reason: String(new FormData(e.currentTarget).get('reason')),
                });
              }}
            >
              <label className={s.field}>
                {de ? 'Grund für die Moderation' : 'Reason for moderation'}
                <textarea name="reason" minLength={8} maxLength={500} required />
              </label>
              <button disabled={busy} className="btn">
                {de ? 'Meldung senden' : 'Send report'}
              </button>
            </form>
          )}
        </details>
      )}
    </>
  );
}

function Dashboard({ data, de }: { data: CampaignDetail; de: boolean }) {
  const { row, proposals, results } = data;
  const orders = proposals.flatMap((p) => (p.order ? [p.order, ...p.followups] : []));
  const next = proposals.filter((p) => p.bookable);
  return (
    <section className={s.stack}>
      <h3>{de ? 'Kampagnenübersicht' : 'Campaign overview'}</h3>
      <dl className={m.facts}>
        <div>
          <dt>{de ? 'Zur Prüfung' : 'For review'}</dt>
          <dd>{proposals.filter((p) => canChoose(p.state)).length}</dd>
        </div>
        <div>
          <dt>{de ? 'Aufträge geliefert' : 'Orders delivered'}</dt>
          <dd>
            {orders.filter((o) => o.state === 'delivered').length} / {orders.length}
          </dd>
        </div>
        <div>
          <dt>{de ? 'Gebucht und bezahlt' : 'Booked and paid'}</dt>
          <dd>{formatPrice(data.paid ?? 0, row.currency)}</dd>
        </div>
      </dl>
      {results && results.episodes > 0 && (
        <p>
          {de ? 'Freigegebene Folgen' : 'Approved episodes'} · {results.episodes} · {results.impressions}{' '}
          {de ? 'Einblendungen' : 'impressions'}{' '}
          {row.destination && (
            <>
              · {results.clicks} {de ? 'Klicks' : 'clicks'}
            </>
          )}
        </p>
      )}
      {next.map((p) => (
        <a key={p.id} href={openDesk(row.id, p.id)}>
          @{p.handle} · {de ? 'Monat buchen oder zuordnen' : 'Book or link month'}{' '}
          {p.order ? 2 + p.followups.length : 1}/{row.months} →
        </a>
      ))}
    </section>
  );
}

function Apply({ de, data, run, busy }: Management) {
  const { row, offers, canApply, creator } = data;
  const [selected, pick] = useState(offers[0]?.package_id);
  const offer = offers.find((o) => o.package_id === selected) ?? offers[0];
  if (!offer || !canApply)
    return (
      <section className={s.box}>
        <h2>{de ? 'Bewerbung vorbereiten' : 'Prepare your application'}</h2>
        <p>
          {de
            ? 'Du brauchst eine veröffentlichte Creator-Seite und ein buchbares Paket im öffentlichen Media-Kit. Der Preis muss ins freie Budget passen.'
            : 'You need a published creator page and a bookable package in your public media kit. The price must fit the remaining budget.'}{' '}
          {formatPrice(row.available, row.currency)}
        </p>
        <div>
          <a className="btn" href={creator ? studio : '/studio'}>
            {de ? 'Zum Studio' : 'Go to studio'} ↗
          </a>
        </div>
      </section>
    );
  return (
    <form
      className={s.box}
      onSubmit={(event) => {
        event.preventDefault();
        void run({
          action: 'apply',
          campaign: row.id,
          ...offer,
          ...(new FormData(event.currentTarget).has('accept_terms') && { accept_terms: true as const }),
          pitch: String(new FormData(event.currentTarget).get('pitch')),
        });
      }}
    >
      <h2>{de ? 'Deine Bewerbung' : 'Your application'}</h2>
      <label className={s.field}>
        {de ? 'Paket aus deinem Media-Kit' : 'Package from your media kit'}
        <select value={offer.package_id} onChange={(e) => pick(e.target.value)}>
          {offers.map((p) => (
            <option key={p.package_id} value={p.package_id}>
              {p.package_title} · {formatPrice(p.amount, row.currency)} · {p.days} {de ? 'Tage' : 'days'}
            </option>
          ))}
        </select>
      </label>
      <label className={s.field}>
        {de ? 'Deine Idee' : 'Your pitch'}
        <textarea
          name="pitch"
          required
          rows={5}
          minLength={20}
          maxLength={1200}
          placeholder={
            de
              ? 'Wie setzt du das Briefing für dein Publikum um? Mindestens 20 Zeichen.'
              : 'How would you interpret this brief for your audience? At least 20 characters.'
          }
        />
      </label>
      {(row.months > 1 || row.exclusive || row.destination) && (
        <label className={s.check}>
          <input type="checkbox" name="accept_terms" required />
          {de
            ? 'Ich akzeptiere die angezeigten Kampagnenbedingungen.'
            : 'I accept the campaign terms shown above.'}{' '}
          {row.months} × {formatPrice(offer.amount, row.currency)} ={' '}
          {formatPrice(offer.amount * row.months, row.currency)}
        </label>
      )}
      <small>
        {de
          ? 'Die Marke erhält deinen Profilnamen, dein Paket und deine Idee. Du kannst dich einmal bewerben. Eine Auswahl ist noch keine bezahlte Buchung.'
          : 'The brand will see your profile name, package and pitch. Apply once per campaign. Selection does not confirm a paid order.'}
      </small>
      <div>
        <button className="btn primary" disabled={busy}>
          {de ? 'Bewerbung senden' : 'Send application'} →
        </button>
      </div>
    </form>
  );
}

function Review({
  p,
  data,
  de,
  origin,
  busy,
  run,
  expanded,
}: Management & { p: Proposal; expanded: boolean }) {
  const { owner, row } = data;
  const t = sponsorCopy(useLocale());
  const writable = !['hidden', 'archived'].includes(row.state);
  const pair = { campaign: row.id, proposal: p.id, revision: p.revision };
  const selected = p.state === 'selected';
  const review = canChoose(p.state);
  const total = p.amount * row.months;
  const enough = total <= row.available;
  return (
    <section className={s.box + ' ' + (expanded ? m.focus : '')}>
      <div className={s.row}>
        <h3>{owner ? p.name : de ? 'Meine Bewerbung' : 'My application'}</h3>
        <Status de={de} value={p.order ? (p.order.state === 'open' ? 'pending' : p.order.state) : p.state} />
      </div>
      <div className={s.row}>
        {p.current ? (
          <a href={sponsoringUrl(origin, p.handle)} target="_blank" rel="noopener noreferrer">
            @{p.handle} · Media-Kit ↗
          </a>
        ) : (
          <span>@{p.handle}</span>
        )}
        <small>{when(p.created, de)}</small>
      </div>
      {p.unread && (
        <div className={s.row}>
          <span className={m.new}>{de ? 'Neu' : 'New'}</span>
          {(!owner || expanded || !p.noteCount) && (
            <button
              disabled={busy}
              type="button"
              className="btn small"
              onClick={() => run({ ...pair, action: 'read' })}
            >
              {de ? 'Als gelesen markieren' : 'Mark as read'}
            </button>
          )}
        </div>
      )}
      <div className={m.terms}>
        <div>
          <strong>{p.package_title}</strong>
          <small>
            {de ? 'Lieferfrist in Tagen' : 'Delivery in days'} · {p.days}
          </small>
        </div>
        <b>
          {row.months > 1 && (
            <>
              {row.months} × {formatPrice(p.amount, row.currency)} ={' '}
            </>
          )}
          {formatPrice(total, row.currency)}
        </b>
      </div>
      <p className={s.copy}>{p.pitch}</p>
      {writable && (review || selected) && !p.current && (
        <p>
          {de
            ? 'Das Angebot wurde geändert oder ist nicht mehr buchbar. Die bisherige Auswahl behält den ursprünglichen Preis im Plan.'
            : 'The offer changed or is no longer bookable. The original amount stays allocated for existing selections.'}
        </p>
      )}
      {writable && owner && review && !enough && (
        <p>
          {de
            ? 'Für diese Bewerbung reicht das freie Budget nicht aus.'
            : 'The remaining budget is too low for this application.'}
        </p>
      )}
      {writable && (
        <div className={s.actions}>
          {owner && p.state === 'submitted' && (
            <button disabled={busy} className="btn" onClick={() => run({ ...pair, action: 'shortlist' })}>
              {de ? 'In die engere Auswahl' : 'Shortlist'}
            </button>
          )}
          {owner && review && p.current && enough && (
            <button
              disabled={busy}
              className="btn primary"
              onClick={() => {
                if (
                  confirm(
                    (de
                      ? 'Im Kampagnenbudget reservieren? Es wird noch nichts gebucht. '
                      : 'Reserve in this campaign budget? No order will be placed. ') +
                      formatPrice(total, row.currency),
                  )
                )
                  void run({ ...pair, action: 'select' });
              }}
            >
              {de ? 'Auswählen' : 'Select'}
            </button>
          )}
          {owner && (review || selected) && (
            <button
              disabled={busy}
              className="btn"
              onClick={() => {
                if (
                  confirm(
                    de
                      ? 'Bewerbung endgültig ablehnen? Bereits bezahlte Aufträge bleiben bestehen.'
                      : 'Decline permanently? Paid orders remain active.',
                  )
                )
                  void run({ ...pair, action: 'decline' });
              }}
            >
              {de ? 'Ablehnen' : 'Decline'}
            </button>
          )}
          {!owner && (review || selected) && (
            <button
              disabled={busy}
              className="btn"
              onClick={() => {
                if (
                  confirm(
                    de
                      ? 'Bewerbung endgültig zurückziehen? Bezahlte Aufträge bleiben bestehen.'
                      : 'Withdraw permanently? Paid orders remain active.',
                  )
                )
                  void run({ ...pair, action: 'withdraw' });
              }}
            >
              {de ? 'Zurückziehen' : 'Withdraw'}
            </button>
          )}
        </div>
      )}
      {p.order && (
        <div className={s.stack}>
          {p.order.due && ['open', 'accepted', 'delivering'].includes(p.order.state) && (
            <p>
              {de ? 'Lieferung bis' : 'Due by'} {when(p.order.due, de)}
            </p>
          )}
          <div>
            <a className="btn primary" href={(owner ? '/anfragen/' : '/studio/anfragen/') + p.order.id}>
              {de ? 'Auftrag öffnen' : 'View order'} ↗
            </a>
          </div>
        </div>
      )}
      {p.followups.map((order) => (
        <div className={s.row} key={order.id}>
          <a href={(owner ? '/anfragen/' : '/studio/anfragen/') + order.id}>
            {de ? 'Auftrag Monat' : 'Order for month'} {order.period} ↗
          </a>
          <Status de={de} value={order.state === 'open' ? 'pending' : order.state} />
          {order.due && ['open', 'accepted', 'delivering'].includes(order.state) && (
            <small>
              {de ? 'Lieferung bis' : 'Due by'} {when(order.due, de)}
            </small>
          )}
        </div>
      ))}
      {writable && p.order && p.next_period && (
        <p>
          {de ? 'Nächste Einzelbuchung ab' : 'Next separate booking from'} {when(p.next_period, de)} ·{' '}
          {de ? 'Monat' : 'Month'} {2 + p.followups.length}/{row.months}
        </p>
      )}
      {p.order &&
        (expanded ? (
          <EpisodePartner {...{ p, data, origin, de, busy, run }} />
        ) : (
          <div>
            <a className="btn" href={openDesk(row.id, p.id)}>
              {p.next_period && writable
                ? de
                  ? 'Folgebuchung und Bericht'
                  : 'Next booking and report'
                : de
                  ? 'Folgenpartnerschaft prüfen'
                  : 'Review episode partnership'}{' '}
              →
            </a>
          </div>
        ))}
      {selected && (
        <p>
          {owner
            ? t('auto')
            : de
              ? 'Du wurdest ausgewählt. Beginne erst, wenn die bezahlte Anfrage im Studio vorliegt.'
              : 'You were selected. Wait for the paid request in your studio before starting.'}
        </p>
      )}
      {owner && !expanded && (canDiscuss(p.state) || p.noteCount > 0) && (
        <div>
          <a className="btn" href={openDesk(row.id, p.id)}>
            {selected
              ? de
                ? 'Buchung und Rückfragen'
                : 'Booking and messages'
              : de
                ? 'Rückfragen'
                : 'Messages'}{' '}
            · {p.noteCount} →
          </a>
          {p.lastByBrand === false && (
            <small> {de ? 'Letzte Nachricht vom Creator' : 'Last message from creator'}</small>
          )}
        </div>
      )}
      {expanded && owner && writable && p.bookable && (
        <div className={s.stack}>
          <h3>{de ? 'Auftrag zuordnen' : 'Link order'}</h3>
          {!selected && <small>{t('auto')}</small>}
          {p.candidates.length ? (
            <>
              {p.candidates.map((r) => (
                <div className={s.row} key={r.id}>
                  <a href={'/anfragen/' + r.id}>
                    {when(r.date, de)} · {r.id.slice(-6)} ↗
                  </a>
                  <button
                    disabled={busy}
                    className="btn primary"
                    onClick={() => {
                      if (
                        confirm(
                          de
                            ? 'Diesen bezahlten Auftrag fest zuordnen?'
                            : 'Permanently link this paid order?',
                        )
                      )
                        void run({ ...pair, action: 'link', request: r.id });
                    }}
                  >
                    {de ? 'Auftrag verknüpfen' : 'Link order'}
                  </button>
                </div>
              ))}
            </>
          ) : (
            <>
              <small>
                {de
                  ? 'Noch keine passende Zahlung gefunden. Es zählen nur neue Buchungen dieses Pakets zum ausgewählten Preis.'
                  : 'No matching payment yet. Only new orders for this package at the selected price qualify.'}
              </small>
            </>
          )}
          <div className={s.actions}>
            {p.current && (
              <a
                className="btn primary"
                target="_blank"
                rel="noopener noreferrer"
                href={
                  '/anfragen/neu/' +
                  p.handle +
                  '/' +
                  p.package_id +
                  '?' +
                  new URLSearchParams({
                    waehrung: row.currency,
                    kampagne: row.id,
                    beitrag: p.id,
                    monat: String(p.order ? 2 + p.followups.length : 1),
                  })
                }
              >
                {de ? 'Zum Briefing und zur Kasse' : 'Brief and checkout'} ↗
              </a>
            )}
            <a
              href={openDesk(row.id, p.id)}
              onClick={(event) => {
                event.preventDefault();
                window.location.reload();
              }}
            >
              {de ? 'Zahlung erneut prüfen' : 'Refresh payment status'}
            </a>
          </div>
        </div>
      )}
      {expanded && (canDiscuss(p.state) || p.notes.length > 0) && (
        <div className={m.thread}>
          <h3>{de ? 'Rückfragen' : 'Messages'}</h3>
          {p.notes.map((note, i) => (
            <div key={i} className={note.from_brand === owner ? m.mine : m.theirs}>
              <small>
                {note.from_brand ? row.brand : p.name} · {when(note.date, de)}
              </small>
              <p className={s.copy}>{note.body}</p>
            </div>
          ))}
          {writable && canDiscuss(p.state) && (
            <form
              key={p.revision}
              className={s.stack}
              onSubmit={(e) => {
                e.preventDefault();
                void run({
                  ...pair,
                  action: 'note',
                  body: String(new FormData(e.currentTarget).get('body')),
                });
              }}
            >
              <label className={s.field}>
                {de ? 'Private Nachricht' : 'Private message'}
                <textarea
                  name="body"
                  rows={3}
                  maxLength={800}
                  required
                  placeholder={
                    de ? 'Kläre offene Fragen vor der Buchung.' : 'Discuss any details before booking.'
                  }
                />
              </label>
              <div>
                <button disabled={busy} className="btn">
                  {de ? 'Nachricht senden' : 'Send message'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
