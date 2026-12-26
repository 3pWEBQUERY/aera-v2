import { useState } from 'react';
import { foldName } from '@/lib/fm-analysis';
import { departments, staffRows } from '@/lib/fm-staff';
import { useMessages } from '../i18n';

const roles: Record<string, string> = {
  Manager: 'Trainer',
  'Assistant Manager': 'Co-Trainer',
  Coach: 'Trainerteam',
  'Fitness Coach': 'Athletiktrainer',
  'Goalkeeping Coach': 'Torwarttrainer',
  'Set Piece Coach': 'Standardsituationen',
  'Head Of Youth Development': 'Nachwuchsleitung',
  'Technical Director': 'Technische Leitung',
  'Director Of Football': 'Sportdirektion',
  Director: 'Direktion',
  Chairperson: 'Vorsitz',
  'Managing Director': 'Geschäftsführung',
  'Loan Manager': 'Leihkoordination',
  'Head Of Sports Science': 'Leitung Sportwissenschaft',
  'Sports Scientist': 'Sportwissenschaft',
  'Head Physio': 'Leitung Physiotherapie',
  Physio: 'Physiotherapie',
  Doctor: 'Medizin',
  'Chief Doctor': 'Ärztliche Leitung',
  'Performance Analyst': 'Spielanalyse',
  'Head Performance Analyst': 'Leitung Spielanalyse',
  'Recruitment Analyst': 'Kaderanalyse',
  'Chief Scout': 'Leitung Scouting',
};
export function StaffDirectory({ body, season }: { body: string; season: string }) {
  const { fm: t } = useMessages();
  const { people, legacy } = staffRows(body);
  const [query, search] = useState(''),
    [filter, select] = useState('');
  const entries = people.map((p) => ({
    ...p,
    label: t.intl.startsWith('de') && Object.hasOwn(roles, p.role) ? roles[p.role] : p.role,
  }));
  const groups = departments.flatMap((k) => {
    const rows = entries.filter(
      (p) => p.category === k && foldName([p.name, p.label, p.role].join(' ')).includes(foldName(query)),
    );
    return rows.length ? [{ k, rows }] : [];
  });
  const shown = groups.filter(({ k }) => !filter || filter === k);
  const count = shown.reduce((n, g) => n + g.rows.length, 0);
  return (
    <section className="fm-card fm-stack fm-staff-directory" aria-label={t.staff}>
      <header className="fm-line">
        <div>
          <small>
            {t.club} · {season}
          </small>
          <h2>
            {t.staff}{' '}
            <span aria-live="polite">{count === people.length ? count : count + ' / ' + people.length}</span>
          </h2>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder={t.findStaff}
          aria-label={t.findStaff}
        />
      </header>
      {new Set(people.map((p) => p.category)).size > 1 && (
        <div className="fm-row">
          <button className="btn small" aria-pressed={!filter} onClick={() => select('')}>
            {t.all}
          </button>
          {departments.map(
            (k) =>
              people.some((p) => p.category === k) && (
                <button
                  className="btn small"
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => select(filter === k ? '' : k)}
                >
                  {t[k]}
                </button>
              ),
          )}
        </div>
      )}
      {count === 0 && <p>{t.noResults}</p>}
      {shown.map(({ k, rows }) => (
        <div className="fm-staff-group" key={k} data-department={k}>
          {(k !== 'othersFM' || groups.length > 1) && (
            <h3>
              {t[k]} <small>· {rows.length}</small>
            </h3>
          )}
          <ul className="fm-staff">
            {rows.map((p) => (
              <li key={p.index}>
                <span className="fm-monogram" aria-hidden="true">
                  {p.initials}
                </span>
                <span>
                  <strong>{p.name}</strong>
                  {p.label && <small>{p.label}</small>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {legacy && <small className="fm-note">{t.previousStaff}</small>}
    </section>
  );
}
