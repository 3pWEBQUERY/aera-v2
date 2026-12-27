import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { portraitFinishes } from '@aera/core/fm';
import type { Book, Frame, Magazine, Player, Snapshot, Ground, TeamImages } from '@aera/core/fm';
import { photoBySlug, stadiumSrc, type StadiumPhoto } from '@aera/core/fm-stadiums';
import { StadiumCredit } from './stadium-credit';
import { mediaPath } from '@/lib/images';
import { useMessages } from '../i18n';

const demoTeam = [
  'Luca Kern',
  'Ben Meier',
  'Nico Blum',
  'Levin Roth',
  'Leo Gärtner',
  'Ari Kessler',
  'Juri Held',
  'Alex Zeller',
  'Lio Frei',
  'Emil Wild',
  'Mika Ort',
  'Elia Schmid',
  'Jonas Wolf',
  'Jari Baum',
  'Tom Brunner',
  'Silvan Widmerli',
];
const path = '/fm-reader/flussstadt/';
export function demoBook(book: Pick<Book, 'handle' | 'slug'>) {
  return book.handle === 'gamex' && book.slug === 'demo';
}

export function demoTile(player: Pick<Player, 'id' | 'name'>) {
  return demoTeam.findIndex((name, i) => name === player.name && 'p' + (i + 1) === player.id);
}
type Photo = {
  src: string;
  name: string;
  half?: number;
  illustration?: boolean;
  caption?: string;
  credit?: StadiumPhoto;
};
const Pictures = createContext<{
  demo: boolean;
  images?: TeamImages;
  current?: Frame;
  display?: (photo: Photo) => void;
}>({
  demo: false,
});
export function Photography({ v, children }: { v: Magazine; children: ReactNode }) {
  const demo = !v.retained && demoBook(v.book);
  const { fm: t } = useMessages();
  const dialog = useRef<HTMLDialogElement>(null);
  const [photo, setPhoto] = useState<Photo>();
  function display(item: Photo) {
    setPhoto(item);
    dialog.current?.showModal();
  }
  return (
    <Pictures.Provider value={{ demo, current: v.frames.at(-1), images: v.teamImages, display }}>
      {children}
      <dialog
        className="fm-photo-reader"
        ref={dialog}
        onClose={() => setPhoto(undefined)}
        aria-label={photo?.name || t.stadium}
      >
        <div className="fm-line">
          <strong>{photo?.name}</strong>
          <button className="btn small" type="button" onClick={() => dialog.current?.close()}>
            {t.closeFM}
          </button>
        </div>
        {photo && (
          <>
            <img
              src={photo.src}
              alt={photo.name}
              style={
                photo.half == null
                  ? undefined
                  : {
                      aspectRatio: '2.01',
                      objectFit: 'cover',
                      objectPosition: photo.half === 0 ? 'center top' : 'center bottom',
                    }
              }
            />
            <div className="fm-line">
              <span>{photo.caption}</span>
              {photo.illustration && <span>{t.syntheticFM}</span>}
            </div>
            {photo.credit && <StadiumCredit photo={photo.credit} />}
          </>
        )}
      </dialog>
    </Pictures.Provider>
  );
}
export function PhotoFrame({ photo, children }: { photo: Photo; children: ReactNode }) {
  const { fm: t } = useMessages();
  const { display } = useContext(Pictures);
  return (
    <div className="fm-photo-frame">
      {children}
      {photo.credit && <StadiumCredit photo={photo.credit} />}
      <button
        type="button"
        className="fm-enlarge"
        aria-label={t.zoomInFM + ' · ' + photo.name}
        onClick={() => display?.(photo)}
      >
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15" />
        </svg>
      </button>
    </div>
  );
}
export function useClubArt(f?: Frame) {
  const { images } = useContext(Pictures);
  const { fm: t } = useMessages();
  if (!f?.editorial.sections.includes('club')) return;
  const id = f.editorial.ground?.crest;
  if (id) return { src: mediaPath(id), alt: t.crestFM };
  const match = f.teamMatches?.find((m) => !m.player);
  const badge = match && images?.[match.image];
  if (badge) return { src: badge.src, alt: badge.rights ? t.crestFM : t.unofficialBadge };
}

export function useGround(f: Frame) {
  const { demo } = useContext(Pictures);
  const c = f.data.clubs.find((c) => c.id === f.data.club);
  const visible = f.editorial.sections.includes('club');
  const sample = visible && demo && c?.name === 'FC Flussstadt' && c.stadium === 'Auenpark';
  const g: Ground | undefined = visible
    ? (f.editorial.ground ??
      (sample
        ? {
            reputationFM: 4,
            trainingLevel: 6,
            academyLevel: 5,
            youthCoaching: 7,
            recruitment: 4,
            capacity: 6400,
          }
        : undefined))
    : undefined;
  const credit =
    visible && !g?.stadiumPhoto && !g?.hideStadiumPack ? photoBySlug(f.stadiumPhotos?.home) : undefined;
  const image = g?.stadiumPhoto
    ? mediaPath(g.stadiumPhoto)
    : credit
      ? stadiumSrc(credit)
      : sample
        ? path + 'auenpark.webp'
        : undefined;
  return {
    c,
    g,
    image,
    credit,
    sample: sample && !g?.stadiumPhoto,
    capacity: g?.capacity ?? (visible ? c?.stadiumCapacity : undefined) ?? (sample ? 6400 : undefined),
  };
}
export function Face({
  player,
  frame,
  fallback,
}: {
  player: Pick<Player, 'name' | 'id' | 'position'>;
  frame?: Frame;
  fallback?: ReactNode;
}) {
  const { demo, current, images } = useContext(Pictures);
  const issue = frame ?? current;
  const approved = issue?.editorial.sections.some((k) => k === 'profiles' || k === 'squad');
  const id = approved ? issue?.editorial.portraits?.find((p) => p.player === player.id)?.image : undefined;
  const index =
    demo && approved && issue?.data.players.some((p) => p.id === player.id) ? demoTile(player) : -1;
  const match = !id && approved ? issue?.teamMatches?.find((p) => p.player === player.id) : undefined;
  const photo = match && images?.[match.image];
  const library =
    photo && issue?.data.players.some((p) => p.id === player.id && p.name === player.name)
      ? photo
      : undefined;
  const url = id ? mediaPath(id) : library?.src;
  const backgrounds = issue?.portraitBackgrounds;
  const background =
    approved && backgrounds && Object.hasOwn(backgrounds, player.id) ? backgrounds[player.id] : undefined;
  return (
    <PortraitImage
      name={player.name}
      src={url}
      tile={index}
      background={background}
      title={library && [library.name, library.year, library.credit, library.rights?.license].join(' · ')}
      fallback={fallback}
    />
  );
}

export function textureUrl(background?: string) {
  if (!background || background === 'none') return;
  if (portraitFinishes.some((f) => f === background)) return '/avatare/vereinsheft/' + background + '.webp';
  if (/^[0-9a-f-]{36}$/i.test(background)) return mediaPath(background);
}

export function PortraitImage({
  name,
  src,
  tile = -1,
  background,
  title,
  fallback,
}: {
  name: string;
  src?: string;
  tile?: number;
  background?: string;
  title?: string;
  fallback?: ReactNode;
}) {
  const [failed, fail] = useState('');
  const texture = textureUrl(background);
  const url = src ?? (tile >= 0 ? path + 'team.webp' : undefined);
  return (
    <span
      className="fm-face"
      aria-hidden="true"
      title={title}
      data-finish={texture ? (portraitFinishes.find((f) => f === background) ?? 'custom') : undefined}
      style={texture ? { backgroundImage: `url("${texture}")` } : undefined}
    >
      {url && url !== failed ? (
        <span className="fm-face-crop">
          <img
            alt=""
            loading="lazy"
            src={url}
            onError={() => fail(url)}
            style={
              !src && tile >= 0
                ? {
                    width: '400%',
                    height: '400%',
                    maxWidth: 'none',
                    transform: 'translate(' + -25 * (tile % 4) + '%,' + -25 * Math.floor(tile / 4) + '%)',
                  }
                : undefined
            }
          />
        </span>
      ) : (
        (fallback ?? (
          <span>
            {name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((n) => n.charAt(0))
              .join('')}
          </span>
        ))
      )}
    </span>
  );
}
export function GroundPhoto({ f, link }: { f: Frame; link?: string }) {
  const { fm: t } = useMessages();
  const { image, c, g, capacity, sample, credit } = useGround(f);
  if (!image) return null;
  const name = c?.stadium || c?.name || t.stadium;
  const caption = [g?.city, c?.country, capacity?.toLocaleString(t.intl)].filter(Boolean).join(' · ');
  const shot = (
    <figure className="fm-ground">
      <img src={image} alt={name} loading="lazy" />
      <figcaption>
        <strong>{name}</strong>
        <span>
          {caption} {link && ' ↗'}
        </span>
      </figcaption>
      {sample && <small>{t.syntheticFM}</small>}
    </figure>
  );
  return (
    <PhotoFrame photo={{ src: image, name, caption, illustration: sample, credit }}>
      {link ? (
        <a className="fm-ground-link" href={link}>
          {shot}
        </a>
      ) : (
        shot
      )}
    </PhotoFrame>
  );
}

export function MatchPhoto({
  f,
  match,
  link,
  thumb = false,
}: {
  f: Frame;
  match: Snapshot['matches'][number];
  link?: string;
  thumb?: boolean;
}) {
  const { demo } = useContext(Pictures);
  const { fm: t } = useMessages();
  const { c, image, sample, credit: homeCredit } = useGround(f);
  if (!match.stadium || !f.editorial.sections.includes('matches') || !f.editorial.sections.includes('club'))
    return null;
  const venue = f.editorial.venues?.find((v) => v.stadium === match.stadium && v.home === match.home);
  const game = photoBySlug(f.stadiumPhotos?.games?.[match.id]);
  const home = c?.stadium === match.stadium && (!homeCredit || game === homeCredit) && image;
  const credit = !venue && !f.editorial.ground?.hideStadiumPack ? (home ? homeCredit : game) : undefined;
  const index =
    demo && c?.name === 'FC Flussstadt'
      ? ['Lindenwiese · SV Linde', 'Weidenplatz · SC Weiden'].indexOf(match.stadium + ' · ' + match.home)
      : -1;
  const diptych = !venue && !home && index >= 0;
  const src = venue
    ? mediaPath(venue.image)
    : home || (credit ? stadiumSrc(credit) : diptych ? path + 'auswaerts.webp' : undefined);
  if (!src) return null;
  const illustration = !venue && (diptych || sample);
  const img = (
    <img
      loading="lazy"
      alt={thumb ? '' : match.stadium}
      src={src}
      style={diptych ? { objectPosition: index === 0 ? 'center top' : 'center bottom' } : undefined}
    />
  );
  if (thumb)
    return (
      <span
        className="fm-location-thumb"
        title={credit && [credit.file, credit.credit, credit.license].join(' · ')}
      >
        {img}
      </span>
    );
  if (home && !venue) return <GroundPhoto f={f} link={link} />;
  return (
    <PhotoFrame
      photo={{
        src,
        name: match.stadium,
        half: diptych ? index : undefined,
        illustration,
        caption: match.home,
        credit,
      }}
    >
      <figure className="fm-ground fm-away-ground">
        {img}
        <figcaption>
          <strong>{match.stadium}</strong>
          <span>{match.home}</span>
        </figcaption>
        {illustration && <small>{t.syntheticFM}</small>}
      </figure>
    </PhotoFrame>
  );
}
