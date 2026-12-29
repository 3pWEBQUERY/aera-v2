'use client';
import { useEffect } from 'react';
import { useMessages } from '../i18n';
import { useArea } from './area';
import { Head } from './head';
import { sawOffer } from './sale-progress';

/** Rahmen der Ansicht als Fan: Rolle und Breite wählen, Schaltflächen bleiben ohne Wirkung (MB-3). */
export function FanView({
  role,
  phone,
  href,
  children,
}: {
  role: string;
  phone: boolean;
  /** Adressen der anderen Rollen und Breiten. */
  href: { role: Record<string, string>; wide: string; phone: string };
  children: React.ReactNode;
}) {
  const t = useMessages().area;
  const { data, open, say } = useArea();
  useEffect(() => {
    if (
      data.creator.status === 'published' &&
      data.state.paid_offers_visible &&
      !data.user.team &&
      new URLSearchParams(window.location.search).get('verkauf') === '1'
    )
      sawOffer(data.creator);
  }, [data.creator, data.state.paid_offers_visible, data.user.team]);
  const roles = [
    ['visitor', t.fan.visitor],
    ['follower', t.fan.follower],
    ...data.tiers.filter((tier) => tier.status === 'published').map((tier) => [tier.id, tier.name]),
  ] as [string, string][];
  const hold =
    !data.state.paid_offers_visible && data.state.checklist.some((i) => i.key === 'payout_account');
  return (
    <>
      <Head view="fan">
        <div className="strip">
          <nav className="choices" aria-label={t.fan.role}>
            {roles.map(([key, name]) => (
              <a key={key} href={href.role[key]} aria-current={role === key ? 'true' : undefined}>
                {name}
              </a>
            ))}
          </nav>
          <nav className="segments widths" aria-label={t.fan.width}>
            <a href={href.wide} aria-current={phone ? undefined : 'true'}>
              {t.fan.desktop}
            </a>
            <a href={href.phone} aria-current={phone ? 'true' : undefined}>
              {t.fan.phone}
            </a>
          </nav>
        </div>
        {hold && (
          <div className="strip hold">
            <p>{t.fan.hold}</p>
            <button type="button" className="btn small" onClick={() => open({ kind: 'payout' })}>
              {t.fan.setUp}
            </button>
          </div>
        )}
      </Head>
      <main
        id="inhalt"
        className={phone ? 'stage narrow' : 'stage'}
        onClick={(event) => {
          if ((event.target as Element).closest('.bbtn, button.pill:not([aria-expanded]), .menu-list button'))
            say(t.fan.inert);
        }}
      >
        {children}
      </main>
    </>
  );
}
