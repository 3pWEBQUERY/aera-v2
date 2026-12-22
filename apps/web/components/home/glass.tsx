'use client';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { formatPrice } from '@/lib/money';
import { useLocale, useMessages } from '../i18n';
import { ExampleMark } from './dialogs';
import { examples } from './examples';
import { FilmToggle, Loop } from './films';
import base from './Home.module.css';
import styles from './Landing.module.css';
import { useReducedMotion, useScrollFrame } from './motion';
import { between, crossProgress, easeInOut, pinProgress } from './scroll';
import { Title } from './sections';
import { cx, LineIcon } from './shell';

/** Dieselbe Bedingung steht in Landing.module.css. */
const PINNED = '(min-width: 900px) and (min-height: 620px)';

/** Ein Beispielbeitrag hinter Milchglas, das beim Scrollen abgewischt wird. */
export function Glass() {
  const t = useMessages().home.glass;
  const { locked, profiles } = examples[useLocale()];
  const owner = profiles[locked.profile];
  const reduced = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  // Ohne Bewegung stehen beide Zustände nebeneinander.
  const [step, setStep] = useState<'both' | 'before' | 'after'>('both');

  useScrollFrame(() => {
    const section = sectionRef.current;
    const card = cardRef.current;
    if (!section || !card) return;
    const viewport = window.innerHeight;
    const box = section.getBoundingClientRect();
    setInView(box.top < viewport && box.bottom > 0);
    if (reduced) {
      section.style.removeProperty('--w');
      setStep('both');
      return;
    }
    const wiped = easeInOut(
      window.matchMedia(PINNED).matches
        ? between(pinProgress(box, viewport), 0.16, 0.7)
        : crossProgress(card.getBoundingClientRect(), viewport, 0.52, 0.14),
    );
    section.style.setProperty('--w', wiped.toFixed(4));
    setStep(wiped < 0.5 ? 'before' : 'after');
  }, reduced);

  return (
    <section
      ref={sectionRef}
      id="mitgliedschaft"
      className={cx(styles.sheet, styles.glass)}
      aria-labelledby="glass-title"
      data-step={step}
    >
      <div className={styles.glassStage}>
        <div className={cx(base.wrap, styles.glassGrid)}>
          <div className={styles.glassCopy}>
            <Title id="glass-title" first={t.title} second={t.titleSecond} />
            <p className={base.lede}>{t.lede}</p>
            <ol className={styles.glassSteps}>
              <li data-step="before">
                <b>{t.before}</b>
                <span>{t.beforeText}</span>
              </li>
              <li data-step="after">
                <b>{t.after}</b>
                <span>{t.afterText}</span>
              </li>
            </ol>
          </div>
          <div className={styles.glassSide}>
            <div ref={cardRef} className={styles.post} role="img" aria-label={t.figure(owner.name)}>
              <div className={styles.postHead}>
                <Image src={owner.photo} alt="" width={96} height={72} sizes="48px" />
                <span>
                  <b>{owner.name}</b>
                  <span>
                    {owner.category}, {owner.city}
                  </span>
                </span>
                <ExampleMark />
              </div>
              <div className={styles.postMedia}>
                <Image src={locked.image} alt="" fill sizes="(max-width: 900px) 92vw, 44vw" />
                <Loop film={locked.film} inView={inView && step !== 'before'} />
                <span className={styles.postOpen}>
                  <LineIcon path="m5 12.5 4.5 4.5L19 7.5" />
                  {t.open}
                </span>
                <span className={styles.frost}>
                  {/* Wie im Produkt eine eigene, winzige Datei: Das Original wird nicht im Browser unscharf gemacht. */}
                  <img src={locked.frosted} alt="" width={64} height={48} decoding="async" />
                  <span className={styles.frostNote}>
                    <LineIcon path="M7 10.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10.5V7a4 4 0 0 1 8 0v3.5" />
                    {t.locked(formatPrice(locked.priceMinor))}
                  </span>
                  <span className={styles.frostBuy}>{t.unlock}</span>
                </span>
                <i className={styles.frostEdge} />
              </div>
              <div className={styles.postText}>
                <b>{locked.title}</b>
                <span>{locked.excerpt}</span>
              </div>
            </div>
            <FilmToggle className={styles.glassToggle} />
          </div>
        </div>
      </div>
    </section>
  );
}
