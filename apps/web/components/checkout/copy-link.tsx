'use client';
import { useId, useState } from 'react';

/** Ein Link zum Weitergeben. Das Feld bleibt sichtbar, falls der Browser das Kopieren verbietet. */
export function CopyLink({
  label,
  copy,
  copied,
  url,
}: {
  label: string;
  copy: string;
  copied: string;
  url: string;
}) {
  const id = useId();
  const [done, setDone] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="promo-row">
        <input id={id} readOnly value={url} onFocus={({ target }) => target.select()} />
        <button
          type="button"
          className="btn"
          onClick={() =>
            void navigator.clipboard.writeText(url).then(
              () => setDone(true),
              () => document.getElementById(id)?.focus(),
            )
          }
        >
          {done ? copied : copy}
        </button>
      </div>
    </div>
  );
}
