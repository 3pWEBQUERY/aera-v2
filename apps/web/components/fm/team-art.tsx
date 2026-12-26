import type { TeamImage, TeamImages, TeamMatch } from '@aera/core/fm';
import { useMessages } from '../i18n';

function Credit({ photo }: { photo: TeamImage }) {
  const { fm: t } = useMessages();
  const rights = photo.rights;
  if (!rights)
    return (
      <small>
        {t.unofficialBadge} · {photo.credit}
      </small>
    );
  const href =
    'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(rights.file.replaceAll(' ', '_'));
  return (
    <small className="fm-team-credit">
      <a href={href} title={rights.file} target="_blank" rel="noreferrer">
        {rights.file}
      </a>
      {' · '}
      {photo.credit}
      {' · '}
      <a href={rights.link} rel="license noreferrer" target="_blank">
        {rights.license}
      </a>
      {' · '}Wikimedia Commons · {photo.year ? t.teamCrop : t.crestCredit}
    </small>
  );
}

export function TeamCredits({ images }: { images?: TeamImages }) {
  const { fm: t } = useMessages();
  if (!images) return null;
  const rows = Object.entries(images).sort(([, a], [, b]) => a.name.localeCompare(b.name, t.intl));
  return (
    <details id="fm-image-credits" className="fm-card fm-team-notes">
      <summary>
        {t.imageCreditsFM} · {rows.length}
      </summary>
      <p>{t.editorialPictures}</p>
      <div className="fm-team-grid">
        {rows.map(([id, item]) => (
          <article key={id}>
            <strong>
              {item.name} {item.year && ' · ' + item.year}
            </strong>
            <Credit photo={item} />
          </article>
        ))}
      </div>
    </details>
  );
}

export function TeamSuggestions({
  images,
  matches,
  selection,
  change,
  busy,
}: {
  images: TeamImages;
  matches: TeamMatch[];
  selection: string[];
  change: (selection: string[]) => void;
  busy: boolean;
}) {
  const { fm: t } = useMessages();
  const portraits = matches.filter((m) => m.player).map((m) => m.image);
  const all = portraits.every((id) => selection.includes(id));
  const checked = new Set(selection);
  return (
    <fieldset className="fm-team-sheet fm-stack" disabled={busy}>
      <legend>
        {t.photoAuto} · {matches.length}
      </legend>
      <p>{t.imageConsent}</p>
      <div className="fm-line">
        <strong aria-live="polite">
          {t.issueFM} · {selection.length} / {matches.length}
        </strong>
        {portraits.length > 0 && (
          <button
            className="btn small"
            type="button"
            onClick={() =>
              change(
                all
                  ? selection.filter((id) => !portraits.includes(id))
                  : [...new Set([...selection, ...portraits])],
              )
            }
          >
            {all ? t.clearPortraits : t.selectPortraits}
          </button>
        )}
      </div>
      <div className="fm-team-grid">
        {matches.map(({ image, player }) => {
          const item = images[image]!;
          return (
            <article key={image} className={checked.has(image) ? 'fm-chosen' : undefined}>
              <label>
                <img width={84} height={84} src={item.src} alt="" />
                <span>
                  <small>{player ? item.year : item.rights ? t.crestFM : t.unofficialBadge}</small>
                  <strong>{item.name}</strong>
                </span>
                <input
                  type="checkbox"
                  checked={checked.has(image)}
                  onChange={(e) =>
                    change(e.target.checked ? [...selection, image] : selection.filter((id) => id !== image))
                  }
                />
              </label>
              <Credit photo={item} />
            </article>
          );
        })}
      </div>
    </fieldset>
  );
}
