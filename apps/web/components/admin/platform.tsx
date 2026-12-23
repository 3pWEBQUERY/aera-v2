'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { FeatureFlag, User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { AdminShell } from './shell';

const PATH = '/admin/plattform';
const TABS = { flags: PATH, fees: `${PATH}/gebuehren`, notices: `${PATH}/hinweise` };

/** Einstellungen für die ganze Plattform (A-9). */
export function PlatformShell({
  user,
  tab,
  children,
}: {
  user: User;
  tab: keyof typeof TABS;
  children: React.ReactNode;
}) {
  const t = useMessages().admin;
  return (
    <AdminShell user={user} view="platform">
      <nav className="segments fit" aria-label={t.platform}>
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((key) => (
          <Link key={key} href={TABS[key]} aria-current={key === tab ? 'page' : undefined}>
            {t[key]}
          </Link>
        ))}
      </nav>
      {children}
    </AdminShell>
  );
}

/** Ausschalten trifft alle sofort und fragt darum nach, Einschalten nicht. */
export function Flags({ user, flags }: { user: User; flags: FeatureFlag[] }) {
  const t = useMessages().admin;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [stopping, setStopping] = useState<FeatureFlag | null>(null);
  const turn = (flag: FeatureFlag, enabled: boolean) =>
    run(flag.key, async () => {
      await api('PUT', `/admin/feature-flags/${flag.key}`, { enabled });
      setStopping(null);
      router.refresh();
    });
  return (
    <PlatformShell user={user} tab="flags">
      <section className="panel" aria-labelledby="flags-title">
        <header>
          <h2 id="flags-title">{t.flags}</h2>
          <p className="sub">{t.flagsText}</p>
        </header>
        <div className="inner-rows">
          {flags.map((flag) => (
            <label className="switch-row" key={flag.key}>
              <span>
                <strong>{t.flag[flag.key][0]}</strong>
                <small>{t.flag[flag.key][1]}</small>
              </span>
              <input
                className="switch"
                type="checkbox"
                role="switch"
                checked={flag.enabled}
                aria-disabled={pending !== null}
                onChange={({ target }) => (target.checked ? turn(flag, true) : setStopping(flag))}
              />
            </label>
          ))}
        </div>
        <p className="err in-panel" role="alert">
          {!stopping && error}
        </p>
      </section>
      {stopping && (
        <Dialog title={t.stopTitle(t.flag[stopping.key][0]!)} onClose={() => setStopping(null)}>
          <p>{t.flag[stopping.key][1]}</p>
          <p>{t.stopText}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setStopping(null)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn danger"
              aria-disabled={pending !== null}
              onClick={() => turn(stopping, false)}
            >
              {t.stop}
            </button>
          </div>
        </Dialog>
      )}
    </PlatformShell>
  );
}
