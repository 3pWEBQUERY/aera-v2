import type { CampaignRow } from '@aera/core/market';
import { formatPrice } from '@/lib/money';
import s from './ecosystem.module.css';
import m from './market.module.css';

const labels: Record<string, [string, string]> = {
  draft: ['Entwurf', 'Draft'],
  open: ['Offen', 'Open'],
  closed: ['Bewerbung beendet', 'Applications closed'],
  expired: ['Frist abgelaufen', 'Deadline passed'],
  hidden: ['Ausgeblendet', 'Hidden'],
  archived: ['Archiviert', 'Archived'],
  submitted: ['Eingereicht', 'Submitted'],
  shortlisted: ['Engere Auswahl', 'Shortlisted'],
  selected: ['Ausgewählt', 'Selected'],
  declined: ['Abgelehnt', 'Declined'],
  withdrawn: ['Zurückgezogen', 'Withdrawn'],
  ordered: ['Gebucht', 'Booked'],
  accepted: ['In Arbeit', 'In progress'],
  delivering: ['In Zustellung', 'Delivering'],
  delivered: ['Geliefert', 'Delivered'],
  canceled: ['Storniert', 'Cancelled'],
  refunded: ['Erstattet', 'Refunded'],
  pending: ['Antwort ausstehend', 'Pending response'],
};
export function Status({ value, de }: { value: string; de: boolean }) {
  return (
    <span className={m.status} data-state={value}>
      {labels[value]?.[de ? 0 : 1] ?? value}
    </span>
  );
}
export function when(iso: string, de: boolean) {
  return new Intl.DateTimeFormat(de ? 'de-CH' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
    ...(iso.includes('T') && { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }),
  }).format(new Date(iso));
}
export const desk = '/kooperationen';
export const openDesk = (id: string, thread?: string) =>
  desk + '?kampagne=' + id + (thread ? '&beitrag=' + thread + '#dialog' : '');
export function Facts({ row, de }: { row: CampaignRow; de: boolean }) {
  return (
    <dl className={m.facts}>
      <div>
        <dt>{de ? 'Gesamtbudget' : 'Total budget'}</dt>
        <dd>{formatPrice(row.budget, row.currency)}</dd>
      </div>
      <div>
        <dt>{de ? 'Noch verfügbar' : 'Available'}</dt>
        <dd>{formatPrice(row.available, row.currency)}</dd>
      </div>
      <div>
        <dt>{de ? 'Bewerben bis' : 'Apply by'}</dt>
        <dd>
          <time dateTime={row.deadline}>{when(row.deadline, de)}</time>
        </dd>
      </div>
    </dl>
  );
}
export function BriefDetails({ row, de }: { row: CampaignRow; de: boolean }) {
  return (
    <div className={m.copy}>
      <h3>{de ? 'Buchungsbedingungen' : 'Booking terms'}</h3>
      <p>
        {row.months === 1
          ? de
            ? 'Einmalige Buchung'
            : 'Single booking'
          : row.months +
            (de
              ? ' Monate ab Auswahl · jeden Monat separat buchen und bezahlen.'
              : ' months from selection · book and pay separately each month.')}
        {row.exclusive && (
          <>
            {' '}
            {de
              ? 'Exklusiv ab Auswahl für diese Branche im Ovateo-Marktplatz. Laufzeit in Monaten'
              : 'Exclusive from selection for this category on the Ovateo marketplace. Term in months'}{' '}
            · {row.months}
          </>
        )}
      </p>
      {row.destination && (
        <p>
          {de ? 'Markenlink für die Folge' : 'Brand link for the episode'} ·{' '}
          <a href={row.destination} target="_blank" rel="sponsored noopener noreferrer">
            {new URL(row.destination).host} ↗
          </a>
        </p>
      )}
      <h3>{de ? 'Ziel und Zielgruppe' : 'Goal and audience'}</h3>
      <p className={s.copy}>{row.brief}</p>
      <h3>{de ? 'Inhalte und Termine' : 'Deliverables and dates'}</h3>
      <p className={s.copy}>{row.deliverables}</p>
      <h3>{de ? 'Nutzungsrechte' : 'Usage rights'}</h3>
      <p className={s.copy}>{row.rights}</p>
      <small>
        {de
          ? 'Frist bis zum Ende des angegebenen Tages (UTC). Markenangaben stammen vom ausschreibenden Konto.'
          : 'Applications close at the end of the stated day (UTC). Brand details are supplied by the posting account.'}
      </small>
    </div>
  );
}
