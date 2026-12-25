'use client';
import {
  NETWORKS,
  PROFILE_NETWORKS,
  profileUrl,
  type ProfileLink,
  type ProfileNetwork,
} from '@aera/core/link-page';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import type { Theme } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { SocialIcon } from '../social-icons';
import { useAction } from '../use-action';

export interface ProfileImport {
  networks: ProfileNetwork[];
  draft: ProfileLink | null;
  failed: boolean;
}

export function SocialProfiles({
  networks,
  draft,
  failed,
  links,
  saved,
  settle,
}: ProfileImport & {
  links: ProfileLink[];
  saved: (links: ProfileLink[]) => void;
  settle: () => Promise<void>;
}) {
  const t = useMessages().studio.profiles;
  const { say, refresh } = useArea();
  const { run, pending, error, setError } = useAction();
  const [editing, edit] = useState<ProfileNetwork | null>(draft?.network ?? null);
  const [value, setValue] = useState(draft?.url ?? '');
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState(failed);
  const id = useId();

  function open(network: ProfileNetwork | null, url = '') {
    if (pending) return;
    edit(network);
    setValue(url);
    setInvalid(false);
    setFailure(false);
    setError('');
    if (draft || failed) window.history.replaceState(null, '', '/studio/design#netzwerke');
  }

  function save(network: ProfileNetwork, url: string | null) {
    void run(network, async () => {
      await settle();
      const next = links.filter((link) => link.network !== network);
      if (url) next.push({ network, url });
      const updated = await api<Theme>('PATCH', '/creators/me/theme', { social_links: next });
      saved(updated.social_links);
      edit(null);
      if (draft || failed) window.history.replaceState(null, '', '/studio/design#netzwerke');
      say(url ? t.saved : t.removed);
      refresh();
    });
  }

  return (
    <section id="netzwerke" className="panel" aria-labelledby={id}>
      <header>
        <h2 id={id}>{t.title}</h2>
        <p className="sub">{t.intro}</p>
      </header>
      <div className="inner">
        {failure && (
          <p role="alert" className="note">
            {t.failed}
          </p>
        )}
        {PROFILE_NETWORKS.map((network) => {
          const name = network === 'x' ? 'X (Twitter)' : NETWORKS[network].name;
          const link = links.find((l) => l.network === network);
          const active = editing === network;
          return (
            <div className="profile-network" key={network}>
              <div className="profile-row">
                <SocialIcon network={network} unframed />
                <div>
                  <strong>{name}</strong>
                  {link && (
                    <a className="sub" href={link.url} target="_blank" rel="noopener noreferrer">
                      {link.url}
                    </a>
                  )}
                </div>
                <button
                  className="btn small"
                  type="button"
                  aria-expanded={active}
                  aria-disabled={pending !== null}
                  onClick={() => (active ? open(null) : open(network, link?.url))}
                >
                  {active ? t.cancel : link ? t.edit : t.add}
                  <span className="vh"> · {name}</span>
                </button>
              </div>
              {active && (
                <form
                  className="profile-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const url = profileUrl(network, value);
                    if (!url) {
                      setInvalid(true);
                      return;
                    }
                    save(network, url);
                  }}
                >
                  {networks.includes(network) && (
                    <>
                      <button
                        type="button"
                        className="btn"
                        aria-disabled={pending !== null}
                        onClick={() =>
                          void run('connect', async () => {
                            await settle();
                            window.location.assign('/v1/social-profiles/' + network + '/start');
                          })
                        }
                      >
                        {t.connect(name)}
                      </button>
                      <p className="sub">{network === 'instagram' ? t.professional : t.importHint}</p>
                    </>
                  )}
                  <div className="field">
                    <label htmlFor={id + '-url'}>{t.address(name)}</label>
                    <input
                      id={id + '-url'}
                      value={value}
                      placeholder="@name"
                      maxLength={500}
                      autoCapitalize="none"
                      spellCheck={false}
                      autoComplete="off"
                      aria-invalid={invalid}
                      aria-describedby={id + '-error'}
                      onChange={(e) => {
                        setValue(e.target.value);
                        setInvalid(false);
                      }}
                    />
                    <p role="alert" className="err" id={id + '-error'}>
                      {invalid ? t.invalid(name) : error}
                    </p>
                  </div>
                  <div className="actions">
                    {link && (
                      <button
                        className="btn quiet start"
                        type="button"
                        aria-disabled={pending !== null}
                        onClick={() => save(network, null)}
                      >
                        {t.remove}
                      </button>
                    )}
                    <button className="btn primary" aria-disabled={pending !== null}>
                      {t.save}
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
