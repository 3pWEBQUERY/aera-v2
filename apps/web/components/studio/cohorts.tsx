'use client';
import { monthName } from '@/lib/post-time';
import type { Cohort } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { useSum } from './member-parts';
import { useNumbers } from './stats';

/**
 * Anteil der Mitglieder, die geblieben sind, je Eintrittsmonat (ST-7). Eine Tabelle: Jede Zahl steht da, die Tönung
 * macht nur den Vergleich leichter.
 */
export function Cohorts({ cohorts }: { cohorts: Cohort[] }) {
  const t = useMessages().stats;
  const locale = useLocale();
  const { number, percent } = useNumbers();
  const sum = useSum();
  const steps = Math.max(...cohorts.map(({ retained }) => retained.length));
  return (
    <section className="panel" aria-labelledby="cohorts-title">
      <header>
        <h2 id="cohorts-title">{t.cohorts}</h2>
        <p className="sub">{t.cohortsText}</p>
      </header>
      <div className="cohorts" tabIndex={0} role="region" aria-labelledby="cohorts-title">
        <table>
          <thead>
            <tr>
              <th scope="col">{t.cohortMonth}</th>
              <th scope="col">{t.cohortMembers}</th>
              <th scope="col">{t.cohortRevenue}</th>
              {Array.from({ length: steps }, (_, i) => (
                <th scope="col" key={i}>
                  {t.cohortAfter(i + 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map(({ month, members, retained, revenue }) => (
              <tr key={month}>
                <th scope="row">{monthName(month, locale)}</th>
                <td>{number(members)}</td>
                <td>{sum(revenue)}</td>
                {Array.from({ length: steps }, (_, i) => {
                  const stayed = retained[i];
                  if (stayed === undefined) return <td key={i} />;
                  const part = stayed / members;
                  return (
                    <td
                      key={i}
                      className="kept"
                      style={{ '--part': `${Math.round(part * 100)}%` } as React.CSSProperties}
                    >
                      {percent(Math.round(part * 100) * 100)}
                      <small>{t.cohortOf(stayed, members)}</small>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {steps === 0 && <p className="nothing">{t.cohortsSoon}</p>}
    </section>
  );
}
