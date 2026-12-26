import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Frame, Magazine, Player, Snapshot, Ground } from '@aera/core/fm';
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
const Pictures = createContext<{ demo: boolean; current?: Frame }>({ demo: false });
export function Photography({ v, children }: { v: Magazine; children: ReactNode }) {
  const demo = !v.retained && v.book.handle === 'gamex' && v.book.slug === 'demo';
  return <Pictures.Provider value={{ demo, current: v.frames.at(-1) }}>{children}</Pictures.Provider>;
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
  const image = g?.stadiumPhoto ? mediaPath(g.stadiumPhoto) : sample ? path + 'auenpark.webp' : undefined;
  return {
    c,
    g,
    image,
    sample: sample && !g?.stadiumPhoto,
    capacity: g?.capacity ?? (sample ? 6400 : undefined),
  };
}
export function Face({ player, frame }: { player: Pick<Player, 'name' | 'id' | 'position'>; frame?: Frame }) {
  const { demo, current } = useContext(Pictures);
  const issue = frame ?? current;
  const [failed, fail] = useState('');
  const approved = issue?.editorial.sections.some((k) => k === 'profiles' || k === 'squad');
  const id = approved ? issue?.editorial.portraits?.find((p) => p.player === player.id)?.image : undefined;
  const index =
    demo && approved && issue?.data.players.some((p) => p.id === player.id)
      ? demoTeam.findIndex((name, i) => name === player.name && 'p' + (i + 1) === player.id)
      : -1;
  const url = id ? mediaPath(id) : index >= 0 ? path + 'team.webp' : '';
  return (
    <span className="fm-face" aria-hidden="true">
      {url && url !== failed ? (
        <img
          alt=""
          loading="lazy"
          src={url}
          onError={() => fail(url)}
          style={
            !id && index >= 0
              ? {
                  width: '400%',
                  height: '400%',
                  maxWidth: 'none',
                  transform: 'translate(' + -25 * (index % 4) + '%,' + -25 * Math.floor(index / 4) + '%)',
                }
              : undefined
          }
        />
      ) : (
        <span>
          {player.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((n) => n.charAt(0))
            .join('')}
        </span>
      )}
    </span>
  );
}
export function GroundPhoto({ f, link }: { f: Frame; link?: string }) {
  const { fm: t } = useMessages();
  const { image, c, g, capacity, sample } = useGround(f);
  if (!image) return null;
  const shot = (
    <figure className="fm-ground">
      <img src={image} alt={c?.stadium || c?.name || t.stadium} loading="lazy" />
      <figcaption>
        <strong>{c?.stadium || c?.name || t.stadium}</strong>
        <span>
          {[g?.city, c?.country, capacity?.toLocaleString(t.intl)].filter(Boolean).join(' · ')} {link && ' ↗'}
        </span>
      </figcaption>
      {sample && <small>{t.syntheticFM}</small>}
    </figure>
  );
  return link ? (
    <a className="fm-ground-link" href={link}>
      {shot}
    </a>
  ) : (
    shot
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
  const { c, image, sample } = useGround(f);
  if (!match.stadium || !f.editorial.sections.includes('matches') || !f.editorial.sections.includes('club'))
    return null;
  const venue = f.editorial.venues?.find((v) => v.stadium === match.stadium && v.home === match.home);
  const home = c?.stadium === match.stadium && image;
  const index =
    demo && c?.name === 'FC Flussstadt'
      ? ['Lindenwiese · SV Linde', 'Weidenplatz · SC Weiden'].indexOf(match.stadium + ' · ' + match.home)
      : -1;
  const diptych = !venue && !home && index >= 0;
  const src = venue ? mediaPath(venue.image) : home || (diptych ? path + 'auswaerts.webp' : undefined);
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
  if (thumb) return <span className="fm-location-thumb">{img}</span>;
  if (home && !venue) return <GroundPhoto f={f} link={link} />;
  return (
    <figure className="fm-ground fm-away-ground">
      {img}
      <figcaption>
        <strong>{match.stadium}</strong>
        <span>{match.home}</span>
      </figcaption>
      {illustration && <small>{t.syntheticFM}</small>}
    </figure>
  );
}
