'use client';
import { useState, useTransition } from 'react';
import { useLocale } from '../i18n';
import { sponsorCopy } from '@/lib/sponsor-copy';
import { useRouter } from 'next/navigation';
import type { Proposal, CampaignDetail, MarketAction } from '@aera/core/market';
import { creatorUrl } from '@aera/core/page';
import { formatPrice } from '@/lib/money';
import { when } from './market-shared';
import s from './ecosystem.module.css';
import m from './market.module.css';

export function EpisodePartner({
  p,
  data,
  origin,
  de,
  busy,
  run,
}: {
  p: Proposal;
  data: CampaignDetail;
  origin: string;
  de: boolean;
  busy: boolean;
  run: (input: MarketAction) => Promise<void>;
}) {
  const t = sponsorCopy(useLocale());
  const [shareSales, share] = useState(false);
  const [selected, choose] = useState('');
  const [pending, transition] = useTransition();
  const router = useRouter();
  if (!p.placement) return null;
  const { linked, options, eligible } = p.placement;
  const { row, owner } = data;
  const candidate = options.find((ep) => ep.id === selected);
  const pair = { campaign: row.id, proposal: p.id, revision: p.revision };
  const preview = linked ?? candidate;
  const totals = linked?.totals;
  const disabled = busy || pending;
  const url = creatorUrl(origin, p.handle) + '/serie/';
  const metrics: [string, number | null][] = totals
    ? [
        [de ? 'Einblendungen' : 'Impressions', totals.impressions],
        [de ? 'Klicks' : 'Clicks', totals.clicks],
        [de ? 'Aktive Konten' : 'Active accounts', totals.active],
        [de ? 'Stimmen' : 'Votes', totals.votes],
        [de ? 'Gespeichert' : 'Saves', totals.saved],
        [de ? 'Abschlüsse' : 'Completions', totals.completed],
      ]
    : [];
  const info = de
    ? 'Nach der Freigabe erscheint „Bezahlte Partnerschaft mit ' +
      row.brand +
      '“ bei der Folge und im Fan-Pass. OBS zeigt „Werbung · ' +
      row.brand +
      '“. Beide Partner erhalten die Gesamtzahlen der Folge.'
    : 'Once approved, the episode and Fan Pass show “Paid partnership with ' +
      row.brand +
      '” and OBS shows “Ad · ' +
      row.brand +
      '”. Both partners get the episode totals.';
  const refresh = (
    <button
      className="btn"
      type="button"
      disabled={disabled}
      onClick={() => transition(() => router.refresh())}
    >
      {pending ? (de ? 'Lädt …' : 'Loading…') : de ? 'Aktualisieren' : 'Refresh'}
    </button>
  );
  return (
    <section
      className={m.placement}
      data-active={!!totals}
      aria-label={de ? 'Folgenpartnerschaft' : 'Episode partnership'}
    >
      <div className={s.row}>
        <h4>{de ? 'Folgenpartnerschaft' : 'Episode partnership'}</h4>
        <b>
          {!eligible
            ? de
              ? 'Inaktiv'
              : 'Inactive'
            : totals
              ? de
                ? 'Freigegeben'
                : 'Approved'
              : linked
                ? de
                  ? 'In Prüfung'
                  : 'Pending approval'
                : de
                  ? 'Offen'
                  : 'Open'}
        </b>
      </div>
      {!eligible ? (
        <p>
          {de
            ? 'Für eine öffentliche Nennung braucht es eine veröffentlichte Creator-Seite, eine aktive Kooperation und einen angenommenen, bezahlten Auftrag.'
            : 'A public credit needs a published creator page, an active partnership and an accepted, paid order.'}
        </p>
      ) : !linked && owner ? (
        <p>
          {de
            ? 'Sobald ein Vorschlag vorliegt, kannst du die Folge prüfen und die Partnernennung freigeben.'
            : 'When the creator suggests an episode, review it here before approving the credit.'}
        </p>
      ) : !linked && !options.length ? (
        <p>
          {de
            ? 'Noch keine freie Folge. Veröffentliche im Studio eine Folge ohne Partner.'
            : 'Publish an episode without an existing partner in your studio first.'}{' '}
          <a href="/studio/serien">{de ? 'Zum Studio' : 'Open studio'} ↗</a>
        </p>
      ) : (
        <>
          {!linked && (
            <label className={s.field}>
              {de ? 'Veröffentlichte Folge' : 'Published episode'}
              <select
                value={candidate?.id ?? ''}
                disabled={disabled}
                onChange={(e) => {
                  choose(e.target.value);
                  share(false);
                }}
              >
                <option value="">{de ? 'Folge wählen' : 'Select an episode'}</option>
                {options.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.title}
                    {ep.live ? ' · Live' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!linked && !owner && (
            <label className={s.check}>
              <input
                type="checkbox"
                checked={shareSales}
                disabled={!candidate || disabled}
                onChange={(e) => share(e.target.checked)}
              />
              {t('consent')}
            </label>
          )}
          {preview && (
            <div>
              <a href={url + preview.id} target="_blank" rel="noopener noreferrer">
                <bdi>{preview.title}</bdi> ↗
              </a>
              {preview.live ? ' · Live' : ''}
            </div>
          )}
          {linked && (
            <small>
              {linked.approved ? (de ? 'Freigegeben' : 'Approved') : de ? 'Vorgeschlagen' : 'Suggested'} ·{' '}
              {when(linked.approved ?? linked.proposed, de)}
            </small>
          )}
          {!totals && <p>{info}</p>}
          {totals && (
            <>
              <dl className={m.results}>
                {metrics
                  .filter(([, count]) => count !== null)
                  .map(([name, count]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{count?.toLocaleString(de ? 'de-CH' : 'en')}</dd>
                    </div>
                  ))}
              </dl>
              {!!totals.clicks && (
                <p>
                  {de ? 'Kosten je Klick' : 'Cost per click'} ·{' '}
                  {formatPrice(Math.round(p.amount / totals.clicks), row.currency)} (
                  {de ? 'erster Paketpreis geteilt durch Klicks' : 'first package price divided by clicks'})
                </p>
              )}
              <small>
                {de
                  ? 'Einblendungen und Linkklicks ab Freigabe werden im Browser gezählt. Mehrfachaufrufe sind möglich. Aktive Konten haben abgestimmt oder die aktuelle Anleitung gespeichert und zählen pro Folge einmal.'
                  : 'Impressions and link clicks are counted in the browser from approval and can include repeat visits. Accounts voting or saving the current guide count once per episode.'}
              </small>
              {totals.goal !== null && totals.completed !== null && (
                <label className={m.target}>
                  {de ? 'Community-Ziel' : 'Community goal'} · {totals.completed} / {totals.goal}
                  <progress max={totals.goal} value={Math.min(totals.completed, totals.goal)} />
                </label>
              )}
              <p>
                {de
                  ? 'Gesamtwerte der Folge, auch vor der Freigabe. Speicherungen und Abschlüsse gelten für die aktuelle Anleitung.'
                  : 'Totals include activity before approval. Saves and completions cover the current guide.'}
              </p>
            </>
          )}
        </>
      )}
      <div className={s.actions}>
        {!linked && eligible && !owner && options.length > 0 && (
          <button
            type="button"
            className="btn primary"
            disabled={!candidate || disabled}
            onClick={() => {
              if (
                candidate &&
                confirm(
                  info +
                    '\n\n' +
                    candidate.title +
                    ' · ' +
                    (de ? 'Folge jetzt vorschlagen?' : 'Suggest episode?'),
                )
              )
                void run({
                  ...pair,
                  action: 'suggestEpisode',
                  share_sales: shareSales,
                  episode: candidate.id,
                  version: candidate.version,
                });
            }}
          >
            {de ? 'Folge vorschlagen' : 'Suggest episode'}
          </button>
        )}
        {linked && !linked.approved && eligible && owner && (
          <button
            type="button"
            className="btn primary"
            disabled={disabled}
            onClick={() => {
              if (
                confirm(
                  info +
                    '\n\n' +
                    linked.title +
                    ' · ' +
                    (de ? 'Partnernennung jetzt freigeben?' : 'Approve this credit?'),
                )
              )
                void run({ ...pair, action: 'approveEpisode', episode: linked.id, version: linked.version });
            }}
          >
            {de ? 'Partnernennung freigeben' : 'Approve credit'}
          </button>
        )}
        {linked && totals && (
          <a
            className="btn primary"
            href={
              '/v1/me/partnerships/report.pdf?' +
              new URLSearchParams({ proposal: p.id, episode: linked.id, lang: de ? 'de' : 'en' })
            }
          >
            {de ? 'Folgenbericht als PDF' : 'Episode report PDF'}
          </a>
        )}
        {refresh}
        {linked && (
          <button
            type="button"
            className="btn"
            disabled={disabled}
            onClick={() => {
              if (
                confirm(
                  de
                    ? 'Zuordnung entfernen? Nennung und Bericht werden deaktiviert. Der bezahlte Auftrag bleibt bestehen.'
                    : 'Remove the credit and disable its report? The paid order stays in place.',
                )
              )
                void run({ ...pair, action: 'removeEpisode', episode: linked.id });
            }}
          >
            {linked.approved
              ? de
                ? 'Freigabe beenden'
                : 'End credit'
              : owner
                ? de
                  ? 'Vorschlag ablehnen'
                  : 'Decline episode'
                : de
                  ? 'Vorschlag zurückziehen'
                  : 'Withdraw suggestion'}
          </button>
        )}
      </div>
    </section>
  );
}
