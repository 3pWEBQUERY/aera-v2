'use client';

import type { AstraHistory, AstraTurn } from '@aera/core/assistant';
import { formatLocale } from '@aera/core/translation';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '@/lib/api';
import { useLocale } from '../i18n';
import { Icon, type IconName } from '../icons';
import { AstraMascot, type AstraMood } from './mascot';
import { astraText } from './text';
import { useAstraVoice } from './voice';
import styles from './assistant.module.css';

const endpoint = '/studio/astra';
const StudioContext = createContext<((node: HTMLDivElement | null) => void) | null>(null);
export function AstraStudio() {
  const mount = useContext(StudioContext);
  return <div ref={mount} className={styles.slot} />;
}

export function AstraProvider({
  creator,
  origin,
  children,
}: {
  creator: string | null;
  origin: string;
  children: ReactNode;
}) {
  const [target, mount] = useState<HTMLDivElement | null>(null);
  return (
    <StudioContext value={mount}>
      {children}
      {creator && <Astra key={creator} creator={creator} target={target} origin={origin} />}
    </StudioContext>
  );
}

function Action({
  name,
  icon,
  onClick,
  disabled = false,
}: {
  name: string;
  icon: IconName;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className={styles.icon}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={name}
      title={name}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}

type Busy = 'thinking' | 'working' | null;
function Astra({
  creator,
  target,
  origin,
}: {
  creator: string;
  target: HTMLDivElement | null;
  origin: string;
}) {
  const locale = useLocale();
  const t = astraText[locale];
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [awake, wake] = useState(false);
  const [lift, setLift] = useState(0);
  const drag = useRef<{ y: number; bottom: number; moved: boolean } | null>(null);
  const [muted, mute] = useState(false);
  const [consent, agree] = useState(false);
  const [history, setHistory] = useState<AstraHistory | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState('');
  const [prompt, write] = useState('');
  const [sent, setSent] = useState('');
  const [settings, showSettings] = useState(false);
  const [clearing, clear] = useState(false);
  const [happy, smile] = useState(false);
  const [loading, load] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const sequence = useRef(0);
  const canPlay = useRef(false);
  const expanded = !!target || open;
  const pref = 'ovateo.astra.v1.' + creator;
  const headers = { 'x-workspace': creator };
  const voice = useAstraVoice({ lang: locale, onTranscript: (text) => void ask(text, 'voice') });
  const { cancel, start, silence, speak } = voice;
  const mood: AstraMood = voice.listening
    ? 'listening'
    : (busy ??
      (voice.speaking
        ? 'speaking'
        : error || voice.error
          ? 'error'
          : happy
            ? 'happy'
            : awake || expanded
              ? 'idle'
              : 'sleeping'));
  const turns = history?.turns ?? [];
  const last = turns.at(-1);
  const available = history?.available === true;
  const status = voice.listening ? t.listening : busy ? t[busy] : voice.speaking ? t.speaking : '';
  const name = history?.model?.replace(/^gpt-([0-9.]+)-astra$/, 'Astra $1') ?? 'Astra';
  const prefs = useCallback(
    (key: string, value?: boolean) => {
      try {
        if (value === undefined) return localStorage.getItem(pref + key) === '1';
        localStorage.setItem(pref + key, value ? '1' : '0');
      } catch {
        /* Im privaten Modus gelten Einstellungen für die aktuelle Ansicht. */
      }
      return false;
    },
    [pref],
  );
  useEffect(() => {
    agree(prefs('.enabled'));
    mute(prefs('.mute'));
  }, [prefs]);
  useEffect(() => {
    if (!awake || expanded) return;
    const timer = setTimeout(() => wake(false), 14000);
    return () => clearTimeout(timer);
  }, [awake, expanded]);
  useEffect(() => {
    if (!happy) return;
    const timer = setTimeout(() => smile(false), 4200);
    return () => clearTimeout(timer);
  }, [happy]);
  const reload = useCallback(async () => {
    if (lock.current) return;
    const id = ++sequence.current;
    try {
      const current = await api<AstraHistory>('GET', endpoint, undefined, { 'x-workspace': creator });
      if (id === sequence.current) {
        setHistory(current);
        setError('');
      }
    } catch {
      if (id === sequence.current) setError(t.error);
    } finally {
      if (id === sequence.current) load(false);
    }
  }, [creator, t.error]);
  useEffect(() => {
    if (!expanded && !consent) return;
    void reload();
    if (!expanded) return;
    const sync = (event: Event) => {
      if (event instanceof StorageEvent && event.key !== pref + '.sync') return;
      if (!document.hidden) void reload();
    };
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
    };
  }, [expanded, reload, target, consent, pref]);
  useEffect(() => {
    canPlay.current = expanded && !muted;
    if (!expanded) cancel();
    return () => {
      canPlay.current = false;
    };
  }, [expanded, muted, cancel]);
  useEffect(() => {
    if (!turns.some((t) => t.state === 'running') || !expanded) return;
    const timer = setTimeout(() => void reload(), 3000);
    return () => clearTimeout(timer);
  }, [turns, expanded, reload]);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [last?.id, last?.state, busy, expanded, target, consent, settings]);
  useEffect(() => {
    if (target) setOpen(false);
  }, [target]);
  useEffect(() => {
    function adjust() {
      setLift((value) => Math.max(0, Math.min(value, window.innerHeight - 190)));
    }
    window.addEventListener('resize', adjust);
    return () => window.removeEventListener('resize', adjust);
  }, []);
  function close() {
    cancel();
    setOpen(false);
    clear(false);
    showSettings(false);
    wake(true);
    launcher.current?.focus();
  }
  function finish(row: AstraTurn) {
    setHistory(
      (h) =>
        h && {
          ...h,
          turns: [...h.turns.filter((x) => x.id !== row.id), row]
            .sort((a, b) => a.id.localeCompare(b.id))
            .slice(-100),
        },
    );
    smile(row.state === 'done' || row.state === 'answered');
    if (canPlay.current && voice.canSpeak)
      speak(
        row.state === 'done'
          ? t.done + '. ' + row.steps.map((s) => s.title).join('. ')
          : row.state === 'cancelled'
            ? t.cancelled
            : row.answer + (row.state === 'pending' ? ' ' + t.confirmHint : ''),
      );
    try {
      localStorage.setItem(pref + '.sync', String(Date.now()));
    } catch {
      /* Ohne Speicher aktualisiert sich der Verlauf beim nächsten Öffnen. */
    }
  }
  async function request(phase: NonNullable<Busy>, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    ++sequence.current;
    setBusy(phase);
    setError('');
    cancel();
    showSettings(false);
    try {
      await action();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      setError(
        code === 'astra_stale'
          ? t.stale
          : ['too_many_requests', 'ai_disabled', 'ai_unavailable'].includes(code)
            ? t.unavailable
            : t.error,
      );
      if (code === 'astra_stale') setTimeout(() => void reload(), 1200);
    } finally {
      setBusy(null);
      setSent('');
      lock.current = false;
    }
  }
  async function ask(text: string, source: 'voice' | 'text') {
    const message = text.trim();
    if (!consent || !message || !available || lock.current) return;
    if (message.length > 3000) {
      write(message);
      setError(t.error);
      return;
    }
    setSent(message);
    if (source === 'text') write('');
    await request('thinking', async () => {
      try {
        const row = await api<AstraTurn>(
          'POST',
          endpoint,
          {
            prompt: message,
            source,
            locale,
            consent: true,
            area: path.startsWith('/studio') ? path.split('/').slice(0, 3).join('/').slice(0, 80) : '/',
          },
          headers,
        );
        finish(row);
      } catch (err) {
        write(message);
        throw err;
      }
    });
  }
  const decide = (id: string, apply: boolean) =>
    request('working', async () => {
      const job = turns.find((turn) => turn.id === id);
      if (
        apply &&
        job?.steps.some((step) => step.href === '/studio/website') &&
        document.querySelector('[data-website-unsaved]')
      ) {
        setError(t.unsaved);
        return;
      }
      const row = await api<AstraTurn>('POST', endpoint + '/' + id + '/decision', { apply }, headers);
      finish(row);
      if (row.completed) router.refresh();
    });
  const remove = () =>
    request('working', async () => {
      await api('DELETE', endpoint, undefined, headers);
      setHistory((h) => h && { ...h, turns: [] });
      clear(false);
      write('');
      prefs('.enabled', false);
      agree(false);
      try {
        localStorage.setItem(pref + '.sync', String(Date.now()));
      } catch {
        /* Ohne Speicher aktualisiert sich der Verlauf beim nächsten Öffnen. */
      }
    });
  function microphone() {
    if (voice.listening) {
      voice.stop();
      return;
    }
    setError('');
    showSettings(false);
    clear(false);
    start();
  }
  function launch() {
    setLift(0);
    if (open && !target) {
      close();
      return;
    }
    wake(true);
    if (target) target.scrollIntoView({ block: 'center' });
    else setOpen(true);
    if (consent && voice.supported && !busy && history?.available !== false) {
      if (history) microphone();
      else void reload();
    } else if (target || consent) setTimeout(() => field.current?.focus(), 0);
  }
  const panel = (
    <section
      className={target ? styles.studio : styles.popover}
      role={target ? 'region' : 'dialog'}
      aria-label="Astra"
      id="astra-panel"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          if (voice.listening || voice.speaking) cancel();
          else if (!target) close();
          else showSettings(false);
        }
      }}
    >
      <div className={styles.head}>
        <div className={styles.brand}>
          <span className={styles.star} aria-hidden="true">
            ✦
          </span>
          <strong>{name}</strong>
        </div>
        <div className={styles.actions}>
          {voice.canSpeak && (
            <Action
              icon={muted ? 'muted' : 'volume'}
              name={muted ? t.unmute : t.mute}
              onClick={() => {
                silence();
                mute(!muted);
                prefs('.mute', !muted);
              }}
            />
          )}
          {(consent || turns.length > 0) && (
            <Action
              icon="settings"
              name={t.settings}
              onClick={() => {
                cancel();
                showSettings(!settings);
                clear(false);
              }}
            />
          )}
          {!target && (
            <>
              <a
                className={styles.icon}
                href={origin + '/studio/assistent#astra-panel'}
                aria-label={t.studio}
                title={t.studio}
              >
                <Icon name="external" size={18} />
              </a>
              <Action icon="close" name={t.close} onClick={close} />
            </>
          )}
        </div>
      </div>
      {settings && (
        <div className={styles.privacy}>
          <p>{t.privacy}</p>
          {clearing ? (
            <>
              <strong>{t.clearHint}</strong>
              <div className={styles.actions}>
                <button className={styles.danger} type="button" disabled={!!busy} onClick={remove}>
                  {t.clear}
                </button>
                <button type="button" onClick={() => clear(false)}>
                  {t.cancel}
                </button>
              </div>
            </>
          ) : (
            <button type="button" className={styles.danger} disabled={!!busy} onClick={() => clear(true)}>
              {t.clear}
            </button>
          )}
        </div>
      )}
      <div className={styles.log} ref={thread} role="log" aria-label={t.history} aria-live="polite">
        {turns.map((turn) => (
          <article key={turn.id} className={styles.turn}>
            <div className={styles.you}>
              <div>{turn.prompt}</div>
              <small>
                {turn.source === 'voice' ? t.voice : t.typed} ·{' '}
                {new Date(turn.createdAt).toLocaleString(formatLocale(locale), {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </small>
            </div>
            <div className={styles.reply}>
              <span className={styles.star} aria-hidden="true">
                ✦
              </span>
              <div>
                <div className={styles.author}>
                  <strong>Astra</strong>
                  {voice.canSpeak && (
                    <Action
                      icon="volume"
                      name={t.unmute}
                      disabled={voice.listening}
                      onClick={() => (voice.speaking ? silence() : speak(turn.answer))}
                    />
                  )}
                </div>
                <p>{turn.answer}</p>
                {!!turn.steps.length && (
                  <div className={styles.plan} data-state={turn.state}>
                    <strong>
                      {turn.state === 'running' ? t.working : turn.state === 'answered' ? '' : t[turn.state]}
                    </strong>
                    {turn.steps.map((step, i) => (
                      <details key={i} open={turn.state === 'pending'}>
                        <summary>
                          {i < turn.completed ? '✓ ' : ''}
                          {step.title}
                        </summary>
                        {step.detail && <pre>{step.detail}</pre>}
                        <a href={origin + step.href}>{t.studio} ↗</a>
                      </details>
                    ))}
                    {turn.state === 'pending' && (
                      <>
                        <p>{t.confirmHint}</p>
                        <div className={styles.decide}>
                          <button
                            type="button"
                            className={styles.primary}
                            disabled={!!busy || voice.listening}
                            onClick={() => decide(turn.id, true)}
                          >
                            {t.apply}
                          </button>
                          <button type="button" disabled={!!busy} onClick={() => decide(turn.id, false)}>
                            {t.discard}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </article>
        ))}
        {(!consent || !turns.length) && !sent && (
          <div className={styles.greeting}>
            <AstraMascot size={target ? 122 : 94} mood={mood} />
            <h2>{t.hello}</h2>
            <p>{consent ? t.hint : t.privacy}</p>
            {!consent && (
              <button
                type="button"
                className={styles.primary}
                disabled={!available}
                onClick={() => {
                  prefs('.enabled', true);
                  agree(true);
                  setTimeout(() => field.current?.focus(), 0);
                }}
              >
                {t.agree}
              </button>
            )}
            {consent && target && (
              <div className={styles.suggestions}>
                {[t.site, t.post, t.profile].map((text) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => {
                      write(text + ' ');
                      field.current?.focus();
                    }}
                  >
                    {text}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {sent && (
          <div className={styles.you}>
            <div>{sent}</div>
          </div>
        )}
      </div>
      {status && (
        <div role="status" className={styles.activity}>
          <i />
          <i />
          <i />
          <i />
          {status}
          {(voice.listening || voice.speaking) && (
            <button type="button" onClick={cancel}>
              {t.cancel}
            </button>
          )}
        </div>
      )}
      {(error || voice.error || (!loading && !available)) && (
        <div className={styles.alert} role="alert">
          {error || voice.error || t.unavailable}
          {voice.interim && !voice.listening ? (
            <button
              type="button"
              onClick={() => {
                write(voice.interim);
                cancel();
              }}
            >
              {voice.interim}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                cancel();
                void reload();
              }}
            >
              {t.retry}
            </button>
          )}
        </div>
      )}
      {consent && (
        <div className={styles.footer}>
          {voice.listening && voice.interim && <p>{voice.interim}</p>}
          <form
            className={styles.composer}
            onSubmit={(e) => {
              e.preventDefault();
              void ask(prompt, 'text');
            }}
          >
            {voice.supported && (
              <button
                type="button"
                className={styles.microphone}
                aria-label={voice.listening ? t.stop : t.start}
                title={voice.listening ? t.stop : t.start}
                aria-pressed={voice.listening}
                onClick={microphone}
                disabled={!available || !!busy}
              >
                {voice.listening ? <span /> : <Icon name="mic" size={23} />}
              </button>
            )}
            <textarea
              rows={1}
              maxLength={3000}
              value={prompt}
              ref={field}
              aria-label={t.text}
              placeholder={t.text}
              disabled={voice.listening || !!busy}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(prompt, 'text');
                }
              }}
            />
            <button
              type="submit"
              disabled={!available || !!busy || !prompt.trim() || voice.listening}
              className={styles.send}
              aria-label={t.send}
              title={t.send}
            >
              <svg
                aria-hidden="true"
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 20V4m-7 7 7-7 7 7" />
              </svg>
            </button>
          </form>
          {!voice.supported && <small>{t.noVoice}</small>}
          {!target && (
            <a className={styles.studioLink} href={origin + '/studio/assistent#astra-panel'}>
              {t.history} <Icon name="external" size={15} />
            </a>
          )}
        </div>
      )}
    </section>
  );
  return (
    <>
      {target ? createPortal(panel, target) : open ? panel : null}
      <button
        ref={launcher}
        type="button"
        className={styles.launch}
        title={t.open}
        aria-label={open && !target ? t.close : t.open}
        aria-expanded={expanded}
        aria-controls={expanded ? 'astra-panel' : undefined}
        onPointerEnter={() => wake(true)}
        onFocus={() => wake(true)}
        style={{ translate: '0 -' + lift + 'px' }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          drag.current = { y: e.clientY, bottom: lift, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const pos = drag.current;
          if (!pos || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const delta = pos.y - e.clientY;
          if (!pos.moved && Math.abs(delta) < 9) return;
          pos.moved = true;
          setLift(Math.max(0, Math.min(pos.bottom + delta, window.innerHeight - 190)));
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClick={(e) => {
          if (!drag.current?.moved || e.detail === 0) launch();
          drag.current = null;
        }}
      >
        <AstraMascot mood={mood} size={84} />
        {voice.supported && (
          <span aria-hidden="true">
            <Icon name="mic" size={15} />
          </span>
        )}
      </button>
    </>
  );
}
