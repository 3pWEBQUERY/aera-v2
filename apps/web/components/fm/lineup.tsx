'use client';
import { useEffect, useState } from 'react';
import type { Book, Entry, Frame, Magazine, Player } from '@aera/core/fm';
import { useMessages } from '../i18n';
import { download, type Send } from './common';

// Export only text and neutral shirts. Local photographs never enter this canvas.
function graphic(b: Book, f: Frame, names: string[], story: boolean, formation = '4-3-3') {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = story ? 1920 : 1350;
  const g = c.getContext('2d')!;
  g.fillStyle = b.color;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(0,0,0,.42)';
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.fillStyle = 'white';
  g.font = '600 28px sans-serif';
  g.fillText('OVATEO   /   ' + f.season + '    ·    #' + f.episode, 540, 100);
  g.font = 'bold 68px sans-serif';
  g.fillText(b.title, 540, 207, 940);
  const lines = names.length ? [1, ...formation.split('-').map(Number)].reverse() : [];
  if (names.length) {
    g.strokeStyle = '#ffffff88';
    g.lineWidth = 4;
    g.strokeRect(60, 304, 960, c.height - 500);
    g.beginPath();
    g.moveTo(60, c.height / 2 + 54);
    g.lineTo(1020, c.height / 2 + 54);
    g.stroke();
    let n = 11;
    lines.forEach((size, i) => {
      n -= size;
      for (let j = 0; j < size; j++) {
        const x = 60 + (960 * (j + 0.5)) / size,
          y = 300 + ((i + 0.5) * (c.height - 500)) / lines.length;
        g.fillStyle = 'white';
        g.beginPath();
        g.arc(x, y - 24, 32, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#132022';
        g.font = 'bold 30px sans-serif';
        g.fillText(String(n + j + 1), x, y - 14);
        g.fillStyle = 'white';
        g.font = '600 28px sans-serif';
        g.fillText(names[n + j] ?? '–', x, y + 48, 920 / size - 12);
      }
    });
  } else {
    const words = (f.editorial.teaser || b.description || b.title).split(/\s+/);
    g.font = 'bold 72px sans-serif';
    let line = '',
      y = c.height * 0.4;
    for (const w of words) {
      if (g.measureText(line + ' ' + w).width > 925) {
        g.fillText(line, 540, y, 935);
        line = '';
        y += 84;
        if (y > c.height - 280) break;
      }
      line += ' ' + w;
    }
    if (y <= c.height - 280) g.fillText(line, 540, y, 935);
  }
  g.font = 'bold 34px sans-serif';
  g.fillStyle = 'white';
  g.fillText('@' + b.handle + '   /   ' + f.day, 540, c.height - 89);
  c.toBlob((blob) => {
    if (blob) download(blob, b.slug + (story ? '-story' : '-feed') + '.png');
  });
}
export function keepsake(book: Book, frame: Frame, player: string, label: string, start: string) {
  // No account, sponsor name, portrait, token or payment data is exported.
  graphic(
    book,
    {
      ...frame,
      editorial: { ...frame.editorial, teaser: label + ' · ' + player + ' · ' + start + ' – ' + frame.day },
    },
    [],
    false,
  );
}
export function PreviewCard({ frame, book }: { frame: Frame; book: Book }) {
  return (
    <div className="fm-row">
      {[false, true].map((s) => (
        <button
          type="button"
          className="btn small"
          key={String(s)}
          onClick={() => graphic(book, frame, [], s)}
        >
          {s ? 'Story' : 'Feed'} · PNG ↓
        </button>
      ))}
    </div>
  );
}
export function Pitch({
  players,
  formation = '4-3-3',
  captain,
  images = {},
  onPick,
}: {
  players: Player[];
  formation?: string;
  captain?: string;
  images?: Record<string, string>;
  onPick?: (id: string) => void;
}) {
  const sizes = [1, ...formation.split('-').map(Number)];
  let first = 0;
  const rows = sizes.map((n, index) => {
    const row = players.slice(first, first + n);
    first += n;
    return (
      <div key={index}>
        {row.map((p) => (
          <button title={p.name} key={p.id} type="button" onClick={() => onPick?.(p.id)} disabled={!onPick}>
            {images[p.id] ? (
              <img src={images[p.id]} alt="" />
            ) : (
              <i>{p.id === captain ? 'C' : p.position?.slice(0, 3) || '·'}</i>
            )}
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    );
  });
  return <div className="fm-pitch">{rows.reverse()}</div>;
}
export function Lineup({ v, send, signed }: { v: Magazine; send: Send; signed: boolean }) {
  const { fm: t } = useMessages();
  const f = v.frames.at(-1)!;
  const [formation, setFormation] = useState(v.shared?.formation ?? '4-3-3'),
    [best, setBest] = useState(!!v.shared?.best),
    [ids, set] = useState(v.shared?.players ?? []),
    [captain, choose] = useState(v.shared?.captain ?? ''),
    [share, setShare] = useState(''),
    [images, setImages] = useState<Record<string, string>>({});
  useEffect(
    () => () => {
      Object.values(images).forEach((v) => URL.revokeObjectURL(v));
    },
    [images],
  );
  const [search, findPlayer] = useState('');
  const pool = new Map(
    v.lineupPool?.players.map((row) => [row.current.player.id, best ? row.best : row.current]),
  );
  const teams = v.lineupPool?.teams ?? [];
  const matching = [...pool.values()].filter(
    ({ player: p }) =>
      !search || [p.name, p.id, p.position].join(' ').toLowerCase().includes(search.toLowerCase()),
  );
  const [limit, more] = useState(100);
  const players = ids.flatMap((id) => pool.get(id)?.player ?? []);
  const toggle = (id: string) => {
    if (captain === id) choose('');
    set((old) => (old.includes(id) ? old.filter((p) => p !== id) : old.length < 18 ? [...old, id] : old));
  };
  const load = (a: Entry) => {
    set(a.players);
    choose(a.captain ?? '');
    setFormation(a.formation ?? '4-3-3');
    setBest(a.best);
  };
  // A shared selection can be read even when the creator has disabled guest editing.
  if (v.shared && !signed)
    return (
      <section className="fm-split">
        <article className="fm-card fm-stack">
          <h2>
            {t.lineup} · {formation}
          </h2>
          <p>
            {t.captain} · {players.find((p) => p.id === captain)?.name}
          </p>
          <ol>
            {players.slice(0, 11).map((p) => (
              <li key={p.id}>
                {p.name} · {p.position || '–'}
              </li>
            ))}
          </ol>
          <p>
            {t.labelBench}{' '}
            {players
              .slice(11)
              .map((p) => p.name)
              .join(', ') || '–'}
          </p>
        </article>
        <Pitch players={players} formation={formation} captain={captain} />
      </section>
    );
  const complete = ids.length === players.length && ids.length >= 11 && ids.slice(0, 11).includes(captain);
  return (
    <div className="fm-split">
      <article className="fm-card fm-stack">
        <h2>{t.lineup}</h2>
        <div className="fm-row">
          <select
            aria-label={t.tactic}
            value={formation}
            onChange={(e) => setFormation(e.target.value as typeof formation)}
          >
            {['4-3-3', '4-4-2', '3-5-2', '4-2-3-1'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label className="fm-check">
            <input type="checkbox" checked={best} onChange={() => setBest(!best)} />
            {t.labelBestRecordedLeagueRating}{' '}
          </label>
        </div>
        <select
          aria-label={t.labelTeamTemplate}
          value=""
          onChange={(e) => {
            const source = teams.find((x) => x.id === e.target.value);
            if (source) {
              set(source.players);
              choose('');
            }
          }}
        >
          <option value="">{t.labelLoadTeamTemplate}</option>
          {teams.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name} · {h.day}
            </option>
          ))}
        </select>
        <p>{t.labelPickInOrderGoalDefence}</p>
        <label className="fm-field">
          {t.player} · {matching.length}
          <input
            type="search"
            value={search}
            onChange={(e) => {
              findPlayer(e.target.value);
              more(100);
            }}
          />
        </label>
        <div className="fm-choices">
          {matching.slice(0, limit).map(({ player: p, rating, day }) => (
            <label className="fm-check" key={p.id}>
              <input type="checkbox" checked={ids.includes(p.id)} onChange={() => toggle(p.id)} />
              {p.name} · {p.position} · {rating < 0 ? '–' : rating} · {day}
            </label>
          ))}
        </div>
        {matching.length > limit && (
          <button type="button" className="btn" onClick={() => more(limit + 100)}>
            + {Math.min(100, matching.length - limit)} · {t.squad}
          </button>
        )}
        <label>
          {t.captain}
          <select value={captain} onChange={(e) => choose(e.target.value)}>
            <option value="">{t.select}</option>
            {players.slice(0, 11).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.labelLocalImagesPlayerIDPng}{' '}
          <input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
                .slice(0, 30)
                .filter(
                  (f) => f.size < 3000000 && ['image/png', 'image/jpeg', 'image/webp'].includes(f.type),
                );
              setImages(Object.fromEntries(files.map((f) => [f.name.split('.')[0], URL.createObjectURL(f)])));
            }}
          />
        </label>
        {signed && (
          <button
            className="btn primary"
            disabled={!complete}
            onClick={() =>
              send({
                op: 'entry',
                kind: 'lineup',
                book: v.book.id,
                stand: f.id,
                body: { players: ids, captain, formation, best },
              })
            }
          >
            {t.save}
          </button>
        )}
      </article>
      <div className="fm-stack">
        <Pitch players={players} formation={formation} captain={captain} images={images} onPick={toggle} />
        <p>
          {t.labelBench}{' '}
          {players
            .slice(11)
            .map((p) => p.name)
            .join(', ') || '–'}
        </p>
        <div className="fm-row">
          {[false, true].map((story) => (
            <button
              className="btn"
              disabled={!complete}
              key={String(story)}
              onClick={() =>
                graphic(
                  v.book,
                  f,
                  players.map((p) => p.name + (p.id === captain ? ' ©' : '')),
                  story,
                  formation,
                )
              }
            >
              {story ? 'Story' : 'Feed'} ↓
            </button>
          ))}
        </div>
        {v.entries
          .filter((e) => e.kind === 'lineup')
          .map((e) => (
            <div key={e.id} className="fm-card fm-stack">
              <p>
                {e.body.formation} · {e.body.players.filter((id) => ids.includes(id)).length}{' '}
                {t.labelInCommon}{' '}
              </p>
              <p>
                {e.body.players
                  .map((id) => pool.get(id)?.player.name)
                  .filter(Boolean)
                  .join(', ')}
              </p>
              <div className="fm-row">
                <button className="btn small" onClick={() => load(e.body)}>
                  {t.select}
                </button>
                <button
                  className="btn small"
                  onClick={async () => {
                    const r = await send({ op: 'share', entry: e.id });
                    if (r?.token)
                      setShare(
                        location.origin +
                          location.pathname +
                          '?section=lineup&share=' +
                          r.token +
                          '&stand=' +
                          (v.index.find((row) => row.id === e.snapshot_id)?.lineage ?? f.lineage),
                      );
                  }}
                >
                  {t.share}
                </button>
                <button
                  className="btn small"
                  onClick={() => {
                    setShare('');
                    void send({ op: 'revoke', entry: e.id });
                  }}
                >
                  {t.revoke}
                </button>
              </div>
            </div>
          ))}
        {share && <input aria-label={t.share} readOnly value={share} onFocus={(e) => e.target.select()} />}
      </div>
    </div>
  );
}
