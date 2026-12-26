'use client';

import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { languageNames } from '@aera/core/translation';
import { useMessages } from '@/components/i18n';
import { Icon } from '@/components/icons';
import { videoTime, type HelpVideo } from './inhalt';

interface Props {
  video: HelpVideo;
  language: 'de' | 'en';
  title: string;
  steps: string[];
}

export function VideoGuide({ video, language, title, steps }: Props) {
  const t = useMessages().help.guides;
  const player = useRef<HTMLVideoElement>(null);
  const [music, setMusic] = useState(false);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(-1);
  const full = video.id === 'tutorial';
  const poster = `/tutorials/${video.id}-${language}.webp`;
  const source = `/tutorials/${video.id}${music ? '-music' : ''}-${language}.mp4`;

  function play(el: HTMLVideoElement) {
    // Bei blockierter Wiedergabe bleiben die nativen Bedienelemente verfügbar.
    void el.play().catch(() => {});
  }

  function jump(time: number) {
    const el = player.current!;
    el.currentTime = time;
    play(el);
    el.scrollIntoView({ block: 'nearest' });
  }

  function switchAudio(next: boolean) {
    if (next === music) return;
    const el = player.current!;
    const playing = !el.paused;
    const time = el.ended ? 0 : el.currentTime;
    setFailed(false);
    // Beide Fassungen haben dieselbe Bildspur. Den Wechsel direkt im Klick ausführen,
    // damit auch mobile Browser eine laufende Wiedergabe fortsetzen dürfen.
    flushSync(() => setMusic(next));
    if (time) el.currentTime = time;
    if (playing) play(el);
  }

  return (
    <div className="hc-guide">
      <figure>
        <video
          ref={player}
          controls
          playsInline
          preload="none"
          aria-label={title}
          poster={poster}
          width={1920}
          height={1080}
          src={source}
          onError={() => setFailed(true)}
          onTimeUpdate={(e) => {
            const time = e.currentTarget.currentTime;
            setCurrent(video.times.findLastIndex((start) => time >= start));
          }}
        >
          <track
            key={String(music)}
            kind="captions"
            label={languageNames[language]}
            srcLang={language}
            src={`/tutorials/${full && !music ? 'tutorial' : 'music'}-${language}.vtt`}
          />
          {t.failed}
        </video>
        <figcaption>
          <span className="hc-runtime">
            <Icon name="film" size={18} />
            <span lang={language}>{languageNames[language]}</span> · {videoTime(video.duration)}
          </span>
          {full && (
            <div className="hc-audio">
              <button type="button" aria-pressed={!music} onClick={() => switchAudio(false)}>
                {t.voice}
              </button>
              <button type="button" aria-pressed={music} onClick={() => switchAudio(true)}>
                {t.music}
              </button>
            </div>
          )}
        </figcaption>
        {failed && <p role="status">{t.failed}</p>}
      </figure>
      <section>
        <h2>{t.steps}</h2>
        <ol>
          {steps.map((step, index) => {
            const time = video.times[index]!;
            return (
              <li key={time} aria-current={current === index ? 'step' : undefined}>
                <button
                  type="button"
                  aria-label={t.jump + ' ' + videoTime(time)}
                  disabled={failed}
                  onClick={() => jump(time)}
                >
                  <Icon name="play" size={15} />
                  {videoTime(time)}
                </button>
                <span>{step}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
