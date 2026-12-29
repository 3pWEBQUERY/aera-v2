'use client';
import {
  AUTOMATION_NAME_MAX,
  AUTOMATION_STEPS_MAX,
  forTiers,
  TRIGGERS,
  type Trigger,
} from '@aera/core/automations';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { AutomationInput, AutomationStep, StudioChoice } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { Toggle } from '../studio/toggle';
import { useAction } from '../use-action';
import { useArea } from './area';
import { CatalogMore, CatalogSearch, TargetSelect, useCatalog } from './catalog';
import { Sheet } from './sheet';

/** Stunden nach dem Auslöser und Tage Zugang, die zur Auswahl stehen. */
const DELAYS = [0, 1, 24, 48, 72, 168, 336, 720, 1440];
const DAYS = [7, 14, 30, 90, 365];
/** Ein eigener Wert, den es in der Auswahl nicht gibt, bleibt erhalten. */
const withOwn = (list: number[], own: number) => [...new Set([...list, own])].sort((a, b) => a - b);

type Step = AutomationStep & { key: number };
/** Feld, das noch fehlt: der Name oder ein Schritt. */
type Wrong = 'name' | number | null;

/** Automation anlegen oder ändern (ST-8). */
export function AutomationEditor({
  id,
  first,
  targets = [],
}: {
  id?: string;
  first?: AutomationInput;
  targets?: StudioChoice[];
}) {
  const { area, automations: t } = useMessages();
  const { data, close, say, refresh } = useArea();
  const [rule, setRule] = useState<Omit<AutomationInput, 'steps'>>(
    first ?? {
      name: t.names.member_started,
      trigger: 'member_started',
      tier_ids: [],
      item_ids: [],
      once: false,
      enabled: true,
    },
  );
  const next = useRef(first?.steps.length ?? 1);
  const [steps, setSteps] = useState<Step[]>(() =>
    (first?.steps ?? [{ type: 'message', delay_hours: 0, text: '' } as AutomationStep]).map((step, key) => ({
      ...step,
      key,
    })),
  );
  const [dirty, setDirty] = useState(false);
  const [wrong, setWrong] = useState<Wrong>(null);
  const { run, pending, error } = useAction();

  const change = (more: Partial<typeof rule>) => {
    setRule((now) => ({ ...now, ...more }));
    setDirty(true);
  };
  const changeSteps = (edit: (steps: Step[]) => Step[]) => {
    setSteps(edit);
    setWrong(null);
    setDirty(true);
  };
  const changeStep = (key: number, step: Partial<Step>) =>
    changeSteps((all) => all.map((one) => (one.key === key ? ({ ...one, ...step } as Step) : one)));
  const setTrigger = (trigger: Trigger) =>
    change({
      trigger,
      // Ein eigener Name bleibt, ein vorgeschlagener folgt dem Auslöser.
      ...(rule.name === t.names[rule.trigger] && { name: t.names[trigger] }),
      ...(!forTiers(trigger) && { tier_ids: [] }),
      ...(trigger !== 'purchased' && { item_ids: [] }),
      ...(trigger === 'followed' && { once: false }),
    });

  const tiers = useCatalog('/tiers', { items: data.tiers, next_cursor: data.tiersCursor });
  const [chosenTiers, setChosenTiers] = useState(() =>
    targets
      .filter((target) => target.kind === 'tier' && rule.tier_ids.includes(target.id))
      .map(({ id, title }) => ({ id, name: title })),
  );
  const visibleTiers = [
    ...chosenTiers.filter(
      (chosen) => rule.tier_ids.includes(chosen.id) && !tiers.items.some((tier) => tier.id === chosen.id),
    ),
    ...tiers.items,
  ];

  function submit() {
    const bad: Wrong = !rule.name.trim()
      ? 'name'
      : (steps.find((step) => !(step.type === 'message' ? step.text.trim() : step.resource_id))?.key ?? null);
    setWrong(bad);
    if (bad !== null) return document.getElementById(`automation-${bad}`)?.focus();
    void run('save', async () => {
      const body = { ...rule, name: rule.name.trim(), steps: steps.map(({ key: _, ...step }) => step) };
      try {
        await (id ? api('PUT', `/automations/${id}`, body) : api('POST', '/automations', body));
      } catch (err) {
        // Das Angebot wurde inzwischen archiviert oder gelöscht.
        const at =
          err instanceof ApiError && Object.keys(err.fields)[0]?.match(/^steps\.(\d+)\.resource_id$/)?.[1];
        if (!at) throw err;
        setWrong(steps[Number(at)]!.key);
        return document.getElementById(`automation-${steps[Number(at)]!.key}`)?.focus();
      }
      close();
      refresh();
      say(rule.enabled ? t.saved : t.savedOff);
    });
  }
  return (
    <Sheet
      title={id ? t.edit : t.add}
      dirty={dirty}
      onSubmit={submit}
      footer={
        <>
          <p className="err" role="alert">
            {error}
          </p>
          <button className="btn primary" aria-disabled={pending !== null}>
            {area.save}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="automation-name">{t.name}</label>
        <input
          id="automation-name"
          maxLength={AUTOMATION_NAME_MAX}
          autoComplete="off"
          value={rule.name}
          onChange={({ target }) => {
            setWrong(null);
            change({ name: target.value });
          }}
          aria-invalid={wrong === 'name'}
          aria-describedby="automation-name-hint"
        />
        <p className={wrong === 'name' ? 'err' : 'sub'} id="automation-name-hint">
          {wrong === 'name' ? t.nameMissing : t.nameHint}
        </p>
      </div>
      <section className="stack" aria-labelledby="automation-if">
        <h3 id="automation-if">{t.ifTitle}</h3>
        <div className="field">
          <label htmlFor="automation-trigger">{t.trigger}</label>
          <select
            id="automation-trigger"
            value={rule.trigger}
            onChange={({ target }) => setTrigger(target.value as Trigger)}
            aria-describedby="automation-trigger-hint"
          >
            {TRIGGERS.map((trigger) => (
              <option key={trigger} value={trigger}>
                {t.triggers[trigger]}
              </option>
            ))}
          </select>
          <p className="sub" id="automation-trigger-hint">
            {t.hints[rule.trigger]}
          </p>
        </div>
        {forTiers(rule.trigger) && data.tiers.length > 1 && (
          <fieldset>
            <legend>{t.tiers}</legend>
            <CatalogSearch list={tiers} label={t.tiers} />
            {visibleTiers.map((tier) => (
              <label className="check" key={tier.id}>
                <input
                  type="checkbox"
                  checked={rule.tier_ids.includes(tier.id)}
                  onChange={({ target }) => {
                    setChosenTiers((chosen) =>
                      target.checked
                        ? [...chosen.filter((x) => x.id !== tier.id), tier]
                        : chosen.filter((x) => x.id !== tier.id),
                    );
                    change({
                      tier_ids: target.checked
                        ? [...rule.tier_ids, tier.id]
                        : rule.tier_ids.filter((x) => x !== tier.id),
                    });
                  }}
                />
                <span>{tier.name}</span>
              </label>
            ))}
            <CatalogMore list={tiers} />
            <p className="sub">{t.tiersHint}</p>
          </fieldset>
        )}
        {rule.trigger === 'purchased' && (
          <div className="field">
            <TargetSelect
              scope="purchase"
              id="automation-item"
              label={t.item}
              value={rule.item_ids[0] ?? ''}
              selected={targets.find((target) => target.id === rule.item_ids[0])}
              onChange={(value) => change({ item_ids: value ? [value] : [] })}
            />
          </div>
        )}
        {rule.trigger !== 'followed' && (
          <Toggle
            title={t.once}
            text={t.onceText}
            checked={rule.once}
            onChange={(once) => change({ once })}
          />
        )}
      </section>
      <section className="stack" aria-labelledby="automation-then">
        <h3 id="automation-then">{t.thenTitle}</h3>
        <ol className="welcome-steps">
          {steps.map((step, i) => {
            const field = `automation-${step.key}`;
            const bad = wrong === step.key;
            return (
              <li key={step.key} className="stack">
                <div className="between">
                  <div className="field">
                    <label htmlFor={`${field}-type`}>{t.step(i + 1)}</label>
                    <select
                      id={`${field}-type`}
                      value={step.type}
                      onChange={({ target }) =>
                        changeSteps((all) =>
                          all.map(({ key, delay_hours, ...one }) => {
                            if (key !== step.key) return { key, delay_hours, ...one } as Step;
                            // Die Angaben der anderen Art fallen weg.
                            return target.value === 'message'
                              ? { key, delay_hours, type: 'message', text: '' }
                              : {
                                  key,
                                  delay_hours,
                                  type: 'access',
                                  resource_type: 'post',
                                  resource_id: '',
                                  days: null,
                                };
                          }),
                        )
                      }
                    >
                      <option value="message">{t.types.message}</option>
                      <option value="access">{t.types.access}</option>
                    </select>
                  </div>
                  {steps.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t.removeStep(i + 1)}
                      onClick={() => {
                        changeSteps((all) => all.filter(({ key }) => key !== step.key));
                        document.getElementById('automation-trigger')?.focus();
                      }}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  )}
                </div>
                <div className="field">
                  <label htmlFor={`${field}-delay`}>{t.delayOf(i + 1)}</label>
                  <select
                    id={`${field}-delay`}
                    value={step.delay_hours}
                    onChange={({ target }) => changeStep(step.key, { delay_hours: Number(target.value) })}
                  >
                    {withOwn(DELAYS, step.delay_hours).map((hours) => (
                      <option key={hours} value={hours}>
                        {t.delay(hours)}
                      </option>
                    ))}
                  </select>
                </div>
                {step.type === 'message' ? (
                  <div className="field">
                    <label htmlFor={field}>{t.text(i + 1)}</label>
                    <textarea
                      id={field}
                      rows={4}
                      maxLength={MESSAGE_MAX}
                      value={step.text}
                      onChange={({ target }) => changeStep(step.key, { text: target.value })}
                      aria-invalid={bad}
                      aria-describedby={`${field}-hint`}
                    />
                    <p className={bad ? 'err' : 'sub'} id={`${field}-hint`}>
                      {bad ? t.textMissing : t.textHint}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="field">
                      <TargetSelect
                        scope="access"
                        id={field}
                        label={t.accessTo(i + 1)}
                        value={step.resource_id}
                        selected={targets.find((target) => target.id === step.resource_id)}
                        onChange={(resource_id, item) =>
                          changeStep(step.key, {
                            resource_type: item && item.kind !== 'course' ? item.kind : 'post',
                            resource_id,
                          })
                        }
                        invalid={bad}
                        hint={`${field}-hint`}
                      />
                      <p className={bad ? 'err' : 'sub'} id={`${field}-hint`}>
                        {bad ? t.accessMissing : t.accessHint}
                      </p>
                    </div>
                    <div className="field">
                      <label htmlFor={`${field}-days`}>{t.daysOf(i + 1)}</label>
                      <select
                        id={`${field}-days`}
                        value={step.days ?? ''}
                        onChange={({ target }) =>
                          changeStep(step.key, { days: target.value ? Number(target.value) : null })
                        }
                      >
                        <option value="">{t.forever}</option>
                        {withOwn(DAYS, step.days ?? DAYS[0]!).map((days) => (
                          <option key={days} value={days}>
                            {t.days(days)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        {steps.length < AUTOMATION_STEPS_MAX && (
          <div>
            <button
              type="button"
              className="btn small"
              onClick={() =>
                changeSteps((all) => [
                  ...all,
                  {
                    key: next.current++,
                    type: 'message',
                    delay_hours: DELAYS.find((h) => h >= 24 && h > all.at(-1)!.delay_hours) ?? DELAYS.at(-1)!,
                    text: '',
                  },
                ])
              }
            >
              <Icon name="plus" size={18} />
              {t.addStep}
            </button>
          </div>
        )}
      </section>
      <Toggle
        title={t.on}
        text={t.onText}
        checked={rule.enabled}
        onChange={(enabled) => change({ enabled })}
      />
    </Sheet>
  );
}
