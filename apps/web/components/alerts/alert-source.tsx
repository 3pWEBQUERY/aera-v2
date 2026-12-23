'use client';
import { ALERT_PROTOCOL, ALERT_REVOKED, type AlertShow } from '@aera/core/alerts';
import { useEffect, useState } from 'react';
import { useMessages } from '../i18n';
import { AlertCard } from './alert-card';

const FIRST_RETRY = 1000;
const LAST_RETRY = 30_000;
/** Ausblenden, danach eine kurze Pause vor dem nächsten Alert. */
const LEAVE_MS = 400;
const GAP_MS = 500;

/** Zwei kurze Töne, solange der Creator keinen eigenen gewählt hat. */
function chime(volume: number) {
  const context = new AudioContext();
  const notes: [frequency: number, at: number][] = [
    [659.25, 0],
    [987.77, 0.14],
  ];
  for (const [frequency, at] of notes) {
    const tone = context.createOscillator();
    const level = context.createGain();
    const start = context.currentTime + at;
    tone.frequency.value = frequency;
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(volume * 0.5, start + 0.01);
    level.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
    tone.connect(level).connect(context.destination);
    tone.start(start);
    tone.stop(start + 1);
  }
  setTimeout(() => void context.close(), 1500);
}

interface Item {
  alert: AlertShow;
  audio: HTMLAudioElement | null;
}
type State = 'missing' | 'connecting' | 'open' | 'revoked';

/** Browser-Quelle für OBS und Streamlabs: durchsichtig, zeigt Alerts der Reihe nach. */
export function AlertSource() {
  const t = useMessages().alerts.source;
  const [state, setState] = useState<State>('connecting');
  const [current, setCurrent] = useState<AlertShow | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** OBS und Streamlabs melden sich mit diesem Objekt. Nur im gewöhnlichen Browser hilft ein Hinweis. */
  const [hint, setHint] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add('see-through');
    setHint(!('obsstudio' in window));
    const token = location.hash.slice(1);
    if (!token) return setState('missing');

    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retry = FIRST_RETRY;
    let stopped = false;
    const waiting: Item[] = [];
    /** Schon erhalten. Nach einem Abbruch schickt die API unbestätigte nochmals. */
    const known = new Set<string>();
    let playing = false;
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const play = async () => {
      if (playing) return;
      playing = true;
      for (let item = waiting.shift(); item && !stopped; item = waiting.shift()) {
        const { alert, audio } = item;
        const volume = alert.design.volume / 100;
        setLeaving(false);
        setCurrent(alert);
        if (socket?.readyState === WebSocket.OPEN) socket.send(alert.id);
        // Ohne Klick erlaubt ein gewöhnlicher Browser keinen Ton; das Bild läuft trotzdem.
        if (audio) audio.play().catch(() => {});
        else if (volume) chime(volume);
        await sleep(alert.duration_ms);
        setLeaving(true);
        await sleep(LEAVE_MS);
        audio?.pause();
        setCurrent(null);
        await sleep(GAP_MS);
      }
      playing = false;
    };
    const receive = (alert: AlertShow) => {
      if (known.has(alert.id) && !alert.again) return;
      known.add(alert.id);
      // Bild und Ton gleich laden, denn der Link zum Ton gilt nur kurz.
      if (alert.image_url) new Image().src = alert.image_url;
      let audio: HTMLAudioElement | null = null;
      if (alert.sound_url) {
        audio = new Audio(alert.sound_url);
        audio.preload = 'auto';
        audio.volume = alert.design.volume / 100;
      }
      waiting.push({ alert, audio });
      void play();
    };
    const connect = () => {
      const next = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/v1/alert-stream`, [
        ALERT_PROTOCOL,
        token,
      ]);
      socket = next;
      next.onopen = () => {
        retry = FIRST_RETRY;
        setState('open');
      };
      next.onmessage = ({ data }) => receive(JSON.parse(String(data)));
      next.onclose = ({ code }) => {
        if (stopped) return;
        if (code === ALERT_REVOKED) return setState('revoked');
        setState('connecting');
        timer = setTimeout(connect, retry * (0.5 + Math.random() / 2));
        retry = Math.min(retry * 2, LAST_RETRY);
      };
    };
    try {
      connect();
    } catch {
      // Zeichen, die in einem Token nicht vorkommen, nimmt der Browser gar nicht erst an.
      setState('missing');
    }
    // Wer den Link in der Adresszeile austauscht, erwartet die neue Quelle.
    const reload = () => location.reload();
    addEventListener('hashchange', reload);
    return () => {
      stopped = true;
      clearTimeout(timer);
      removeEventListener('hashchange', reload);
      document.documentElement.classList.remove('see-through');
      socket?.close();
    };
  }, []);

  return (
    <main id="inhalt" className="alert-source" aria-live="polite">
      <h1 className="vh">{t.title}</h1>
      {current && (
        <AlertCard
          key={current.id}
          text={current.text}
          message={current.message}
          image={current.image_url}
          design={current.design}
          leaving={leaving}
        />
      )}
      {hint && !current && <p className="alert-hint">{t[state]}</p>}
    </main>
  );
}
