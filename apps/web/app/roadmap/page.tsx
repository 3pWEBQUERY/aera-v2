import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import Image from 'next/image';
import base from '@/components/home/Home.module.css';
import { LineIcon, Shell } from '@/components/home/shell';
import { platformMetadata } from '@/lib/platform-seo';
import { getMessages, getUser } from '@/lib/server';
import landscape from '../../public/roadmap.webp';
import { Projects } from './projects';
import styles from './Roadmap.module.css';

export const viewport: Viewport = { themeColor: '#242333' };

export async function generateMetadata(): Promise<Metadata> {
  const { roadmap } = (await getMessages()).home;
  return platformMetadata('/roadmap', roadmap.metaTitle, roadmap.intro);
}

export default async function Page() {
  const user = (await cookies()).has('session') ? await getUser().catch(() => null) : null;
  const { roadmap: t } = (await getMessages()).home;
  return (
    <Shell visitor={!user ? 'guest' : user.creator_id || user.team ? 'creator' : 'fan'}>
      <section className={styles.hero} aria-labelledby="roadmap-title">
        <div className={styles.landscape}>
          <Image src={landscape} alt="" fill preload unoptimized />
        </div>
        <div className={`${base.wrap} ${styles.copy}`} data-mast="over">
          <p className={styles.eyebrow}>Ovateo {t.label}</p>
          <h1 id="roadmap-title" className={base.display}>
            {t.title} <em>{t.accent}</em>
          </h1>
          <p className={`${base.lede} ${styles.intro}`}>{t.intro}</p>
          <a className={`${base.pill} ${styles.jump}`} href="#roadmap">
            {t.jump} <LineIcon path="M12 4v16m-7-7 7 7 7-7" />
          </a>
        </div>
      </section>
      <Projects />
    </Shell>
  );
}
