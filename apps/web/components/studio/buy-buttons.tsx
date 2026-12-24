'use client';
import {
  BUTTON_LABEL_MAX,
  buttonAddress,
  buttonHtml,
  buttonStyle,
  readTarget,
  writeTarget,
  type ButtonShape,
} from '@aera/core/buy-button';
import { useId, useState } from 'react';
import { useArea } from '../area/area';
import { Blank } from '../area/sections';
import { ColorPicker } from '../color-picker';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { Choice, Field } from './links-fields';
import { Shell } from './shell';

/** Baut Kauf-Buttons für andere Websites (S-9). Gespeichert wird nichts, alles steht im kopierten Code. */
export function BuyButtons({ home }: { home: string }) {
  const messages = useMessages();
  const t = messages.studio.buyButtons;
  const { data, say, open } = useArea();
  const id = useId();
  const on = (key: string) => data.features.some((f) => f.key === key && f.enabled);
  const offers = [
    ...(on('memberships') ? data.tiers : [])
      .filter((tier) => tier.status === 'published')
      .map((tier) => ({
        value: writeTarget({ kind: 'tier', id: tier.id }),
        name: tier.name,
        label: t.join,
        group: 'tier' as const,
      })),
    ...(on('shop') ? data.products : [])
      .filter((product) => product.status === 'published')
      .map((product) => ({
        value: writeTarget({ kind: 'product', id: product.id }),
        name: product.name,
        label: t.buy(product.name).slice(0, BUTTON_LABEL_MAX),
        group: 'product' as const,
      })),
    ...(on('tips') ? [{ value: 'tip', name: t.tip, label: t.tipLabel, group: 'tip' as const }] : []),
  ];
  const [chosen, setChosen] = useState(offers[0]?.value);
  const offer = offers.find(({ value }) => value === chosen) ?? offers[0];
  /** Leer, solange niemand etwas Eigenes geschrieben hat. */
  const [own, setOwn] = useState<string | null>(null);
  const [color, setColor] = useState(data.theme.accent_color);
  const [shape, setShape] = useState<ButtonShape>('soft');

  if (!offer)
    return (
      <Shell view="buttons">
        <Blank text={t.none} onClick={() => open({ kind: 'offer' })} />
      </Shell>
    );

  const label = (own ?? offer.label).trim() || offer.label;
  const href = buttonAddress(home, readTarget(offer.value)!);
  const html = buttonHtml({ href, label, color, shape });
  const copy = (text: string, done: string) =>
    navigator.clipboard.writeText(text).then(
      () => say(done),
      () => say(t.copyFailed),
    );
  const {
    'border-radius': borderRadius,
    'text-decoration': textDecoration,
    ...look
  } = buttonStyle(color, shape);

  return (
    <Shell view="buttons">
      <div className="settings">
        {data.creator.status !== 'published' && <p className="notice">{t.draft}</p>}
        <section className="panel" aria-labelledby={`${id}-button`}>
          <header>
            <h2 id={`${id}-button`}>{t.button}</h2>
            <p className="sub">{t.text}</p>
          </header>
          <div className="inner design-form buy-button">
            <div className="field">
              <label htmlFor={`${id}-offer`}>{t.offer}</label>
              <select
                id={`${id}-offer`}
                value={offer.value}
                onChange={({ target }) => {
                  setChosen(target.value);
                  setOwn(null);
                }}
              >
                {(['tier', 'product', 'tip'] as const).map((group) => {
                  const list = offers.filter((item) => item.group === group);
                  return (
                    list.length > 0 && (
                      <optgroup key={group} label={t.groups[group]}>
                        {list.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
            </div>
            <Field
              label={t.label}
              value={own ?? offer.label}
              maxLength={BUTTON_LABEL_MAX}
              onChange={setOwn}
            />
            <Choice title={t.shape} options={t.shapes} value={shape} onChange={setShape} />
            <fieldset>
              <legend>{t.color}</legend>
              <ColorPicker value={color} onChange={setColor} />
            </fieldset>
          </div>
        </section>
        <section className="panel" aria-labelledby={`${id}-code`}>
          <header>
            <h2 id={`${id}-code`}>{t.code}</h2>
            <p className="sub">{t.codeText}</p>
          </header>
          <div className="inner stack">
            <div className="button-stage">
              <a href={href} target="_blank" rel="noopener" style={{ ...look, borderRadius, textDecoration }}>
                {label}
              </a>
            </div>
            <div className="field">
              <label htmlFor={`${id}-html`}>{t.html}</label>
              <textarea
                id={`${id}-html`}
                className="code"
                readOnly
                rows={5}
                spellCheck={false}
                value={html}
                onFocus={({ target }) => target.select()}
              />
            </div>
            <div className="actions start">
              <button type="button" className="btn primary" onClick={() => copy(html, t.htmlCopied)}>
                <Icon name="copy" size={18} />
                {t.copyHtml}
              </button>
              <button type="button" className="btn" onClick={() => copy(href, messages.area.copied)}>
                <Icon name="link" size={18} />
                {t.copyAddress}
              </button>
            </div>
          </div>
        </section>
      </div>
    </Shell>
  );
}
