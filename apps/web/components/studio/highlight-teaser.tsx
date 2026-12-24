import Image from 'next/image';
import Link from 'next/link';
import { useMessages } from '../i18n';
import { Icon } from '../icons';

/** Highlights für Seiten, in deren Tarif sie fehlen: links worum es geht, rechts wie es aussieht. */
export function HighlightTeaser({ canUpgrade }: { canUpgrade: boolean }) {
  const t = useMessages().highlights;
  return (
    <section className="hl-teaser" aria-labelledby="hl-teaser">
      <Image
        className="hl-art"
        src="/highlights.jpg"
        alt=""
        fill
        priority
        sizes="(max-width: 760px) 760px, (max-width: 1600px) 1500px, 2000px"
      />
      <div className="hl-pitch">
        <p className="hl-tag">{t.teaser.tag}</p>
        <h2 id="hl-teaser">{t.teaser.title}</h2>
        <p>{t.teaser.text}</p>
        <ul>
          {t.teaser.points.map((point) => (
            <li key={point}>
              <Icon name="ok" size={18} />
              {point}
            </li>
          ))}
        </ul>
        {canUpgrade ? (
          <Link className="btn primary" href="/studio/tarif">
            {t.toPlans}
          </Link>
        ) : (
          <p>{t.teaser.askOwner}</p>
        )}
      </div>
    </section>
  );
}
