'use client';
import { AVATAR_PACKS, AVATARS_PER_PACK, packAvatarPath, type AvatarPack } from '@aera/core/avatar-packs';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { useArea } from '../area/area';
import { initials } from '../creator-page';
import { useMessages } from '../i18n';
import { useAutosave } from '../use-autosave';
import { Saving } from './saving';
import { Shell } from './shell';

const NUMBERS = Array.from({ length: AVATARS_PER_PACK }, (_, index) => index);
/** Motive der Vorschau, je Zeile eines. Sie liegen weit auseinander, damit die Farben wechseln. */
const EXAMPLES = [0, 21, 10, 31];

/** Welches Paket die Profilbilder der Mitglieder ohne eigenes Bild liefert. Die Wahl gilt sofort. */
export function Avatars() {
  const t = useMessages().avatars;
  const { data, refresh } = useArea();
  const [pack, setPack] = useState(data.creator.avatar_pack);
  const { status, later } = useAutosave<AvatarPack | null>(async (avatar_pack) => {
    await api('PATCH', '/creators/me', { avatar_pack });
    refresh();
  }, 0);
  const id = useId();
  const choose = (next: AvatarPack | null) => {
    setPack(next);
    later(next);
  };

  const option = (key: AvatarPack | null, [name, text]: string[], children: React.ReactNode) => (
    <label className="look pack" key={key ?? 'none'}>
      {children}
      <span className="look-name">
        <input
          type="radio"
          name={`${id}-pack`}
          checked={pack === key}
          aria-describedby={`${id}-${key}`}
          onChange={() => choose(key)}
        />
        <strong>{name}</strong>
        {pack === key && <span className="tag plan">{t.active}</span>}
      </span>
      <small id={`${id}-${key}`}>
        {text}
        {key && ` ${t.count(AVATARS_PER_PACK)}.`}
      </small>
    </label>
  );
  return (
    <Shell view="avatars" actions={<Saving status={status} />}>
      <p className="sub">{t.lead}</p>
      <div className="avatar-packs">
        <section className="panel pack-preview" aria-labelledby={`${id}-preview`}>
          <header>
            <h2 id={`${id}-preview`}>{t.preview}</h2>
            <p className="sub">{t.previewText}</p>
          </header>
          <ul>
            {t.examples.map(([name, text], i) => (
              <li key={name}>
                <span className="face" aria-hidden="true">
                  {pack ? <img src={packAvatarPath(pack, EXAMPLES[i]!)} alt="" /> : initials(name!)}
                </span>
                <span>
                  <strong>{name}</strong>
                  <small>{text}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <div className="packs" role="radiogroup" aria-label={t.choose}>
          {AVATAR_PACKS.map((key) =>
            option(
              key,
              t.packs[key],
              <span className="pack-faces" aria-hidden="true">
                {NUMBERS.map((index) => (
                  <img key={index} src={packAvatarPath(key, index)} alt="" loading="lazy" decoding="async" />
                ))}
              </span>,
            ),
          )}
          {option(
            null,
            t.none,
            <span className="pack-faces initials" aria-hidden="true">
              {t.examples.map(([name]) => (
                <span className="face" key={name}>
                  {initials(name!)}
                </span>
              ))}
            </span>,
          )}
        </div>
      </div>
    </Shell>
  );
}
