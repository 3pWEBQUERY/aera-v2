'use client';
import type { Library } from '@aera/core/fm';
import { useMessages } from '../i18n';
import { Importer, QuickView } from './importer';
import { useSend, local, exportJson, clubName, path } from './common';
export function Personal({ library: l }: { library: Library }) {
  const { send, message } = useSend(),
    { fm: t } = useMessages();
  return (
    <div className="fm fm-stack">
      {message}
      <div className="fm-row">
        <a href="/fm" className="btn primary">
          {t.directory} ↗
        </a>
        <a href="/kaeufe" className="btn">
          {t.orders}
        </a>
        <a href="/mitgliedschaften" className="btn">
          {t.manage}
        </a>
      </div>
      {!!l.albums?.length && (
        <section className="fm-card fm-stack">
          <h2>{t.myAlbumsFM}</h2>
          <div className="fm-grid">
            {l.albums.map((item) => (
              <a
                key={item.stand}
                className="fm-album-link"
                href={path(item) + '?section=squad&stickers=1&albumView=owned&stand=' + item.stand}
              >
                <small>
                  {t.keeperBook} · {item.season}
                </small>
                <strong>{item.title}</strong>
                <span>
                  @{item.handle} · {t.episode} {item.episode} · {item.day} ↗
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
      {!!l.retained?.length && (
        <section className="fm-card fm-stack">
          <h2>
            {t.orders} · {t.archive}
          </h2>
          {l.retained.map((b) => (
            <a
              key={b.handle + b.slug + b.section}
              href={
                '/c/' +
                b.handle +
                '/vereinsheft/' +
                b.slug +
                '?section=' +
                (b.section === 'book' ? 'cover' : b.section)
              }
            >
              {b.title} · {b.section === 'book' ? t.archive : t[b.section as keyof typeof t]} ↗
            </a>
          ))}
        </section>
      )}
      {l.notices.length > 0 && (
        <section className="fm-card fm-stack">
          <h2>{t.notices}</h2>
          {l.notices.map((n) => (
            <p key={n.id}>
              {l.books.find((b) => b.id === n.book_id)?.title} ·{' '}
              {n.kind === 'refund'
                ? t.personalYourPlaceWasTakenA
                : n.kind === 'sponsor'
                  ? t.personalYourSponsorshipHasAnUpdate
                  : n.kind === 'digest'
                    ? t.personalYourWeeklyReviewIsIn
                    : n.kind === 'result'
                      ? t.personalResultsAreAvailable
                      : t.personalANewIssueIsAvailable}
              {n.issues?.map((i) => (
                <a
                  className="fm-line"
                  key={i.stand}
                  href={path(l.books.find((b) => b.id === n.book_id)!) + '?stand=' + i.stand}
                >
                  #{i.episode} · {i.headline || t.resume} ↗
                </a>
              ))}
            </p>
          ))}
          <button className="btn" onClick={() => send({ op: 'seen' })}>
            {t.readAll}
          </button>
        </section>
      )}
      <div className="fm-grid">
        {l.books.map((b) => (
          <article className="fm-card fm-stack" key={b.id}>
            <h2>
              {b.favorite ? '★ ' : ''}
              {b.title}
            </h2>
            <a href={path(b)}>
              {t.episode} {b.episode} {t.personalContinueReading}{' '}
            </a>
            {b.saved.map((mark) => (
              <a key={mark} href={path(b) + '?stand=' + mark}>
                {t.personalBookmark} {mark.slice(-6)}
              </a>
            ))}
          </article>
        ))}
      </div>
      {l.seats.length > 0 && (
        <section className="fm-card fm-stack">
          <h2>{t.myPlayer}</h2>
          {l.seats.map((s) => (
            <a
              key={s.id}
              href={path(l.books.find((b) => b.id === s.book_id)!) + '?section=sponsors&detail=' + s.player}
            >
              {l.books.find((b) => b.id === s.book_id)?.title} · {s.player} ·{' '}
              {t[s.status as keyof typeof t] ?? s.status} · {local(s.until_at, t.intl)} ↗
            </a>
          ))}
        </section>
      )}
      {l.entries.some((e) => e.card) && (
        <section className="fm-card fm-stack">
          <h2>{t.results}</h2>
          {l.entries.map((e) => {
            const c = e.card;
            if (!c) return null;
            return (
              <article key={e.id} className="fm-inset fm-stack">
                <small>
                  {c.season} · {t[c.kind as keyof typeof t]} {c.corrected && t.corrected}
                </small>
                <a
                  href={
                    path(l.books.find((b) => b.id === e.book_id)!) +
                    '?section=' +
                    e.area +
                    '&stand=' +
                    c.stand +
                    '#round-' +
                    e.round_id
                  }
                >
                  {c.title} ↗
                </a>
                {e.body.text && <blockquote>{e.body.text}</blockquote>}
                {c.points != null && (
                  <strong>
                    {c.points > 0 && c.kind !== 'manager' ? '★ ' : ''}
                    {c.points} {t.points}
                  </strong>
                )}
                {c.outcome && <p>{c.outcome}</p>}
                {c.video && <a href={c.video}>Video ↗</a>}
              </article>
            );
          })}
        </section>
      )}
      {l.before && (
        <a className="btn" href={'/mein-heft?before=' + l.before}>
          {t.more} →
        </a>
      )}
      {!!l.entries.length && (
        <section className="fm-card">
          <h2>{t.myEntries}</h2>
          {l.entries.map((e) => (
            <div key={e.id} className="fm-line">
              <a
                href={
                  path(l.books.find((b) => b.id === e.book_id)!) +
                  '?section=' +
                  e.area +
                  (e.body.player ? '&detail=' + e.body.player : '')
                }
              >
                {local(e.created_at, t.intl)} · {e.body.player} {e.body.text || e.kind} ·{' '}
                {t[e.state as keyof typeof t] ?? e.state} ↗
              </a>
              {e.decisions?.map((d, i) => (
                <a
                  key={i}
                  href={
                    path(l.books.find((b) => b.id === e.book_id)!) +
                    '?section=' +
                    e.area +
                    '&stand=' +
                    d.stand +
                    '#entry-' +
                    e.id
                  }
                >
                  {t[d.status as keyof typeof t] ?? d.status} · {d.note} ↗
                </a>
              ))}
              <button className="btn small" onClick={() => send({ op: 'revoke', entry: e.id })}>
                {t.revoke}
              </button>
            </div>
          ))}
        </section>
      )}
      <div className="fm-card fm-stack">
        <h2>{t.shortView}</h2>
        <Importer send={send} />
        {l.personal && (
          <>
            <h3>
              {clubName(l.personal)} · {l.personal.day}
            </h3>
            <QuickView data={l.personal} />
            <div className="fm-row">
              <button className="btn" onClick={() => exportJson(l.personal)}>
                JSON ↓
              </button>
              <button
                className="btn"
                onClick={() => {
                  if (confirm(t.personalDeleteSavedPackage)) void send({ op: 'personal', packet: null });
                }}
              >
                {t.remove}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
