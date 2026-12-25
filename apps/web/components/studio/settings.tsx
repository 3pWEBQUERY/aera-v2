'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { SalesSettings } from '@/lib/types';
import { useArea } from '../area/area';
import { FeatureSwitches } from '../area/boxes';
import { GlassFields } from '../area/glass';
import { hostOf } from '@/lib/images';
import { accessOf } from '../area/sections';
import { Icon } from '../icons';
import { useMessages } from '../i18n';
import { DownloadMarks } from './download-marks';
import { Shell } from './shell';
import { Toggle } from './toggle';
import { VideoUsage } from './video-usage';

export function Settings() {
  const { area, exports, studio: t } = useMessages();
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
  /** «Für Mitglieder, auch einzeln für CHF 5» in Kurzform. */
  const describe = (sales: Partial<SalesSettings>) => {
    const price = sales.prices?.find((p) => p.currency === creator.default_currency);
    return [
      area.studioView.access[sales.access ? accessOf({ access: sales.access }) : 'public'],
      price && formatPrice(price.amount_minor, price.currency),
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const begin = (sales: Partial<SalesSettings>, done: string) =>
    act(() => api('PATCH', '/creators/me', { post_defaults: sales }), done);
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
                <i className="swatch" style={{ background: data.theme.accent_color }} />
                {t.look}
              </>,
              t.lookText,
              <Link className="btn small" href="/studio/design">
                {t.lookAction}
              </Link>,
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
        <section className="panel" aria-labelledby="settings-posts">
          <header>
            <h2 id="settings-posts">{t.newPosts}</h2>
            <p className="sub">{t.newPostsText}</p>
          </header>
          <ul className="rows inner-rows">
            {row(
              t.startWith,
              describe(creator.post_defaults),
              creator.post_defaults.access && (
                <button type="button" className="btn small" onClick={() => begin({}, t.startResetDone)}>
                  {t.startReset}
                </button>
              ),
            )}
            {data.templates.map(({ id, name, ...sales }) => (
              <li className="between" key={id}>
                <div>
                  <strong>{name}</strong>
                  <small>{describe(sales)}</small>
                </div>
                <span className="actions">
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`${t.templateStart}: ${name}`}
                    onClick={() =>
                      begin(
                        { ...sales, locked_visibility: sales.locked_visibility ?? undefined },
                        t.templateStartDone(name),
                      )
                    }
                  >
                    {t.templateStart}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.templateDelete(name)}
                    onClick={() =>
                      act(
                        () => api('DELETE', `/pricing-templates/${id}`),
                        t.templateDeleted,
                        () => api('POST', '/pricing-templates', { name, ...sales }),
                      )
                    }
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </span>
              </li>
            ))}
            {!data.templates.length && <li className="sub">{t.templatesNone}</li>}
          </ul>
          <div className="inner stack">
            <GlassFields
              value={creator.preview_defaults}
              onChange={(preview_defaults) =>
                act(() => api('PATCH', '/creators/me', { preview_defaults }), t.glassSaved)
              }
            />
          </div>
        </section>
        <section className="panel" aria-labelledby="settings-podcast">
          <header>
            <h2 id="settings-podcast">{t.podcast.title}</h2>
            <p className="sub">{t.podcast.text}</p>
          </header>
          <div className="inner">
            <Toggle
              title={t.podcast.allow}
              text={t.podcast.allowText}
              checked={creator.podcast_enabled}
              onChange={(podcast_enabled) =>
                act(
                  () => api('PATCH', '/creators/me', { podcast_enabled }),
                  podcast_enabled ? t.podcast.on : t.podcast.off,
                )
              }
            />
          </div>
        </section>
        <DownloadMarks />
        <VideoUsage />
        <section className="panel" aria-labelledby="settings-account">
          <header>
            <h2 id="settings-account">{t.account}</h2>
          </header>
          <ul className="rows inner-rows">
            {row(
              t.payout,
              payout.review_status === 'rejected'
                ? t.payoutText.rejected
                : (payout.holder === 'guardian' ? t.payoutGuardian : t.payoutText)[payout.status],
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
              t.tariff.title,
              t.tariff.settings[creator.plan],
              <Link
                className="btn small"
                href="/studio/tarif"
                aria-label={`${t.tariff.title}: ${area.overview.open}`}
              >
                {area.overview.open}
              </Link>,
            )}
            {row(
              data.user.email,
              t.accountText,
              <Link className="btn small" href="/konto">
                {t.accountAction}
              </Link>,
            )}
            {data.creator.plan_access.team &&
              row(
                t.team,
                t.teamText,
                <Link
                  className="btn small"
                  href="/studio/team"
                  aria-label={`${t.team}: ${area.overview.open}`}
                >
                  {area.overview.open}
                </Link>,
              )}
            {row(
              t.exports,
              exports.settings,
              <Link className="btn small" href="/studio/exporte" aria-label={`${t.exports}: ${exports.open}`}>
                {exports.open}
              </Link>,
            )}
          </ul>
        </section>
      </div>
    </Shell>
  );
}
