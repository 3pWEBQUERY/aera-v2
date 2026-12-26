import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { SecondFactorLink, SplitHint } from '../splits';
import { GuestInviteSheet } from './guest-posts';
import styles from './collab.module.css';

export function CollabStart({ compact, onShare }: { compact: boolean; onShare: () => void }) {
  const { splits: t, guests, packs } = useMessages();
  const { data, say, refresh } = useArea();
  const { user } = data;
  const [inviting, setInviting] = useState(false);
  const security = <SecondFactorLink user={user} path="/studio/kooperationen" />;
  const share = (
    <button type="button" className="btn primary" onClick={onShare}>
      <Icon name="plus" size={18} />
      {t.share}
    </button>
  );
  const invite = user.mfa_verified && (
    <button type="button" className="btn" onClick={() => setInviting(true)}>
      <Icon name="community" size={18} />
      {guests.invite}
    </button>
  );
  const offers = (
    <Link className="btn" href="/studio/angebote">
      {packs.goToOffers}
      <Icon name="forth" size={18} />
    </Link>
  );

  return (
    <>
      {compact ? (
        <>
          {!user.mfa_verified && <SplitHint text={[t.secure]}>{security}</SplitHint>}
          <div className={styles.actions}>
            {user.mfa_verified && share}
            {invite}
            {offers}
          </div>
        </>
      ) : (
        <div className={styles.start}>
          <section className={`scheme-light ${styles.hero}`} aria-labelledby="collab-title">
            <Image
              className={styles.photo}
              src="/kooperationen.webp"
              width={1672}
              height={941}
              sizes="(max-width: 700px) 100vw, (max-width: 1600px) 58vw, 900px"
              alt=""
              loading="eager"
            />
            <div className={styles.copy}>
              <h2 id="collab-title">
                {t.headline.start} <em>{t.headline.end}</em>
              </h2>
              <p>{user.mfa_verified ? t.lead : t.secure}</p>
              {user.mfa_verified ? share : security}
            </div>
          </section>
          <div className={styles.options}>
            <section className={`panel ${styles.option}`} aria-labelledby="start-guest">
              <span className={styles.pen}>
                <Icon name="edit" size={22} />
              </span>
              <h2 id="start-guest">{guests.title}</h2>
              <p>{guests.intro}</p>
              {invite || (
                <span className={styles.locked}>
                  <Icon name="lock" size={16} />
                  {t.locked}
                </span>
              )}
            </section>
            <section className={`panel ${styles.option}`} aria-labelledby="start-bundle">
              <span className={styles.pack}>
                <Icon name="collections" size={22} />
              </span>
              <h2 id="start-bundle">{packs.offers}</h2>
              <p>{packs.jointIntro}</p>
              {offers}
            </section>
          </div>
        </div>
      )}
      {inviting && (
        <GuestInviteSheet
          onClose={() => setInviting(false)}
          onDone={(text) => {
            setInviting(false);
            say(text);
            refresh();
          }}
        />
      )}
    </>
  );
}
