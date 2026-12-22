'use client';
import { isHandle, NAME_MAX, toHandle } from '@aera/core/onboarding';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { HandleCheck } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import type { Form, SetForm } from './form';

export type AddressErrors = { name?: string; handle?: string; birth?: string };

/** Prüft die Adresse kurz nach der letzten Eingabe. Antworten auf ältere Eingaben zählen nicht. */
function useHandleCheck(handle: string, attempt: number) {
  const [check, setCheck] = useState<HandleCheck | null>(null);
  useEffect(() => {
    if (!isHandle(handle)) return;
    let current = true;
    const timer = setTimeout(() => {
      api<HandleCheck>('GET', `/handles/${encodeURIComponent(handle)}`)
        .then((result) => current && setCheck(result))
        // Ohne Antwort entscheidet die Prüfung beim Speichern.
        .catch(() => {});
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [handle, attempt]);
  return check?.handle === handle ? check : null;
}

export function StepAddress({
  form,
  set,
  errors,
  attempt,
  host,
}: {
  form: Form;
  set: SetForm;
  errors: AddressErrors;
  attempt: number;
  host: string;
}) {
  const t = useMessages().onboarding;
  const check = useHandleCheck(form.handle, attempt);
  const birth = useRef<(HTMLInputElement | null)[]>([]);
  const valid = isHandle(form.handle);
  const taken = valid && check?.available === false;

  function setBirth(index: number, value: string) {
    const digits = value.replace(/\D/g, '');
    const next = [...form.birth] as Form['birth'];
    next[index] = digits;
    set({ birth: next });
    if (index < 2 && digits.length === 2 && digits.length > form.birth[index]!.length) {
      birth.current[index + 1]?.focus();
    }
  }

  return (
    <>
      <div className="field">
        <label htmlFor="name">{t.name}</label>
        <input
          id="name"
          maxLength={NAME_MAX}
          autoComplete="off"
          placeholder={t.namePlaceholder}
          value={form.name}
          onChange={({ target }) =>
            set({ name: target.value, ...(!form.handleTouched && { handle: toHandle(target.value) }) })
          }
          aria-invalid={Boolean(errors.name)}
          aria-describedby="name-error"
        />
        <p className="err" id="name-error">
          {errors.name}
        </p>
      </div>
      <div className="field">
        <label htmlFor="handle">{t.handle}</label>
        <span className="affix">
          <input
            id="handle"
            maxLength={40}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            placeholder="miravale"
            value={form.handle}
            onChange={({ target }) =>
              set({ handle: target.value.toLowerCase().trim(), handleTouched: target.value !== '' })
            }
            aria-invalid={Boolean(errors.handle) || taken}
            aria-describedby="handle-state"
          />
          <span>.{host}</span>
        </span>
        <div id="handle-state" aria-live="polite">
          {!form.handle ? (
            errors.handle ? (
              <p className="err">{errors.handle}</p>
            ) : (
              <p className="sub">{t.handleHint}</p>
            )
          ) : !valid ? (
            <p className="err">{t.handleInvalid}</p>
          ) : taken ? (
            <p className="err">{t.handleTaken(form.handle)}</p>
          ) : check ? (
            <p className="ok-line">
              <Icon name="ok" size={15} />
              {t.handleFree(`${form.handle}.${host}`)}
            </p>
          ) : (
            <p className="sub">{t.handleChecking}</p>
          )}
        </div>
        {taken && check.suggestions.length > 0 && (
          <div className="choices" role="group" aria-label={t.handleIdeas}>
            {check.suggestions.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => {
                  set({ handle: idea, handleTouched: true });
                  document.getElementById('handle')?.focus();
                }}
              >
                {idea}
              </button>
            ))}
          </div>
        )}
      </div>
      <fieldset aria-describedby="birth-state">
        <legend>{t.birthDate}</legend>
        <div className="birth">
          {(
            [
              [t.day, t.dayShort, 'bday-day'],
              [t.month, t.monthShort, 'bday-month'],
              [t.year, t.yearShort, 'bday-year'],
            ] as const
          ).map(([label, placeholder, autoComplete], i) => (
            <input
              key={autoComplete}
              id={autoComplete}
              ref={(el) => {
                birth.current[i] = el;
              }}
              inputMode="numeric"
              maxLength={i === 2 ? 4 : 2}
              aria-label={label}
              placeholder={placeholder}
              autoComplete={autoComplete}
              value={form.birth[i]}
              onChange={({ target }) => setBirth(i, target.value)}
              aria-invalid={Boolean(errors.birth)}
            />
          ))}
        </div>
        <p className={errors.birth ? 'err' : 'sub'} id="birth-state">
          {errors.birth ?? t.birthHint}
        </p>
      </fieldset>
      <label className="check boxed">
        <input
          type="checkbox"
          checked={form.fromPatreon}
          onChange={({ target }) => set({ fromPatreon: target.checked })}
        />
        <span>
          <strong>{t.patreon}</strong>
          <small>{t.patreonHint}</small>
        </span>
      </label>
    </>
  );
}
