'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Fragment, useRef, type CSSProperties } from 'react';
import { JOIN_PATH, MEMBER_HOME } from '@/lib/paths';
import { useLocale, useMessages } from '../i18n';
import { ExampleMark } from './dialogs';
import { examples, WAY_IDS } from './examples';
import base from './Home.module.css';
import styles from './Landing.module.css';
import { useReducedMotion, useScrollFrame } from './motion';
import { crossProgress } from './scroll';
import { cx, START_PATH, useShell } from './shell';

export const Title = ({ id, first, second }: { id: string; first: string; second: string }) => (
  <h2 id={id} className={cx(base.display, styles.title)}>
    <span>{first}</span> <em>{second}</em>
  </h2>
);

/** Leitsatz, der sich beim Lesen Wort für Wort einfärbt. */
export function Manifest() {
  const t = useMessages().home.manifest;
  const reduced = useReducedMotion();
  const ref = useRef<HTMLParagraphElement>(null);
  const words = t.text.split(' ');

  useScrollFrame(() => {
    const text = ref.current;
    if (!text) return;
    if (reduced) text.style.removeProperty('--p');
    else {
      const read = crossProgress(text.getBoundingClientRect(), window.innerHeight, 0.88, 0.2);
      text.style.setProperty('--p', read.toFixed(4));
    }
  }, reduced);

  return (
    <section className={cx(styles.sheet, styles.manifest)} aria-labelledby="manifest-title">
      <div className={base.wrap}>
        <h2 id="manifest-title" className={styles.kicker}>
          {t.title}
        </h2>
        <p ref={ref} className={styles.statement} style={{ '--n': words.length } as CSSProperties}>
          {words.map((word, i) => (
            <Fragment key={i}>
              <span style={{ '--i': i } as CSSProperties}>{word}</span>{' '}
            </Fragment>
          ))}
        </p>
      </div>
    </section>
  );
}

/** Die fünf Erlösarten der Stufe 1 als Karten, die sich stapeln. */
export function Ways() {
  const t = useMessages().home.ways;
  const { ways, profiles } = examples[useLocale()];
  return (
    <section id="fuer-creator" className={cx(styles.sheet, styles.ways)} aria-labelledby="ways-title">
      <div className={base.wrap}>
        <div className={styles.head}>
          <Title id="ways-title" first={t.title} second={t.titleSecond} />
          <p className={base.lede}>{t.lede}</p>
        </div>
        <ul className={styles.deck}>
          {WAY_IDS.map((id, i) => (
            <li key={id} className={styles.way} data-way={id} style={{ '--i': i } as CSSProperties}>
              <div className={styles.wayText}>
                <h3 className={base.display}>
                  <span aria-hidden="true">0{i + 1}</span>
                  {t.items[id].name}
                </h3>
                <p className={styles.wayLede}>{t.items[id].text}</p>
                <p className={styles.wayOffer}>
                  <ExampleMark />
                  <span>
                    <b>{profiles[ways[id].profile].name}</b> {ways[id].offer}
                  </span>
                </p>
              </div>
              <div className={styles.wayImage}>
                <Image src={ways[id].image} alt={ways[id].alt} fill sizes="(max-width: 900px) 92vw, 42vw" />
              </div>
            </li>
          ))}
        </ul>
        <p className={styles.waysNote}>{t.note}</p>
      </div>
    </section>
  );
}

export function Fans() {
  const t = useMessages().home.fans;
  const { fan } = examples[useLocale()];
  const guest = useShell().visitor === 'guest';
  return (
    <section id="fuer-fans" className={cx(styles.sheet, styles.fans)} aria-labelledby="fans-title">
      <div className={cx(base.wrap, styles.fansGrid)}>
        <div className={styles.fansCopy}>
          <Title id="fans-title" first={t.title} second={t.titleSecond} />
          <p className={base.lede}>{t.lede}</p>
          <div className={styles.fansActions}>
            <Link className={cx(base.pill, base.black)} href={guest ? JOIN_PATH : MEMBER_HOME}>
              {guest ? t.create : t.account}
            </Link>
            <Link className={styles.textLink} href="/entdecken">
              {t.discover}
            </Link>
          </div>
        </div>
        <div className={styles.fansImage}>
          <Image src={fan.image} alt={fan.alt} fill sizes="(max-width: 900px) 92vw, 52vw" />
        </div>
        <ul className={styles.facts}>
          {t.facts.map((fact) => (
            <li key={fact.name}>
              <b>{fact.name}</b>
              <span>{fact.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function StudioLedger() {
  const t = useMessages().home.studio;
  return (
    <section id="studio" className={cx(styles.sheet, styles.studio)} aria-labelledby="studio-title">
      <div className={cx(base.wrap, styles.studioGrid)}>
        <div className={styles.studioHead}>
          <Title id="studio-title" first={t.title} second={t.titleSecond} />
          <p className={base.lede}>{t.lede}</p>
        </div>
        <ul className={styles.ledger}>
          {t.rows.map((row) => (
            <li key={row.name}>
              <h3>{row.name}</h3>
              <p>{row.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Die fünf Schritte des Onboardings unter ihren eigenen Namen. */
export function Start() {
  const t = useMessages().home.start;
  const names = useMessages().onboarding.steps;
  return (
    <section className={cx(styles.sheet, styles.start)} aria-labelledby="start-title">
      <div className={base.wrap}>
        <Title id="start-title" first={t.title} second={t.titleSecond} />
        <ol className={styles.steps}>
          {t.steps.map((text, i) => (
            <li key={text}>
              <b>{names[i]}</b>
              <span>{text}</span>
            </li>
          ))}
        </ol>
        <div className={styles.startEnd}>
          <Link className={cx(base.pill, base.black, styles.bigPill)} href={START_PATH}>
            {t.action}
          </Link>
          <p>{t.note}</p>
        </div>
      </div>
    </section>
  );
}
