'use client';
import {
  AVATAR_PACKS,
  AVATARS_PER_PACK,
  OWN_PACKS_MAX,
  packAvatarPath,
  type AvatarPack,
} from '@aera/core/avatar-packs';
import { useId, useState } from 'react';
import { autosaveApi } from '@/lib/autosave';
import { mediaPath } from '@/lib/images';
import type { AvatarPackView } from '@/lib/types';
import { useArea } from '../area/area';
import { initials } from '../creator-page';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAreaAutosave } from '../use-autosave';
import { PackEditor, PackGuide } from './pack-editor';
import { Saving } from './saving';
import { Shell } from './shell';

const NUMBERS = Array.from({ length: AVATARS_PER_PACK }, (_, index) => index);
/** Motive der Vorschau, je Zeile eines. Sie liegen weit auseinander, damit die Farben wechseln. */
const EXAMPLES = [0, 21, 10, 31];
/** So viele Bilder zeigt die Karte eines eigenen Pakets. */
const SHOWN = 32;

/** Ein Paket von Ovateo, ein eigenes (`own`) oder keines. */
interface Choice {
  avatar_pack: AvatarPack | null;
  own_avatar_pack_id: string | null;
}

/** Welches Paket die Profilbilder der Mitglieder ohne eigenes Bild liefert. Die Wahl gilt sofort. */
export function Avatars({ packs }: { packs: AvatarPackView[] }) {
  const t = useMessages().avatars;
  const { data, refresh, say } = useArea();
  const [choice, setChoice] = useState<Choice>({
    avatar_pack: data.creator.avatar_pack,
    own_avatar_pack_id: data.creator.own_avatar_pack_id,
  });
  const [editing, setEditing] = useState<AvatarPackView | 'new' | null>(null);
  const version = ({ avatar_pack, own_avatar_pack_id }: Choice) =>
    JSON.stringify([avatar_pack, own_avatar_pack_id]);
  const { status, later, recovery, adopt } = useAreaAutosave<Choice>(data, 'avatars', {
    delay: 0,
    version: version(data.creator),
    check: version,
    send: async ({ avatar_pack, own_avatar_pack_id }) => {
      const saved = await autosaveApi<Choice>(
        'PATCH',
        '/creators/me',
        { avatar_pack, own_avatar_pack_id },
        { 'x-workspace': data.creator.id },
      );
      refresh();
      return version(saved);
    },
  });
  const id = useId();
  const chosen = choice.own_avatar_pack_id ?? choice.avatar_pack;
  const choose = (next: Partial<Choice>) => {
    const full = { avatar_pack: null, own_avatar_pack_id: null, ...next };
    setChoice(full);
    later(full);
  };
  const ownImages = packs.find((pack) => pack.id === choice.own_avatar_pack_id)?.images ?? [];
  const example = (i: number) => {
    if (choice.avatar_pack) return packAvatarPath(choice.avatar_pack, EXAMPLES[i]!);
    const image = ownImages[i % ownImages.length];
    return image && mediaPath(image.media_id);
  };

  const option = (
    key: string | null,
    next: Partial<Choice>,
    [name, text]: string[],
    faces: React.ReactNode,
    extra?: React.ReactNode,
  ) => (
    <div className="look pack" key={key ?? 'none'}>
      <label>
        {faces}
        <span className="look-name">
          <input
            type="radio"
            name={`${id}-pack`}
            checked={chosen === key}
            aria-describedby={`${id}-${key}`}
            onChange={() => choose(next)}
          />
          <strong>{name}</strong>
          {chosen === key && <span className="tag plan">{t.active}</span>}
        </span>
        <small id={`${id}-${key}`}>{text}</small>
      </label>
      {extra}
    </div>
  );
  return (
    <Shell
      view="avatars"
      actions={
        <>
          <Saving status={status} />
          {recovery}
        </>
      }
    >
      <p className="sub">{t.lead}</p>
      <div className="avatar-packs">
        <section className="panel pack-preview" aria-labelledby={`${id}-preview`}>
          <header>
            <h2 id={`${id}-preview`}>{t.preview}</h2>
            <p className="sub">{t.previewText}</p>
          </header>
          <ul>
            {t.examples.map(([name, text], i) => {
              const src = example(i);
              return (
                <li key={name}>
                  <span className="face" aria-hidden="true">
                    {src ? <img src={src} alt="" /> : initials(name!)}
                  </span>
                  <span>
                    <strong>{name}</strong>
                    <small>{text}</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="panel pack-own" aria-labelledby={`${id}-own`}>
          <header className="between">
            <div>
              <h2 id={`${id}-own`}>{t.own.title}</h2>
              <p className="sub">{packs.length < OWN_PACKS_MAX ? t.own.text : t.own.full(OWN_PACKS_MAX)}</p>
            </div>
            {packs.length < OWN_PACKS_MAX && (
              <button type="button" className="btn primary" onClick={() => setEditing('new')}>
                <Icon name="upload" size={18} />
                {t.own.add}
              </button>
            )}
          </header>
          <PackGuide />
        </section>
        <div className="packs" role="radiogroup" aria-label={t.choose}>
          {packs.map((pack) =>
            option(
              pack.id,
              { own_avatar_pack_id: pack.id },
              [pack.name, `${t.own.yours} ${t.count(pack.images.length)}.`],
              <span className="pack-faces" aria-hidden="true">
                {pack.images.slice(0, SHOWN).map((image) => (
                  <img
                    key={image.media_id}
                    src={mediaPath(image.media_id, 'thumbnail')}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                ))}
              </span>,
              <button
                type="button"
                className="btn small"
                aria-label={t.own.edit(pack.name)}
                onClick={() => setEditing(pack)}
              >
                <Icon name="edit" size={16} />
                {t.own.editShort}
              </button>,
            ),
          )}
          {AVATAR_PACKS.map((key) =>
            option(
              key,
              { avatar_pack: key },
              [t.packs[key][0]!, `${t.packs[key][1]} ${t.count(AVATARS_PER_PACK)}.`],
              <span className="pack-faces" aria-hidden="true">
                {NUMBERS.map((index) => (
                  <img key={index} src={packAvatarPath(key, index)} alt="" loading="lazy" decoding="async" />
                ))}
              </span>,
            ),
          )}
          {option(
            null,
            {},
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
      {editing && (
        <PackEditor
          pack={editing === 'new' ? null : editing}
          active={editing !== 'new' && editing.id === choice.own_avatar_pack_id}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            say(editing === 'new' ? t.own.created : t.own.saved);
            refresh();
          }}
          onDeleted={() => {
            setEditing(null);
            // Die API hat die Wahl mit dem Paket aufgehoben.
            if (editing !== 'new' && editing.id === choice.own_avatar_pack_id) {
              const cleared = { avatar_pack: null, own_avatar_pack_id: null };
              setChoice(cleared);
              adopt(version(cleared));
            }
            say(t.own.removed);
            refresh();
          }}
        />
      )}
    </Shell>
  );
}
