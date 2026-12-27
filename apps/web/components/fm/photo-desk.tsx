import { useRef, useState } from 'react';
import { carryPictures, facilityFields, maxBackgroundImages, portraitStyle } from '@aera/core/fm';
import { homePhoto, gamePhoto, stadiumPack, stadiumSrc } from '@aera/core/fm-stadiums';
import { uploadProblem } from '@aera/core/uploads';
import type { Book, Edition, Frame, Ground, TeamImages } from '@aera/core/fm';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { uploadMedia } from '@/lib/upload';
import { mediaPath } from '@/lib/images';
import { Field, form, options, type Send } from './common';
import { StadiumCredit } from './stadium-credit';
import { foldName } from '@/lib/fm-analysis';
import { portraitNames, venueId } from '@/lib/fm-pictures';
import { PicturePack } from './picture-pack';
import { TeamSuggestions } from './team-art';
import { PortraitDesk } from './portrait-desk';
import { demoBook } from './photography';

const pictures = ['stadiumPhoto', 'trainingPhoto', 'crest'] as const;
type Asset = (typeof pictures)[number];
type Pictures = Partial<Record<Asset, string>>;
const accept = 'image/png,image/jpeg,image/webp';
const strings = ['city', 'surface', 'training', 'stationStory', 'residence', 'coachAwards'] as const;
type Portraits = NonNullable<Edition['portraits']>;
type Venues = NonNullable<Edition['venues']>;
function ImagePicker({
  label,
  filled,
  pick,
  disabled,
}: {
  label: string;
  filled?: boolean;
  pick: (field: HTMLInputElement) => void;
  disabled?: boolean;
}) {
  const { fm: t } = useMessages();
  return (
    <label className="fm-image-picker">
      <Icon name="upload" size={17} />
      {filled ? t.imageReplace : t.imageUpload}
      <input
        type="file"
        aria-label={label}
        disabled={disabled}
        accept={accept}
        onChange={(event) => pick(event.currentTarget)}
      />
    </label>
  );
}
export function readDesk(data: FormData, original?: Edition) {
  const files = JSON.parse(String(data.get('desk') || '{}')) as {
    pictures: Pictures;
    venues: Venues;
    portraits: Portraits;
    portraitStyle?: Edition['portraitStyle'];
    favourites: string[];
    hidden?: boolean;
    photoSelection: string[];
  };
  const ground: Ground = { ...original?.ground };
  for (const k of pictures) {
    if (files.pictures[k]) ground[k] = files.pictures[k];
    else delete ground[k];
  }
  if (files.hidden) ground.hideStadiumPack = true;
  else delete ground.hideStadiumPack;
  for (const field of strings) {
    const v = String(data.get('ground.' + field) ?? '').trim();
    if (v) ground[field] = v;
  }
  for (const k of ['capacity', 'opened', ...facilityFields] as const)
    if (data.get('ground.' + k)) ground[k] = Number(data.get('ground.' + k));
  return {
    ground: Object.keys(ground).length ? ground : undefined,
    afterword: original ? original.afterword : String(data.get('afterword') ?? '').trim() || undefined,
    venues: files.venues?.length ? files.venues : undefined,
    photoSelection: files.photoSelection?.length ? files.photoSelection : undefined,
    portraits: files.portraits?.length ? files.portraits : undefined,
    portraitStyle: files.portraitStyle,
    favourites: files.favourites?.length ? files.favourites : undefined,
  };
}

function StadiumLibrary({ f }: { f?: Frame }) {
  const { fm: t } = useMessages();
  const [term, search] = useState('');
  const [open, expand] = useState(false);
  const matched = new Set(f?.data.matches.map((m) => gamePhoto(f.data, m)?.slug));
  if (f) matched.add(homePhoto(f.data)?.slug);
  matched.delete(undefined);
  const items = stadiumPack
    .filter((p) => foldName([p.stadium, ...Object.values(p.teams)].join(' ')).includes(foldName(term)))
    .sort(
      (a, b) =>
        Number(matched.has(b.slug)) - Number(matched.has(a.slug)) ||
        a.stadium.localeCompare(b.stadium, t.intl),
    );
  return (
    <details className="fm-card fm-stadium-library" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        FM27 · {t.stadiumLibrary} · {stadiumPack.length}
        {matched.size > 0 && ' · ' + t.photoAuto + ' ' + matched.size}
      </summary>
      {open && (
        <div className="fm-stack">
          <label className="fm-field">
            {t.club} / {t.stadium}
            <input type="search" value={term} onChange={(e) => search(e.target.value)} />
          </label>
          {!items.length && <p>{t.noResults}</p>}
          <div className="fm-library-list">
            {items.map((p) => (
              <article key={p.slug}>
                <img loading="lazy" width={320} height={164} src={stadiumSrc(p)} alt={p.stadium} />
                <strong>
                  {matched.has(p.slug) && '✓ '}
                  {p.stadium}
                </strong>
                <span>{[...new Set(Object.values(p.teams))].join(' · ')}</span>
                <StadiumCredit photo={p} />
              </article>
            ))}
          </div>
        </div>
      )}
    </details>
  );
}

export function ImageStudio({
  images,
  frames,
  book,
  send,
  busy,
  uploading,
  start,
}: {
  images?: TeamImages;
  frames: Frame[];
  book: Book;
  send: Send;
  busy: boolean;
  uploading: (active: boolean) => void;
  start: () => void;
}) {
  const { fm: t } = useMessages();
  const [selected, choose] = useState('');
  const available = frames.filter((row) => !row.withdrawn_at && !row.scheduled_at);
  const f = available.find((row) => row.id === selected) ?? available.at(-1);
  if (!f)
    return (
      <div className="fm-stack">
        <div className="fm-card fm-stack">
          <h2>{t.photosFM}</h2>
          <p>{t.imagesDraft}</p>
          <div>
            <button type="button" className="btn primary" onClick={start}>
              {t.import} →
            </button>
          </div>
        </div>
        <StadiumLibrary />
      </div>
    );
  const save = async (data: FormData) => {
    if (busy) return;
    const input = { ...f.editorial, ...readDesk(data, f.editorial) };
    const result = await send({ op: 'edit', book: book.id, stand: f.id, episode: f.episode, input });
    if (result?.id) choose(result.id);
  };
  return (
    <div className="fm-stack">
      <div className="fm-line">
        <h2>
          {t.photosFM} · {f.data.clubs.find((c) => c.id === f.data.club)?.name} ·{' '}
          {f.release_at ? '#' + f.episode : t.draft}
        </h2>
        <select disabled={busy} aria-label={t.episode} value={f.id} onChange={(e) => choose(e.target.value)}>
          {options(available).map(([v, k]) => (
            <option key={v} value={v}>
              {k}
            </option>
          ))}
        </select>
      </div>
      <StadiumLibrary f={f} />
      <form className="fm-card fm-stack fm-image-studio" key={f.id} onSubmit={form(save)}>
        <PhotoDesk f={f} frames={frames} book={book} images={images} uploading={uploading} />
        <div className="fm-line fm-desk-save">
          <small>{t.uploadGuide}</small>
          <button className="btn primary" disabled={busy}>
            {f.release_at ? t.issueSaveAsNewVersion : t.save}
          </button>
        </div>
      </form>
    </div>
  );
}

export function PhotoDesk({
  images,
  book,
  f,
  frames,
  uploading,
}: {
  images?: TeamImages;
  book: Book;
  f: Frame;
  frames: Frame[];
  uploading?: (active: boolean) => void;
}) {
  const { fm: t } = useMessages();
  const g = f.editorial.ground;
  const [photos, change] = useState<Pictures>(() => Object.fromEntries(pictures.map((k) => [k, g?.[k]])));
  const [hidden, hide] = useState(g?.hideStadiumPack ?? false);
  const [section, setSection] = useState<'club' | 'portraits' | 'backdrops' | 'pack' | 'suggestions'>('club');
  const toolbar = useRef<HTMLDivElement>(null);
  function switchTo(tab: typeof section) {
    setSection(tab);
    // Keep the complete row of image controls below the fixed Studio navigation.
    toolbar.current?.scrollIntoView({ block: 'nearest' });
  }
  const [chosen, select] = useState(f.editorial.photoSelection ?? []);
  const separate = !!uploading;
  const builtIn = hidden || photos.stadiumPhoto ? undefined : homePhoto(f.data);
  const [portraits, save] = useState<Portraits>(f.editorial.portraits ?? []);
  const [style, setStyle] = useState(f.editorial.portraitStyle);
  const [favourites, pick] = useState(f.editorial.favourites ?? []);
  const venues = new Map(
    f.data.matches.filter((m) => m.stadium).map((m) => [venueId(m), { home: m.home, stadium: m.stadium! }]),
  );
  const names = new Map(f.data.matches.map((m) => [venueId(m), gamePhoto(f.data, m)?.stadium ?? m.stadium]));
  const [stadiums, saveVenues] = useState<Venues>(f.editorial.venues ?? []);
  const [selected, visit] = useState('');
  const site = selected || venues.keys().next().value;
  const shot = stadiums.find((v) => venueId(v) === site);
  const match = f.data.matches.find((m) => m.stadium && venueId(m) === site);
  const fallback = !hidden && !shot && match ? gamePhoto(f.data, match) : undefined;
  const [busy, setBusy] = useState(false);
  function pending(active: boolean) {
    setBusy(active);
    uploading?.(active);
  }
  const [notice, say] = useState('');
  const [search, find] = useState('');
  const [missing, filterMissing] = useState(false);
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
    if (!style && old.portraitStyle) setStyle(old.portraitStyle);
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
  async function upload(input: HTMLInputElement, field?: Asset | 'venue' | 'background', player?: string) {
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
          uploadProblem('image', file) ||
          (!field && (!team.has(id) || seen.has(id) || (!bank.has(id) && bank.size >= 120)))
        ) {
          skipped++;
          continue;
        }
        say(index + 1 + ' / ' + files.length + ' …');
        seen.add(id);
        try {
          const safe = new File([file], 'bild.' + file.type.slice(6), { type: file.type });
          const image = await uploadMedia(safe, { kind: 'image', purpose: 'public_image' });
          if (field === 'background') {
            const current = style ?? portraitStyle.parse({});
            setStyle({
              ...current,
              custom: [...new Set([...current.custom, image.id])].slice(0, maxBackgroundImages),
            });
          } else if (field === 'venue') {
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
  const own = new Set(portraits.map((p) => p.player));
  const suggestions = (f.teamMatches ?? []).filter(
    ({ player, image }) => images?.[image] && (player ? !own.has(player) : !photos.crest),
  );
  const chosenImages = suggestions.filter(({ image }) => chosen.includes(image));
  const photoSelection = chosenImages.map(({ image }) => image);
  const badge = chosenImages.find(({ player }) => !player);
  const auto = new Map(chosenImages.filter((m) => m.player).map((m) => [m.player, images![m.image]!]));
  const byPlayer = new Map(portraits.map((p) => [p.player, mediaPath(p.image)]));
  for (const [id, item] of auto) if (id) byPlayer.set(id, item.src);
  const pictured = own.size + auto.size;
  const list = [...team.values()].filter(
    (p) =>
      (!missing || (!own.has(p.id) && !auto.has(p.id))) &&
      foldName([p.id, p.identity, p.name, p.position].join(' ')).includes(foldName(search)),
  );
  return (
    <details className="fm-inset fm-desk" open={separate ? true : undefined}>
      <summary>
        {t.photoDesk} · {pictured} / {team.size}
      </summary>
      <input
        type="hidden"
        name="desk"
        value={JSON.stringify({
          pictures: photos,
          portraits,
          portraitStyle: style,
          favourites,
          venues: stadiums,
          hidden,
          photoSelection,
        })}
      />
      <div className="fm-stack">
        {separate && (
          <div className="fm-row fm-asset-modes" ref={toolbar}>
            <button
              type="button"
              className="btn small"
              disabled={busy}
              aria-pressed={section === 'club'}
              onClick={() => switchTo('club')}
            >
              <Icon name="shield" size={17} />
              {t.club} / {t.stadium}
            </button>
            {!!team.size && (
              <button
                type="button"
                className="btn small"
                disabled={busy}
                aria-pressed={section === 'portraits'}
                onClick={() => switchTo('portraits')}
              >
                <Icon name="camera" size={17} />
                {t.portraits} · {pictured}/{team.size}
              </button>
            )}
            {!!team.size && (
              <button
                type="button"
                className="btn small"
                disabled={busy}
                aria-pressed={section === 'backdrops'}
                onClick={() => switchTo('backdrops')}
              >
                <Icon name="picture" size={17} />
                {t.portraitBackgrounds}
              </button>
            )}
            {suggestions.length > 0 && (
              <button
                type="button"
                className="btn small"
                disabled={busy}
                aria-pressed={section === 'suggestions'}
                onClick={() => switchTo('suggestions')}
              >
                <Icon name="picture" size={17} />
                {t.imageSuggestions} · {suggestions.length}
              </button>
            )}
            {f.data.game === 'FM27' && (
              <button
                type="button"
                className="btn small"
                disabled={busy}
                aria-pressed={section === 'pack'}
                onClick={() => switchTo('pack')}
              >
                <Icon name="upload" size={17} />
                FM27 · {t.import}
              </button>
            )}
          </div>
        )}
        {images &&
          suggestions.length > 0 &&
          (!separate || section === 'suggestions' ? (
            <TeamSuggestions
              images={images}
              matches={suggestions}
              selection={photoSelection}
              change={select}
              busy={busy}
            />
          ) : (
            section !== 'pack' &&
            section !== 'backdrops' && (
              <button
                className="fm-team-strip"
                type="button"
                disabled={busy}
                onClick={() => switchTo('suggestions')}
              >
                <span aria-hidden="true">
                  {suggestions.slice(0, 4).map(({ image }) => (
                    <img width={44} height={44} alt="" key={image} src={images[image]!.src} />
                  ))}
                </span>
                <strong>
                  {t.photoAuto} · {suggestions.length}
                </strong>
                <span>{t.imageSuggestions} →</span>
              </button>
            )
          ))}
        {(!separate || (section !== 'suggestions' && section !== 'backdrops')) && (
          <small>{t.rightsFM} PNG · JPEG · WebP · 15 MB</small>
        )}
        {!!team.size && (!separate || section === 'backdrops') && (
          <PortraitDesk
            f={f}
            demo={demoBook(book)}
            photos={byPlayer}
            value={style}
            change={setStyle}
            busy={busy}
            separate={separate}
            upload={
              <ImagePicker
                label={t.finishCustom}
                pick={(input) => void upload(input, 'background')}
                disabled={(style?.custom.length ?? 0) >= maxBackgroundImages}
              />
            }
          />
        )}
        {f.data.game === 'FM27' && (
          <div hidden={separate && section !== 'pack'}>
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
          </div>
        )}
        {prev && (
          <button className="btn small" type="button" disabled={busy} onClick={reuse}>
            {t.copyPhoto} · #{prev.episode}
          </button>
        )}
        <fieldset hidden={separate && section !== 'club'} disabled={busy} className="fm-stack">
          <legend>{t.groundGuide}</legend>
          {f.data.game === 'FM27' && (
            <label className="fm-check">
              <input type="checkbox" checked={!hidden} onChange={(event) => hide(!event.target.checked)} />
              {t.useStadiumPack}
            </label>
          )}
          <div className="fm-asset-grid">
            {pictures.map((k) => (
              <div key={k} className="fm-stack fm-asset">
                <strong>{labels[k]}</strong>
                {k === 'crest' && badge && images && (
                  <div className="fm-asset-preview">
                    <img
                      src={images[badge.image]!.src}
                      className="fm-asset-badge"
                      width={168}
                      alt={images[badge.image]!.name}
                    />
                    <strong>{images[badge.image]!.rights ? t.photoAuto : t.unofficialBadge}</strong>
                  </div>
                )}
                {!photos[k] && !(k === 'crest' && badge) && !(k === 'stadiumPhoto' && builtIn) && (
                  <div className="fm-asset-empty">
                    <Icon name={k === 'crest' ? 'shield' : 'picture'} size={38} />
                  </div>
                )}
                {k === 'stadiumPhoto' && builtIn && (
                  <div className="fm-asset-preview">
                    <img
                      loading="lazy"
                      width={320}
                      height={158}
                      src={stadiumSrc(builtIn)}
                      alt={builtIn.stadium}
                    />
                    <strong>
                      {builtIn.stadium} · {t.photoAuto}
                    </strong>
                    <StadiumCredit photo={builtIn} />
                  </div>
                )}
                {photos[k] && (
                  <div className="fm-asset-preview">
                    <img
                      src={mediaPath(photos[k])}
                      width={240}
                      alt={labels[k]}
                      className={k === 'crest' ? 'fm-asset-badge' : undefined}
                    />
                    <button
                      className="btn small"
                      type="button"
                      onClick={() => change({ ...photos, [k]: undefined })}
                    >
                      {t.remove} · {labels[k]}
                    </button>
                  </div>
                )}
                <ImagePicker
                  label={labels[k]}
                  filled={!!photos[k] || (k === 'crest' && !!badge) || (k === 'stadiumPhoto' && !!builtIn)}
                  pick={(input) => void upload(input, k)}
                />
              </div>
            ))}
          </div>
          {site && (
            <div className="fm-stack">
              <label className="fm-field">
                {t.placesFM} · {stadiums.length} / 64
                <select value={site} onChange={(ev) => visit(ev.target.value)}>
                  {[...venues].map(([key, v]) => (
                    <option key={key} value={key}>
                      {stadiums.some((s) => venueId(s) === key) ? '✓ ' : ''}
                      {names.get(key)} · {v.home}
                    </option>
                  ))}
                </select>
              </label>
              {fallback && (fallback !== homePhoto(f.data) || !photos.stadiumPhoto) && (
                <div className="fm-asset-preview">
                  <img
                    loading="lazy"
                    width={320}
                    height={158}
                    src={stadiumSrc(fallback)}
                    alt={fallback.stadium}
                  />
                  <strong>
                    {fallback.stadium} · {t.photoAuto}
                  </strong>
                  <StadiumCredit photo={fallback} />
                </div>
              )}
              <ImagePicker
                label={t.groundGuide + ' · ' + names.get(site)}
                filled={!!shot || !!fallback}
                disabled={stadiums.length >= 64 && !shot}
                pick={(input) => void upload(input, 'venue')}
              />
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
          {!uploading && (
            <>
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
            </>
          )}
        </fieldset>
        {!uploading && (
          <Field
            label={t.finalWord}
            hint={t.player + ' · @[p1]'}
            name="afterword"
            type="area"
            initial={f.editorial.afterword}
            max={3000}
          />
        )}
        {!!team.size && (
          <fieldset className="fm-stack" disabled={busy} hidden={separate && section !== 'portraits'}>
            <legend>
              {t.portraits} · {portraits.length} / 120
            </legend>
            <label className="fm-field">
              {t.idFiles}
              <input multiple type="file" accept={accept} onChange={(ev) => void upload(ev.currentTarget)} />
            </label>
            <label className="fm-field">
              {t.player} · {t.labelPosition} · FM-ID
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
            <label className="fm-check">
              <input type="checkbox" checked={missing} onChange={(ev) => filterMissing(ev.target.checked)} />
              {t.imageMissing} · {team.size - pictured}
            </label>
            <div className="fm-desk-scroll">
              {list.slice(0, limit).map((p) => {
                const row = portraits.find((r) => r.player === p.id);
                const assigned = auto.get(p.id);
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
                      {p.identity && p.id !== p.identity && ' · FM ' + p.identity}
                    </label>
                    {assigned && (
                      <div className="fm-row">
                        <img width={54} src={assigned.src} alt={p.name} />
                        <small>
                          {t.photoAuto} · {assigned.year}
                        </small>
                      </div>
                    )}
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
                    <ImagePicker
                      label={t.portraits + ' · ' + p.name + ' #' + p.id}
                      filled={!!row || !!assigned}
                      disabled={!row && portraits.length >= 120}
                      pick={(input) => void upload(input, undefined, p.id)}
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
