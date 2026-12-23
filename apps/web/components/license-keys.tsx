'use client';
import { useState } from 'react';
import { useMessages } from './i18n';

export function LicenseKeys({ keys }: { keys: string[] }) {
  const t = useMessages().site;
  const [status, setStatus] = useState('');
  return (
    <>
      <ul className="keys">
        {keys.map((key) => (
          <li key={key}>
            <code>{key}</code>
            <button
              type="button"
              className="btn small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(key);
                  setStatus(t.keyCopied);
                } catch {
                  setStatus(t.keyCopyFailed);
                }
              }}
            >
              {t.copyKey}
              <span className="vh"> {key}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="sub" role="status">
        {status}
      </p>
    </>
  );
}
