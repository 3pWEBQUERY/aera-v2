'use client';
import { webAddress } from '@aera/core/page';
import { contrast } from '@aera/core/theme';
import Link from 'next/link';
import { toDataURL, toString } from 'qrcode';
import { useEffect, useId, useState } from 'react';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { Choice, Field } from './links-fields';
import { Toggle } from './toggle';

const BLACK = '#000000';
/** Darunter erkennen manche Kameras die Punkte auf Weiss nicht mehr. */
const QR_CONTRAST = 4.5;

function save(href: string, name: string) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
}

/** Adresse, QR-Code und Umleitung der Link-Seite. */
export function LinkShare({
  address,
  file: page,
  name,
  color,
  redirect,
  onRedirect,
}: {
  address: string;
  /** Unterscheidet die Dateien mehrerer Link-Seiten. */
  file: string;
  /** Adresse ohne «https://». */
  name: string;
  color: string;
  redirect?: string;
  onRedirect: (url: string | undefined) => void;
}) {
  const messages = useMessages();
  const t = messages.linkStudio;
  const { data, say } = useArea();
  const id = useId();
  const colored = contrast(color, '#ffffff') >= QR_CONTRAST;
  const [ink, setInk] = useState<'black' | 'accent'>('black');
  const [qr, setQr] = useState('');
  const target = `${address}?utm_source=qr`;
  const options = {
    margin: 2,
    color: { dark: colored && ink === 'accent' ? color : BLACK, light: '#ffffff' },
  };
  const { dark } = options.color;
  useEffect(() => {
    void toDataURL(target, { margin: 0, width: 400, color: { dark, light: '#ffffff' } }).then(setQr);
  }, [target, dark]);
  const file = `qr-${data.creator.handle}-${page}`;

  const [to, setTo] = useState(redirect ?? '');
  const [on, setOn] = useState(Boolean(redirect));
  // Ausschalten geht auch im Hinweis über den Reitern.
  const [before, setBefore] = useState(redirect);
  if (before !== redirect) {
    setBefore(redirect);
    if (!redirect && webAddress(to)) setOn(false);
  }

  return (
    <div className="settings">
      <section className="panel" aria-labelledby={`${id}-address`}>
        <header>
          <h2 id={`${id}-address`}>{t.address2}</h2>
          <p className="sub">{t.addressText}</p>
        </header>
        <div className="inner address-row">
          <strong>{name}</strong>
          <button
            type="button"
            className="btn"
            onClick={() =>
              navigator.clipboard.writeText(address).then(
                () => say(messages.area.copied),
                () => say(messages.area.copyFailed(address)),
              )
            }
          >
            <Icon name="copy" size={18} />
            {t.copyAddress}
          </button>
          {data.creator.status === 'published' && (
            <a className="btn" href={address} target="_blank" rel="noopener">
              <Icon name="external" size={18} />
              {t.openPage}
            </a>
          )}
        </div>
      </section>

      <section className="panel" aria-labelledby={`${id}-qr`}>
        <header>
          <h2 id={`${id}-qr`}>{t.qr}</h2>
          <p className="sub">{t.qrText}</p>
        </header>
        <div className="inner qr-row">
          {qr ? <img className="qr" src={qr} alt={t.qrAlt(name)} /> : <div className="qr" />}
          <div className="design-form">
            {colored && <Choice title={t.qrColor} options={t.qrColors} value={ink} onChange={setInk} />}
            <div className="actions start">
              <button
                type="button"
                className="btn"
                onClick={async () =>
                  save(await toDataURL(target, { ...options, width: 1600 }), `${file}.png`)
                }
              >
                <Icon name="download" size={18} />
                {t.qrPng}
              </button>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  const svg = await toString(target, { ...options, type: 'svg' });
                  save(`data:image/svg+xml,${encodeURIComponent(svg)}`, `${file}.svg`);
                }}
              >
                <Icon name="download" size={18} />
                {t.qrSvg}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby={`${id}-sources`}>
        <div className="inner between">
          <div>
            <h2 id={`${id}-sources`}>{t.sources}</h2>
            <p className="sub">{t.sourcesText}</p>
          </div>
          <Link className="btn small" href="/studio/kurzlinks">
            {t.sourcesAction}
          </Link>
        </div>
      </section>

      <section className="panel" aria-label={t.redirect}>
        <div className="inner">
          <Toggle
            title={t.redirect}
            text={t.redirectText}
            checked={on}
            onChange={(value) => {
              setOn(value);
              onRedirect(value ? (webAddress(to) ?? undefined) : undefined);
            }}
          />
          {on && (
            <Field
              label={t.redirectTo}
              value={to}
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={2000}
              placeholder={t.pastePlaceholder}
              autoFocus={!to}
              error={!webAddress(to) && t.urlWrong}
              onChange={setTo}
              // Erst beim Verlassen, sonst gingen Besucher an halbe Adressen.
              onDone={() => {
                const url = webAddress(to);
                if (url) setTo(url);
                onRedirect(url ?? undefined);
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}
