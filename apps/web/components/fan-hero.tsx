import Link from 'next/link';
import type { ReactNode } from 'react';
import type { FanView } from './fan-shell';
import { Icon, type IconName } from './icons';

/** Der Titel und alle Aktionen bleiben auch ohne das dekorative Bild verfügbar. */
export function FanHero({
  view,
  title,
  intro,
  bell,
  children,
}: {
  view: FanView;
  title: ReactNode;
  intro: string;
  bell?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="fan-banner">
      <div className="fan-hero">
        <img src={`/fan/${view}.webp`} width="2172" height="724" alt="" fetchPriority="high" />
        <div className="fan-copy">
          <h1>{title}</h1>
          <p>{intro}</p>
          {children && <div className="fan-actions">{children}</div>}
        </div>
        {bell}
      </div>
    </div>
  );
}

export function FanEmpty({
  icon,
  title,
  description,
  discover,
}: {
  icon: IconName;
  title: string;
  description: string;
  discover: string;
}) {
  return (
    <div className="fan-empty">
      <span>
        <Icon name={icon} size={27} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      <Link className="btn primary" href="/entdecken">
        {discover}
        <Icon name="right" size={16} />
      </Link>
    </div>
  );
}
