'use client';

import Link from 'next/link';
import { useState } from 'react';
import base from '@/components/home/Home.module.css';
import { LineIcon } from '@/components/home/shell';
import { useMessages } from '@/components/i18n';
import { AppleIcon, Icon } from '@/components/icons';
import styles from './Roadmap.module.css';

const filters = ['all', 'building', 'planned', 'available'] as const;
type Filter = (typeof filters)[number];

const projects = [
  { id: 'ios', status: 'building', icon: <AppleIcon /> },
  { id: 'mac', status: 'building', icon: <Icon name="device" size={30} /> },
  {
    id: 'windows',
    status: 'building',
    icon: <img src="/devices/windows.svg" width="24" height="24" alt="" />,
  },
  {
    id: 'android',
    status: 'planned',
    icon: <img src="/devices/android.svg" width="32" height="32" alt="" />,
  },
  {
    id: 'live',
    status: 'planned',
    icon: (
      <LineIcon path="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0" />
    ),
  },
  { id: 'web', status: 'available', icon: <Icon name="globe" size={28} /> },
] as const;

export function Projects() {
  const { roadmap: t, fans } = useMessages().home;
  const [filter, setFilter] = useState<Filter>('all');
  const visible = projects.filter(({ status }) => filter === 'all' || filter === status);

  return (
    <section id="roadmap" className={styles.sheet} aria-labelledby="projects-title">
      <div className={base.wrap}>
        <div className={styles.heading}>
          <h2 className={base.display} id="projects-title">
            {t.heading}
          </h2>
          <div role="group" aria-label={t.filter} className={styles.filters}>
            {filters.map((key) => (
              <button
                key={key}
                type="button"
                data-status={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {t[key]}
              </button>
            ))}
          </div>
        </div>
        <ul className={styles.grid} aria-live="polite">
          {visible.map(({ id, status, icon }) => (
            <li key={id} className={styles.project}>
              <div className={styles.top}>
                <span className={styles.symbol} data-project={id} aria-hidden="true">
                  {icon}
                </span>
                <span className={styles.status} data-status={status}>
                  {t[status]}
                </span>
              </div>
              <h3>{t[id].title}</h3>
              <p>{t[id].text}</p>
              {id === 'web' && (
                <Link className={styles.discover} href="/entdecken">
                  {fans.discover} <LineIcon path="M4 12h16m-7-7 7 7-7 7" />
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
