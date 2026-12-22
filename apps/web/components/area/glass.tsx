'use client';
import type { PreviewSettings } from '@/lib/types';
import { useMessages } from '../i18n';

const STRENGTHS = ['light', 'medium', 'strong'] as const;
/** Umfang des Gesperrten: Anzahl und Dauer erscheinen zusammen oder gar nicht. */
const AMOUNT = ['media_count', 'duration'];
export const showsAmount = ({ show }: PreviewSettings) => AMOUNT.every((key) => show.includes(key));

/** Stärke des Milchglases und ob der Umfang zu sehen ist (M-7), je Seite und je Beitrag. */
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
    </>
  );
}
