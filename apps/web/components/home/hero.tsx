'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useLocale, useMessages } from '../i18n';
import { ExampleMark } from './dialogs';
import { examples } from './examples';
import { FilmToggle, Loop } from './films';
import base from './Home.module.css';
import styles from './Landing.module.css';
import { useReducedMotion, useScrollFrame } from './motion';
import { easeInOut, pinProgress } from './scroll';
import { cx, LineIcon, START_PATH, useShell } from './shell';

/** Ab hier steht die Filmwand ganz offen; der Rest des Wegs ist eine Pause zum Ansehen. */
const OPEN_BY = 0.8;
/** Der höchste Balken zeigt das grösste Bild der ersten Ansicht und lädt darum zuerst. */
const TALLEST_BAR = 1;
/** Dieselbe Bedingung steht in Landing.module.css. */
const PINNED = '(min-height: 560px)';

/** Die vier Balken der Wortmarke sind Fenster auf vier Beispielprofile und werden beim Scrollen zur Filmwand. */
export function Hero() {
  const { hero: t, nav } = useMessages().home;
  const example = useMessages().home.example;
  const content = examples[useLocale()];
  const shell = useShell();
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(true);
  const [open, setOpen] = useState(false);

  useScrollFrame(() => {
    const section = ref.current;
    if (!section) return;
    const box = section.getBoundingClientRect();
    setInView(box.bottom > 0);
    if (reduced || !window.matchMedia(PINNED).matches) {
      section.style.removeProperty('--o');
      setOpen(false);
      return;
    }
    const o = easeInOut(pinProgress(box, window.innerHeight) / OPEN_BY);
    section.style.setProperty('--o', o.toFixed(4));
    setOpen(o > 0.5);
  }, reduced);

  return (
    <section
      ref={ref}
      className={styles.hero}
      aria-labelledby="hero-title"
      data-open={open || undefined}
      data-mast="over"
    >
      <div className={styles.heroStage}>
        <div className={styles.heroCopy}>
          <p className={styles.kicker}>{t.label}</p>
          <h1 id="hero-title" className={cx(base.display, styles.heroTitle)}>
            <span>{t.title1}</span> <span>{t.title2}</span> <em>{t.title3}</em>
          </h1>
          <p className={styles.heroLede}>{t.lede}</p>
          <div className={styles.heroActions}>
            <Link
              className={cx(base.pill, styles.peachPill)}
              href={shell.visitor === 'creator' ? '/seite' : START_PATH}
            >
              {shell.visitor === 'creator' ? nav.page : t.start} <LineIcon path="M4 12h16m-7-7 7 7-7 7" />
            </Link>
            <a className={cx(base.pill, styles.ghostPill)} href="#fuer-fans">
              {t.fans}
            </a>
          </div>
          <a className={styles.pricing} href="#preise">
            <LineIcon path="M20 6 9 17l-5-5" />
            {t.pricing}
          </a>
        </div>
        <div className={styles.bars} role="group" aria-label={t.films}>
          {content.bars.map((id, index) => {
            const { name, category, city, film } = content.profiles[id];
            const place = `${category}, ${city}`;
            const style = { objectPosition: film.position };
            return (
              <button
                key={id}
                type="button"
                className={styles.bar}
                aria-label={t.open(name, place, example)}
                onClick={() => shell.open(id)}
              >
                <span className={styles.barFilm}>
                  <Image
                    src={film.poster}
                    alt=""
                    fill
                    loading="eager"
                    preload={index === TALLEST_BAR}
                    fetchPriority={index === TALLEST_BAR ? 'high' : 'auto'}
                    sizes="(max-width: 760px) 50vw, 25vw"
                    style={style}
                  />
                  <Loop film={film} inView={inView} style={style} />
                </span>
                <span className={styles.barCap} aria-hidden="true">
                  <b>{name}</b> <span>{place}</span> <ExampleMark />
                </span>
              </button>
            );
          })}
        </div>
        <p className={styles.barsNote}>
          <ExampleMark /> {t.filmsHint}
        </p>
        <FilmToggle className={styles.heroToggle} />
      </div>
    </section>
  );
}
