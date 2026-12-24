'use client';
import { ALERT_NAME_MAX } from '@aera/core/alerts';
import { OVERLAY_ITEMS_MAX, OVERLAY_PERIODS, type OverlayPeriod } from '@aera/core/stream';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { OverlayWidget } from '@/lib/types';
import { useArea } from '../area/area';
import { Sheet } from '../area/sheet';
import { ColorPicker } from '../color-picker';
import { useLocale, useMessages } from '../i18n';
import { Toggle } from '../studio/toggle';
import { useAction } from '../use-action';
import { OverlayCard } from './overlay-card';
import { Segments } from './segments';

const COLORS = { light: '#ffffff', dark: '#14161b' };
const BOX = '#14161b';
const NAMES = ['Noa', 'Lea', 'Elio', 'Mia', 'Luan', 'Nina', 'Jan', 'Sara', 'Tim', 'Lou'];

export function OverlayEditor({ overlay }: { overlay: OverlayWidget }) {
  const messages = useMessages();
  const { alerts, stream: t } = messages;
  const locale = useLocale();
  const { data, close, refresh, say } = useArea();
  const { run, pending, error } = useAction();
  const { id, created_at: _, ...initial } = overlay;
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [nameMissing, setNameMissing] = useState(false);
  const { kind, name, item_count, period, design } = draft;
  const edit = (change: Partial<typeof draft>) => {
    setDraft({ ...draft, ...change });
    setDirty(true);
    setNameMissing(false);
  };
  const look = (change: Partial<typeof design>) => edit({ design: { ...design, ...change } });

  function submit() {
    if (!name.trim()) {
      setNameMissing(true);
      return document.getElementById('overlay-name')?.focus();
    }
    void run('save', async () => {
      await api('PUT', `/overlay-widgets/${id}`, { ...draft, name: name.trim() });
      close();
      refresh();
      say(messages.area.saved);
    });
  }
  return (
    <Sheet
      title={t.editTitle}
      dirty={dirty}
      onSubmit={submit}
      side={
        <>
          <h3>{alerts.preview}</h3>
          <div className="alert-preview overlay-preview">
            <OverlayCard
              kind={kind}
              period={period}
              design={design}
              locale={locale}
              goal={{
                title: t.goalExample,
                percent: 65,
                supporters: 24,
                state: 'running',
                amounts: design.show_amount
                  ? { raised_minor: 65_000, target_minor: 100_000, currency: data.creator.default_currency }
                  : null,
              }}
              items={NAMES.slice(0, item_count).map((person, index) => ({
                name: person,
                amount: design.show_amount
                  ? { amount_minor: (12 - index) * 500, currency: data.creator.default_currency }
                  : null,
              }))}
            />
          </div>
        </>
      }
      footer={
        <>
          <p className="err" role="alert">
            {error}
          </p>
          <button className="btn primary" aria-disabled={pending !== null}>
            {messages.area.save}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="overlay-name">{alerts.name}</label>
        <input
          id="overlay-name"
          maxLength={ALERT_NAME_MAX}
          autoComplete="off"
          value={name}
          onChange={({ target }) => edit({ name: target.value })}
          aria-invalid={nameMissing}
          aria-describedby="overlay-name-error"
        />
        <p className="err" id="overlay-name-error">
          {nameMissing && alerts.nameMissing}
        </p>
      </div>
      {kind === 'goal' ? (
        <p className="sub">
          {t.goalNote} <Link href="/studio/ziel">{t.toGoal}</Link>
        </p>
      ) : (
        <div className="alert-pair">
          <div className="field">
            <label htmlFor="overlay-count">{t.count}</label>
            <select
              id="overlay-count"
              value={item_count}
              onChange={({ target }) => edit({ item_count: Number(target.value) })}
            >
              {Array.from({ length: OVERLAY_ITEMS_MAX }, (_, index) => (
                <option key={index}>{index + 1}</option>
              ))}
            </select>
          </div>
          {kind === 'top' && (
            <div className="field">
              <label htmlFor="overlay-period">{t.period}</label>
              <select
                id="overlay-period"
                value={period}
                onChange={({ target }) => edit({ period: target.value as OverlayPeriod })}
              >
                {OVERLAY_PERIODS.map((key) => (
                  <option key={key} value={key}>
                    {t.periods[key]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
      <Toggle
        title={t.showAmount}
        text={{ top: t.showAmountTop, recent: t.showAmountRecent, goal: t.showAmountGoal }[kind]}
        checked={design.show_amount}
        onChange={(show_amount) => look({ show_amount })}
      />
      <Segments
        label={alerts.text}
        options={[
          ['light', alerts.texts.light],
          ['dark', alerts.texts.dark],
        ]}
        value={design.color === COLORS.light ? 'light' : 'dark'}
        onChange={(key) => look({ color: COLORS[key] })}
      />
      <Toggle
        title={alerts.box}
        text={alerts.boxHint}
        checked={design.background !== null}
        onChange={(on) => look({ background: on ? BOX : null })}
      />
      {design.background !== null && (
        <div className="field" role="group" aria-label={alerts.boxColor}>
          <strong aria-hidden="true">{alerts.boxColor}</strong>
          <ColorPicker value={design.background} onChange={(background) => look({ background })} />
        </div>
      )}
    </Sheet>
  );
}
