'use client';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { useMessages } from '../i18n';
import type { ExampleFilm } from './examples';
import styles from './Landing.module.css';
import { useHydrated } from '../use-hydrated';
import { useReducedMotion } from './motion';
import { cx, useShell } from './shell';

/**
 * Die stummen Filme der Startseite. Sie laden erst nach der Seite und laufen nur, solange ihre Szene zu sehen ist.
 * Mit reduzierter Bewegung oder Datensparmodus bleibt das Standbild, bis jemand sie startet. Ein Schalter hält
 * alle an (WCAG 2.2.2).
 */
const FilmsContext = createContext({ wanted: false, playing: false, toggle: () => {} });

const onVisibility = (change: () => void) => {
  document.addEventListener('visibilitychange', change);
  return () => document.removeEventListener('visibilitychange', change);
};
const onLoad = (change: () => void) => {
  window.addEventListener('load', change);
  return () => window.removeEventListener('load', change);
};
const never = () => () => {};
const savesData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

export function Films({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const saving = useSyncExternalStore(never, savesData, () => true);
  const hidden = useSyncExternalStore(
    onVisibility,
    () => document.hidden,
    () => true,
  );
  const loaded = useSyncExternalStore(
    onLoad,
    () => document.readyState === 'complete',
    () => false,
  );
  const { dialogOpen } = useShell();
  const [chosen, setChosen] = useState<boolean>();
  const wanted = chosen ?? (!reduced && !saving);
  const playing = wanted && (loaded || chosen === true) && !hidden && !dialogOpen;
  return (
    <FilmsContext value={{ wanted, playing, toggle: () => setChosen(!wanted) }}>{children}</FilmsContext>
  );
}

export function FilmToggle({ className }: { className?: string }) {
  const t = useMessages().home.films;
  const { wanted, toggle } = useContext(FilmsContext);
  // Bis die Skripte laufen, ist der Knopf unsichtbar, hält aber seinen Platz frei.
  const ready = useHydrated();
  return (
    <button
      type="button"
      className={cx(styles.filmToggle, className)}
      aria-label={wanted ? t.pause : t.play}
      onClick={toggle}
      disabled={!ready}
      data-ready={ready || undefined}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={wanted ? 'M4 3h3v10H4zM9 3h3v10H9z' : 'M4.5 2.5v11l9-5.5z'} />
      </svg>
    </button>
  );
}

/** Eine Schleife über ihrem Standbild. Bis zum ersten Bild des Films bleibt das Standbild sichtbar. */
export function Loop({
  film,
  inView,
  style,
}: {
  film: Pick<ExampleFilm, 'video' | 'videoSmall'>;
  inView: boolean;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(false);
  const run = useContext(FilmsContext).playing && inView;

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!run) return video.pause();
    if (!video.hasAttribute('src')) {
      video.muted = true;
      video.src = window.matchMedia('(max-width: 700px)').matches ? film.videoSmall : film.video;
    }
    // Verweigert der Browser den Start, bleibt das Standbild.
    video.play().catch(() => {});
  }, [run, film.video, film.videoSmall]);

  return (
    <video
      ref={ref}
      className={cx(styles.loop, shown && styles.loopOn)}
      style={style}
      muted
      loop
      playsInline
      preload="none"
      disablePictureInPicture
      aria-hidden="true"
      onPlaying={() => setShown(true)}
    />
  );
}
