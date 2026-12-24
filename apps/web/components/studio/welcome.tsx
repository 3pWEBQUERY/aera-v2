'use client';
import { WELCOME_MAX, WELCOME_TEXT_MAX } from '@aera/core/automations';
import { useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { WelcomeFlow } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Toggle } from './toggle';

/** Stunden nach dem Beitritt, die zur Auswahl stehen. */
const DELAYS = [0, 24, 48, 72, 168, 336, 720];
interface Step {
  key: number;
  delay_hours: number;
  text: string;
}

/** Automatische Nachrichten an neue Mitglieder (B-8). */
export function Welcome({ first }: { first: WelcomeFlow }) {
  const t = useMessages().keep.welcome;
  const id = useId();
  const { say } = useArea();
  const { run, pending, error, setError } = useAction();
  const [enabled, setEnabled] = useState(first.enabled);
  const next = useRef(first.messages.length || 1);
  // Beim ersten Mal steht ein Vorschlag da. Verschickt wird er erst, wenn der Ablauf eingeschaltet ist.
  const [steps, setSteps] = useState<Step[]>(() =>
    (first.messages.length ? first.messages : [{ delay_hours: 0, text: t.suggestion }]).map((m, key) => ({
      key,
      ...m,
    })),
  );
  const change = (key: number, data: Partial<Step>) =>
    setSteps((all) => all.map((step) => (step.key === key ? { ...step, ...data } : step)));
  const add = () => {
    const last = steps.at(-1)?.delay_hours ?? -1;
    const delay_hours = DELAYS.find((hours) => hours > last) ?? DELAYS.at(-1)!;
    setSteps((all) => [...all, { key: next.current++, delay_hours, text: '' }]);
  };
  const save = () => {
    if (enabled && !steps.length) return setError(t.missing);
    if (steps.some((step) => !step.text.trim())) return setError(t.empty);
    void run('save', async () => {
      const saved = await api<WelcomeFlow>('PUT', '/retention/welcome', {
        enabled,
        messages: steps.map(({ delay_hours, text }) => ({ delay_hours, text })),
      });
      setSteps(saved.messages.map((m) => ({ key: next.current++, ...m })));
      say(saved.enabled ? t.saved : t.savedOff);
    });
  };
  return (
    <section className="panel" aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{t.title}</h2>
        <p className="sub">{t.text}</p>
      </header>
      <form
        className="inner stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Toggle title={t.on} text={t.onText} checked={enabled} onChange={setEnabled} />
        <ol className="welcome-steps">
          {steps.map((step, i) => (
            <li key={step.key} className="stack">
              <div className="between">
                <div className="field">
                  <label htmlFor={`${id}-delay-${step.key}`}>{t.when(i + 1)}</label>
                  <select
                    id={`${id}-delay-${step.key}`}
                    value={step.delay_hours}
                    onChange={({ target }) => change(step.key, { delay_hours: Number(target.value) })}
                  >
                    {[...new Set([...DELAYS, step.delay_hours])]
                      .sort((a, b) => a - b)
                      .map((hours) => (
                        <option key={hours} value={hours}>
                          {t.delay(hours)}
                        </option>
                      ))}
                  </select>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.remove(i + 1)}
                  onClick={() => setSteps((all) => all.filter(({ key }) => key !== step.key))}
                >
                  <Icon name="trash" size={18} />
                </button>
              </div>
              <div className="field">
                <label htmlFor={`${id}-text-${step.key}`}>{t.message(i + 1)}</label>
                <textarea
                  id={`${id}-text-${step.key}`}
                  rows={4}
                  maxLength={WELCOME_TEXT_MAX}
                  value={step.text}
                  onChange={({ target }) => change(step.key, { text: target.value })}
                />
              </div>
            </li>
          ))}
        </ol>
        <p className="sub">{t.hint}</p>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          {steps.length < WELCOME_MAX && (
            <button type="button" className="btn quiet" onClick={add}>
              <Icon name="plus" size={18} />
              {t.add}
            </button>
          )}
          <button className="btn" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </section>
  );
}
