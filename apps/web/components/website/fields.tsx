import { useRef, useState, type ReactNode } from 'react';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { webAddress } from '@aera/core/page';
import type { Destination, SiteLink } from '@aera/core/website';
import { Dialog } from '../dialog';
import { Icon, type IconName } from '../icons';
import { useLocale, useMessages } from '../i18n';
import { editorLabels } from './social-editor-text';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { mediaPath } from '@/lib/images';
import { svgLogo } from '@/lib/svg-logo';
import { link } from './presets';
import { inEditor, WebsiteLogo } from './view';

export function Tool({
  icon,
  title,
  run,
  disabled,
  pressed,
}: {
  icon: IconName;
  title: string;
  run: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className="icon-btn"
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      onClick={run}
      disabled={disabled}
    >
      <Icon name={icon} size={17} />
    </button>
  );
}
export function Field({
  label,
  value,
  on,
  multi,
  max = 160,
  type = 'text',
  placeholder,
}: {
  label: string;
  value?: string;
  on: (v: string) => void;
  multi?: boolean;
  max?: number;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className={type === 'color' ? 'we-field we-color' : 'we-field'}>
      {label}
      {multi ? (
        <textarea
          rows={4}
          maxLength={max}
          placeholder={placeholder}
          value={value ?? ''}
          onChange={(e) => on(e.target.value)}
        />
      ) : (
        <input
          type={type}
          maxLength={max}
          value={value ?? ''}
          placeholder={placeholder}
          onChange={(e) => on(e.target.value)}
        />
      )}
    </label>
  );
}
export function Choice<T extends string>({
  label,
  value,
  options,
  on,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  on: (v: T) => void;
}) {
  return (
    <label className="we-field we-choice">
      {label}
      <span>
        <select value={value} onChange={(e) => on(e.target.value as T)}>
          {Object.entries<string>(options).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Icon name="down" size={15} />
      </span>
    </label>
  );
}
export function Toggle({ label, value, on }: { label: string; value: boolean; on: (v: boolean) => void }) {
  return (
    <label className="we-row we-toggle">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => on(e.target.checked)} />
    </label>
  );
}
export function Range({
  label,
  min,
  max,
  n,
  on,
}: {
  label: string;
  min: number;
  max: number;
  n: number;
  on: (v: number) => void;
}) {
  return (
    <label className="we-field we-range">
      <span>
        {label} <b>{n}</b>
      </span>
      <input type="range" min={min} max={max} value={n} onChange={(e) => on(Number(e.target.value))} />
    </label>
  );
}
export function Panel({
  title,
  children,
  open,
  icon,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
  icon?: IconName;
}) {
  return (
    <details className="we-group" data-panel={title} open={open}>
      <summary>
        {icon && <Icon name={icon} size={16} />}
        {title}
        <Icon name="down" size={15} />
      </summary>
      <div className="we-stack">{children}</div>
    </details>
  );
}
export const swap = <T,>(list: T[], a: number, b: number) => {
  const result = list.slice();
  result.splice(b, 0, ...result.splice(a, 1));
  return result;
};
/** Ergänzt die Tastaturbuttons. Nur der Griff fängt Berührungen ab, die Liste selbst bleibt scrollbar. */
export function SortGrip<T>({ list, i, on }: { list: T[]; i: number; on: (list: T[]) => void }) {
  const target = useRef<HTMLElement | null>(null);
  function mark(item: HTMLElement | null) {
    target.current?.removeAttribute('data-drop');
    target.current = item;
    item?.setAttribute('data-drop', '');
  }
  if (list.length < 2) return null;
  return (
    <span
      aria-hidden
      className="we-sort-grip"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const grip = event.currentTarget;
        if (!grip.hasPointerCapture(event.pointerId)) return;
        const container = grip.closest('[data-sortable]');
        const scroll = grip.closest<HTMLElement>('.we-scroll');
        if (scroll) {
          const box = scroll.getBoundingClientRect();
          if (event.clientY < box.top + 35) scroll.scrollTop -= 16;
          if (event.clientY > box.bottom - 35) scroll.scrollTop += 16;
        }
        const hit = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest<HTMLElement>('[data-sort-item]');
        mark(hit && hit.parentElement === container ? hit : null);
      }}
      onPointerUp={() => {
        const to = target.current?.dataset.sortItem;
        mark(null);
        if (to !== undefined && Number(to) !== i) on(swap(list, i, Number(to)));
      }}
      onLostPointerCapture={() => mark(null)}
    >
      <Icon name="grip" size={16} />
    </span>
  );
}
export function Move<T>({
  list,
  i,
  on,
  remove,
  keep,
}: {
  list: T[];
  i: number;
  on: (v: T[]) => void;
  remove?: () => void;
  keep?: boolean;
}) {
  const t = editorLabels(useLocale());
  return (
    <>
      <Tool icon="up" title={t('up')} run={() => on(swap(list, i, i - 1))} disabled={i === 0} />
      <Tool
        icon="down"
        title={t('down')}
        run={() => on(swap(list, i, i + 1))}
        disabled={i === list.length - 1}
      />
      {!keep && (
        <Tool icon="trash" title={t('remove')} run={remove ?? (() => on(list.filter((_, j) => i !== j)))} />
      )}
    </>
  );
}
export type Picker = {
  viewDestination: (d: Destination) => string;
  targets: Destination[];
  home: string;
  navigate: (key: string) => void;
  pick: (done: (d: Destination) => void, group?: string) => void;
};
export type PickImage = (id: string, svg?: boolean) => void;
export type Images = { ids: string[]; choose: (done: PickImage, allowSvg?: boolean) => void };
export function Media({
  label,
  id,
  images,
  allowSvg,
  logoColor,
  on,
}: {
  label: string;
  id?: string;
  images: Images;
  allowSvg?: boolean;
  logoColor?: string;
  on: (id?: string, svg?: boolean) => void;
}) {
  return (
    <div className="we-row">
      <button className="we-fill we-pick" onClick={() => images.choose(on, allowSvg)}>
        {!id ? (
          <Icon name="picture" size={18} />
        ) : allowSvg ? (
          <WebsiteLogo id={id} color={logoColor} thumbnail />
        ) : (
          <img src={mediaPath(id, 'thumbnail')} alt="" />
        )}{' '}
        {label}
      </button>
      {id && <Tool icon="close" title="Bild entfernen" run={() => on()} />}
    </div>
  );
}
export function Library({
  images,
  allowSvg,
  on,
  close,
}: {
  images: string[];
  allowSvg?: boolean;
  on: PickImage;
  close: () => void;
}) {
  const upload = useUpload('public_image');
  const { studio } = useMessages();
  const { pending, run, error, setError } = useAction();
  return (
    <Dialog title={allowSvg ? 'Logo auswählen' : 'Bild auswählen'} onClose={close}>
      <div className="we-stack">
        <label className="we-field">
          {allowSvg
            ? 'Öffentliches Logo hochladen (SVG, PNG, JPG, WebP)'
            : 'Neues öffentliches Bild hochladen'}
          <input
            type="file"
            accept={allowSvg ? [...IMAGE_TYPES, 'image/svg+xml', '.svg'].join(',') : IMAGE_TYPES.join(',')}
            disabled={!!pending}
            onChange={({ target }) => {
              const file = target.files?.[0];
              target.value = '';
              if (!file) return;
              void run('upload', async () => {
                const svg = allowSvg && (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name));
                const image = svg ? await svgLogo(file).catch(() => null) : file;
                if (!image) return setError(studio.looks.logoInvalid);
                if (!target.isConnected || !upload.valid(image)) return;
                const media = await upload.upload(image);
                if (media) on(media.id, !!svg);
              });
            }}
          />
        </label>
        {allowSvg && <small>Bei SVG-Logos kannst du die Farbe später anpassen.</small>}
        {upload.busy && <progress value={upload.progress} max={100} />}
        {(error || upload.error) && <p role="alert">{error || upload.error}</p>}
        <div className="we-pics">
          {images.map((id, i) => (
            <button key={id} disabled={!!pending} onClick={() => on(id)}>
              <img src={mediaPath(id, 'thumbnail')} loading="lazy" alt={'Bild ' + (i + 1)} />
            </button>
          ))}
        </div>
        <button className="btn" onClick={close}>
          Abbrechen
        </button>
      </div>
    </Dialog>
  );
}

export function DestinationDialog({
  picker,
  on,
  group,
  close,
}: {
  picker: Picker;
  on: (d: Destination) => void;
  group?: string;
  close: () => void;
}) {
  const [tab, setTab] = useState(group ?? 'Alle');
  const [q, search] = useState('');
  const [url, setUrl] = useState('');
  const address = webAddress(url);
  const groups = ['Alle', ...new Set(picker.targets.map((d) => d.group)), 'Webadresse'];
  const rows = picker.targets.filter(
    (d) =>
      (tab === 'Alle' || tab === d.group) &&
      (d.title + ' ' + (d.desc ?? '') + ' ' + d.path).toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Dialog title="Linkziel wählen" onClose={close} style={{ width: 'min(620px,94vw)' }}>
      <div className="we-stack">
        <div className="we-chips">
          {groups.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                search('');
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === 'Webadresse' ? (
          <>
            <Field
              label="Externe Adresse"
              value={url}
              max={1500}
              on={setUrl}
              placeholder="https://beispiel.ch"
            />
            <button
              className="btn primary"
              disabled={!address || address.length > 1600}
              onClick={() => {
                if (address)
                  on({ key: 'url:' + address, path: address, group: tab, title: new URL(address).hostname });
              }}
            >
              Adresse übernehmen
            </button>
          </>
        ) : (
          <>
            <input
              type="search"
              placeholder="Seite, Beitrag oder Thema suchen …"
              aria-label="Linkziele durchsuchen"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <div className="we-results">
              {rows.map((d) => (
                <div key={d.key} className="we-row">
                  <button className="we-fill" onClick={() => on(d)}>
                    <strong>{d.title}</strong>
                    <small>
                      {d.group} · {d.path}
                    </small>
                  </button>
                  {inEditor(d.key) ? (
                    <Tool
                      icon="eye"
                      title={d.title + ' ansehen'}
                      run={() => {
                        close();
                        picker.navigate(d.key);
                      }}
                    />
                  ) : (
                    <a
                      className="icon-btn"
                      href={picker.viewDestination(d)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="In neuem Tab öffnen"
                      aria-label={d.title + ' öffnen'}
                    >
                      <Icon name="external" size={16} />
                    </a>
                  )}
                </div>
              ))}
              {!rows.length && (
                <p>
                  Kein passendes Ziel gefunden. Im Studio veröffentlichte Inhalte erscheinen hier automatisch.
                </p>
              )}
            </div>
          </>
        )}
        <button className="btn" onClick={close}>
          Abbrechen
        </button>
      </div>
    </Dialog>
  );
}
export function Target({
  picker,
  value,
  on,
}: {
  picker: Picker;
  value?: string;
  on: (d: Destination) => void;
}) {
  const d = picker.targets.find((v) => v.key === value);
  return (
    <button className="we-pick" onClick={() => picker.pick(on)}>
      <Icon name="link" size={16} />
      <span>
        {d?.title ??
          (value?.startsWith('url:') ? value.slice(4) : value ? 'Ziel nicht verfügbar' : 'Ziel wählen')}
      </span>
    </button>
  );
}
export function ListLinks({
  list,
  on,
  picker,
}: {
  list: SiteLink[];
  on: (list: SiteLink[]) => void;
  picker: Picker;
}) {
  return (
    <div className="we-stack">
      {list.map((l, i) => {
        const update = (diff: Partial<SiteLink>) =>
          on(list.map((item) => (item.id === l.id ? { ...item, ...diff } : item)));
        return (
          <div className="we-item" key={l.id}>
            <div className="we-row">
              <input
                className="we-fill"
                aria-label="Linktext"
                maxLength={160}
                value={l.label}
                onChange={(e) => update({ label: e.target.value })}
              />
              <Tool
                icon="eye"
                title={l.hidden ? 'Einblenden' : 'Ausblenden'}
                pressed={!l.hidden}
                run={() => update({ hidden: !l.hidden })}
              />
              <Move list={list} i={i} on={on} />
            </div>
            <Target picker={picker} value={l.target} on={(d) => update({ target: d.key })} />
          </div>
        );
      })}
      <button
        className="btn small"
        disabled={list.length >= 32}
        onClick={() => picker.pick((d) => on([...list, link(d.title, d.key)]))}
      >
        <Icon name="plus" size={16} /> Link hinzufügen
      </button>
    </div>
  );
}
