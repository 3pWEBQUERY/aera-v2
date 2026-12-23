'use client';
import type { PreviewSettings } from '@/lib/types';
import { useMessages } from '../i18n';

/** Zeichen des Anrisses. */
const TEASERS = { none: 0, short: 140, middle: 280, long: 560 } as const;
const STRENGTHS = ['light', 'medium', 'strong'] as const;
/** Umfang des Gesperrten: Anzahl und Dauer erscheinen zusammen oder gar nicht. */
const AMOUNT = ['media_count', 'duration'];
export const showsAmount = ({ show }: PreviewSettings) => AMOUNT.every((key) => show.includes(key));

/** Stärke des Milchglases, Länge des Anrisses und ob der Umfang zu sehen ist (M-7), je Seite und je Beitrag. */
export function GlassFields({
  value,
  onChange,
}: {
  value: PreviewSettings;
  onChange: (value: PreviewSettings) => void;
}) {
  const t = useMessages().area.glass;
  return (
    <>
      <div className="field">
        <strong aria-hidden="true">{t.strength}</strong>
        <div className="segments" role="group" aria-label={t.strength}>
          {STRENGTHS.map((blur) => (
            <button
              key={blur}
              type="button"
              aria-pressed={value.blur === blur}
              onClick={() => onChange({ ...value, blur })}
            >
              {t[blur]}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <strong aria-hidden="true">{t.teaser}</strong>
        <div className="segments" role="group" aria-label={t.teaser} aria-describedby="teaser-text">
          {Object.entries(TEASERS).map(([key, teaser_length]) => (
            <button
              key={key}
              type="button"
              aria-pressed={value.teaser_length === teaser_length}
              onClick={() => onChange({ ...value, teaser_length })}
            >
              {t.teasers[key as keyof typeof TEASERS]}
            </button>
          ))}
        </div>
        <p className="sub" id="teaser-text">
          {t.teaserText}
        </p>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={showsAmount(value)}
          onChange={({ target }) =>
            onChange({
              ...value,
              show: [...value.show.filter((key) => !AMOUNT.includes(key)), ...(target.checked ? AMOUNT : [])],
            })
          }
        />
        <span>{t.amount}</span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.show.includes('comment_count')}
          onChange={({ target }) =>
            onChange({
              ...value,
              show: [
                ...value.show.filter((key) => key !== 'comment_count'),
                ...(target.checked ? ['comment_count'] : []),
              ],
            })
          }
        />
        <span>{t.comments}</span>
      </label>
    </>
  );
}
