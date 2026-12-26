import { useState } from 'react';
import { carryPictures, facilityFields } from '@aera/core/fm';
import type { Edition, Frame, Ground } from '@aera/core/fm';
import { useMessages } from '../i18n';
import { uploadMedia } from '@/lib/upload';
import { mediaPath } from '@/lib/images';
import { Field } from './common';
import { foldName } from '@/lib/fm-analysis';
import { portraitNames, venueId } from '@/lib/fm-pictures';
import { PicturePack } from './picture-pack';

const pictures = ['stadiumPhoto', 'trainingPhoto', 'crest'] as const;
type Asset = (typeof pictures)[number];
type Pictures = Partial<Record<Asset, string>>;
const accept = 'image/png,image/jpeg,image/webp';
const strings = ['city', 'surface', 'training', 'stationStory', 'residence', 'coachAwards'] as const;
type Portraits = NonNullable<Edition['portraits']>;
type Venues = NonNullable<Edition['venues']>;
export function readDesk(data: FormData) {
  const files = JSON.parse(String(data.get('desk') || '{}')) as {
    pictures: Pictures;
    venues: Venues;
    portraits: Portraits;
    favourites: string[];
  };
  const ground: Ground = { ...files.pictures };
  for (const field of strings) {
    const v = String(data.get('ground.' + field) ?? '').trim();
    if (v) ground[field] = v;
  }
  for (const k of ['capacity', 'opened', ...facilityFields] as const)
    if (data.get('ground.' + k)) ground[k] = Number(data.get('ground.' + k));
  return {
    ground: Object.keys(ground).length ? ground : undefined,
    afterword: String(data.get('afterword') ?? '').trim() || undefined,
    venues: files.venues?.length ? files.venues : undefined,
    portraits: files.portraits?.length ? files.portraits : undefined,
    favourites: files.favourites?.length ? files.favourites : undefined,
  };
}

export function PhotoDesk({ f, frames }: { f: Frame; frames: Frame[] }) {
  const { fm: t } = useMessages();
  const g = f.editorial.ground;
  const [photos, change] = useState<Pictures>(() => Object.fromEntries(pictures.map((k) => [k, g?.[k]])));
  const [portraits, save] = useState<Portraits>(f.editorial.portraits ?? []);
  const [favourites, pick] = useState(f.editorial.favourites ?? []);
  const venues = new Map(
    f.data.matches.filter((m) => m.stadium).map((m) => [venueId(m), { home: m.home, stadium: m.stadium! }]),
  );
  const [stadiums, saveVenues] = useState<Venues>(f.editorial.venues ?? []);
  const [selected, visit] = useState('');
  const site = selected || venues.keys().next().value;
  const shot = stadiums.find((v) => venueId(v) === site);
  const [busy, pending] = useState(false);
  const [notice, say] = useState('');
  const [search, find] = useState('');
  const [limit, more] = useState(48);
  const prev = frames.findLast(
    (a) => a.day < f.day && a.data.club === f.data.club && a.release_at && !a.withdrawn_at,
  );
  const team = new Map(f.data.players.map((p) => [p.id, p]));
  const club = f.data.clubs.find((c) => c.id === f.data.club);
  const labels = { stadiumPhoto: t.stadium, trainingPhoto: t.trainingFM, crest: t.crestFM };
  function reuse() {
    if (!prev) return;
    const old = carryPictures(prev.data, f.data, prev.editorial);
    change(Object.fromEntries(pictures.map((k) => [k, photos[k] || old.ground?.[k]])));
    const existing = new Set(stadiums.map(venueId));
    saveVenues(
      [
        ...stadiums,
        ...(old.venues ?? []).filter((v) => venues.has(venueId(v)) && !existing.has(venueId(v))),
      ].slice(0, 64),
    );
    const used = new Set(portraits.map((p) => p.player));
    save([...portraits, ...(old.portraits ?? []).filter((row) => !used.has(row.player))].slice(0, 120));
  }
  async function upload(input: HTMLInputElement, field?: Asset | 'venue', player?: string) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length || busy) return;
    pending(true);
    const seen = new Set<string>(),
      bank = new Map(portraits.map((p) => [p.player, p.image]));
    const byFilename = portraitNames(f.data);
    let skipped = 0;
    try {
      for (const [index, file] of files.entries()) {
        const id = player ?? (field ? '' : (byFilename(file.name) ?? ''));
        if (
          !accept.split(',').includes(file.type) ||
          (!field && (!team.has(id) || seen.has(id) || (!bank.has(id) && bank.size >= 120)))
        ) {
          skipped++;
          continue;
        }
        say(index + 1 + ' / ' + files.length + ' …');
        seen.add(id);
        try {
          const image = await uploadMedia(file, { kind: 'image', purpose: 'public_image' });
          if (field === 'venue') {
            if (site && venues.has(site))
              saveVenues([
                ...stadiums.filter((v) => venueId(v) !== site),
                { ...venues.get(site)!, image: image.id },
              ]);
          } else if (field) change((p) => ({ ...p, [field]: image.id }));
          else {
            bank.set(id, image.id);
            save([...bank].map(([player, image]) => ({ player, image })));
          }
        } catch {
          skipped++;
        }
      }
      say(
        skipped
          ? t.skippedPhoto + ' · ' + skipped + ' / ' + files.length + ' · ' + t.setupCheckTheImageAndUpload
          : '✓ ' + files.length,
      );
    } finally {
      pending(false);
    }
  }
  const fields = {
    city: t.cityFM,
    surface: t.surfaceFM,
    training: t.trainingFM,
    stationStory: t.stationStory,
    residence: t.residence,
    coachAwards: t.coachAwards,
  };
  const max = { city: 80, surface: 80, training: 420, stationStory: 1500, residence: 120, coachAwards: 300 };
  const list = [...team.values()].filter((p) =>
    foldName([p.id, p.name, p.position].join(' ')).includes(foldName(search)),
  );
  return (
    <details className="fm-inset fm-desk">
      <summary>
        {t.photoDesk} · {portraits.length} / {team.size}
      </summary>
      <input
        type="hidden"
        name="desk"
        value={JSON.stringify({ pictures: photos, portraits, favourites, venues: stadiums })}
      />
      <div className="fm-stack">
        <p>{t.rightsFM}</p>
        {f.data.game === 'FM27' && (
          <PicturePack
            data={f.data}
            busy={busy}
            pending={pending}
            room={{ players: 120 - portraits.length, venues: 64 - stadiums.length }}
            exists={(target) => {
              if (target.kind === 'player') return portraits.some((p) => p.player === target.player);
              if (target.kind === 'venue') return stadiums.some((v) => venueId(v) === venueId(target));
              return !!photos[target.kind];
            }}
            apply={(target, image) => {
              if (target.kind === 'player') save((rows) => [...rows, { player: target.player, image }]);
              else if (target.kind === 'venue')
                saveVenues((rows) => [...rows, { home: target.home, stadium: target.stadium, image }]);
              else change((current) => ({ ...current, [target.kind]: image }));
            }}
          />
        )}
        {prev && (
          <button className="btn small" type="button" disabled={busy} onClick={reuse}>
            {t.copyPhoto} · #{prev.episode}
          </button>
        )}
        <fieldset disabled={busy} className="fm-stack">
          <legend>{t.groundGuide}</legend>
          {pictures.map((k) => (
            <div key={k} className="fm-stack">
              <label className="fm-field">
                {labels[k]}
                <input type="file" accept={accept} onChange={(ev) => void upload(ev.currentTarget, k)} />
              </label>
              {photos[k] && (
                <div className="fm-row">
                  <img src={mediaPath(photos[k])} width={106} alt={labels[k]} />
                  <button
                    className="btn small"
                    type="button"
                    onClick={() => change({ ...photos, [k]: undefined })}
                  >
                    {t.remove} · {labels[k]}
                  </button>
                </div>
              )}
            </div>
          ))}
          {site && (
            <div className="fm-stack">
              <label className="fm-field">
                {t.placesFM} · {stadiums.length} / 64
                <select value={site} onChange={(ev) => visit(ev.target.value)}>
                  {[...venues].map(([key, v]) => (
                    <option key={key} value={key}>
                      {stadiums.some((s) => venueId(s) === key) ? '✓ ' : ''}
                      {v.stadium} · {v.home}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fm-field">
                {t.groundGuide} · {venues.get(site)?.stadium}
                <input
                  type="file"
                  disabled={stadiums.length >= 64 && !shot}
                  accept={accept}
                  onChange={(ev) => void upload(ev.currentTarget, 'venue')}
                />
              </label>
              {shot && (
                <div className="fm-row">
                  <img width={106} alt={shot.stadium} src={mediaPath(shot.image)} />
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => saveVenues(stadiums.filter((v) => venueId(v) !== site))}
                  >
                    {t.remove} · {shot.stadium}
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="fm-grid">
            <Field
              type="number"
              label={t.capacity}
              name="ground.capacity"
              initial={g?.capacity ?? club?.stadiumCapacity}
              min={1}
              max={500000}
            />
            <Field
              type="number"
              label={t.opened}
              name="ground.opened"
              initial={g?.opened}
              min={1800}
              max={9999}
            />
          </div>
          <div className="fm-grid">
            {facilityFields.map((k) => (
              <Field
                key={k}
                type="number"
                name={'ground.' + k}
                label={t[k] + ' · 1–10'}
                initial={g?.[k]}
                min={1}
                max={10}
              />
            ))}
          </div>
          {strings.map((k) => (
            <Field
              key={k}
              label={fields[k]}
              name={'ground.' + k}
              initial={g?.[k]}
              type={max[k] > 300 ? 'area' : 'text'}
              max={max[k]}
            />
          ))}
        </fieldset>
        <Field
          label={t.finalWord}
          hint={t.player + ' · @[p1]'}
          name="afterword"
          type="area"
          initial={f.editorial.afterword}
          max={3000}
        />
        {!!team.size && (
          <fieldset className="fm-stack" disabled={busy}>
            <legend>
              {t.portraits} · {portraits.length} / 120
            </legend>
            <label className="fm-field">
              {t.idFiles}
              <input multiple type="file" accept={accept} onChange={(ev) => void upload(ev.currentTarget)} />
            </label>
            <label className="fm-field">
              {t.search}
              <input
                type="search"
                value={search}
                onChange={(ev) => find(ev.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault();
                }}
              />
            </label>
            <small>
              {t.picks} · {favourites.length} / 8
            </small>
            <div className="fm-desk-scroll">
              {list.slice(0, limit).map((p) => {
                const row = portraits.find((r) => r.player === p.id);
                return (
                  <div key={p.id} className="fm-stack">
                    <label className="fm-check">
                      <input
                        type="checkbox"
                        checked={favourites.includes(p.id)}
                        disabled={favourites.length >= 8 && !favourites.includes(p.id)}
                        onChange={(e) =>
                          pick(
                            e.target.checked ? [...favourites, p.id] : favourites.filter((id) => id !== p.id),
                          )
                        }
                      />
                      ★ {p.name} · {p.position} #{p.id}
                    </label>
                    {row && (
                      <div className="fm-row">
                        <img width={54} src={mediaPath(row.image)} alt={p.name} />
                        <button
                          className="btn small"
                          type="button"
                          onClick={() => save(portraits.filter((r) => r !== row))}
                        >
                          {t.remove}
                        </button>
                      </div>
                    )}
                    <input
                      type="file"
                      aria-label={t.portraits + ' · ' + p.name + ' #' + p.id}
                      accept={accept}
                      onChange={(ev) => void upload(ev.currentTarget, undefined, p.id)}
                    />
                  </div>
                );
              })}
              {list.length > limit && (
                <button type="button" className="btn" onClick={() => more(limit + 48)}>
                  + {Math.min(list.length - limit, 48)}
                </button>
              )}
              {!list.length && <p>{t.noResults}</p>}
            </div>
          </fieldset>
        )}
        <p role="status">{notice}</p>
        {busy && <progress aria-label={t.photoDesk} />}
      </div>
    </details>
  );
}
