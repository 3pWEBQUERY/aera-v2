'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useArea } from '../area/area';
import { FeatureSwitches } from '../area/boxes';
import { hostOf } from '../area/head';
import { useMessages } from '../i18n';
import { Shell } from './shell';

export function Settings() {
  const { area, studio: t } = useMessages();
  const { data, open, act } = useArea();
  const { creator, payout } = data;
  const row = (title: React.ReactNode, text: string, action: React.ReactNode) => (
    <li className="between">
      <div>
        <strong>{title}</strong>
        <small>{text}</small>
      </div>
      {action}
    </li>
  );
  return (
    <Shell view="settings">
      <div className="settings">
        <section className="panel" aria-labelledby="settings-site">
          <header>
            <h2 id="settings-site">{t.site}</h2>
          </header>
          <ul className="rows inner-rows">
            {row(
              creator.name,
              hostOf(creator.url),
              <Link className="btn small" href="/seite">
                {t.siteEdit}
              </Link>,
            )}
            {row(
              t.visibility,
              t.visibilityText[creator.status],
              creator.status === 'published' ? (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => act(() => api('POST', '/creators/me/unpublish'), area.unpublished)}
                >
                  {area.unpublish}
                </button>
              ) : creator.status === 'draft' ? (
                <button type="button" className="btn small" onClick={() => open({ kind: 'publish' })}>
                  {area.publish}
                </button>
              ) : null,
            )}
            {row(
              <>
                <i className="swatch" style={{ background: data.color }} />
                {t.look}
              </>,
              t.lookText,
              <button
                type="button"
                className="btn small"
                aria-label={area.color}
                onClick={() => open({ kind: 'color' })}
              >
                {t.lookAction}
              </button>,
            )}
          </ul>
        </section>
        <section className="panel" aria-labelledby="settings-features">
          <header>
            <h2 id="settings-features">{area.studioView.functions}</h2>
            <p className="sub">{area.studioView.functionsText}</p>
          </header>
          <div className="inner">
            <FeatureSwitches />
          </div>
        </section>
        <section className="panel" aria-labelledby="settings-account">
          <header>
            <h2 id="settings-account">{t.account}</h2>
          </header>
          <ul className="rows inner-rows">
            {row(
              t.payout,
              t.payoutText[payout.status],
              <button
                type="button"
                className="btn small"
                aria-label={`${t.payout}: ${area.overview.open}`}
                onClick={() => open({ kind: 'payout' })}
              >
                {area.overview.open}
              </button>,
            )}
            {row(
              data.user.email,
              t.accountText,
              <Link className="btn small" href="/konto">
                {t.accountAction}
              </Link>,
            )}
          </ul>
        </section>
      </div>
    </Shell>
  );
}
