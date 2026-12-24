'use client';
import { useState } from 'react';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';

/** Ein geheimer Link, nur gleich nach dem Anlegen oder Erneuern. */
export function LinkBox({
  title,
  text,
  steps,
  url,
  onClose,
}: {
  title: string;
  text: string;
  steps: string[];
  url: string;
  onClose: () => void;
}) {
  const t = useMessages().alerts;
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="field">
        <label htmlFor="alert-link">{t.link}</label>
        <input id="alert-link" readOnly value={url} onFocus={({ target }) => target.select()} />
      </div>
      {steps.length > 0 && (
        <ol className="facts numbered">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      <p role="status" className={copied === false ? 'err' : 'sub'}>
        {copied === null ? '' : copied ? t.copied : t.copyFailed}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.done}
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={() =>
            navigator.clipboard.writeText(url).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {t.copy}
        </button>
      </div>
    </Dialog>
  );
}
