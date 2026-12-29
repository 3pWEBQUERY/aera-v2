'use client';
import {
  CHAT_DEFAULTS,
  FLAIR_MAX,
  FLAIRS_MAX,
  FORUM_ACTIONS,
  FORUM_DEFAULTS,
  FORUM_DESCRIPTION_MAX,
  FORUM_NAME_MAX,
  FORUM_RULES_MAX,
  LINK_RULES,
  type ForumAction,
  type ForumKind,
} from '@aera/core/forum';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { ForumFlair, ForumRule, ForumSettings } from '@/lib/community';
import type { ApiImage } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm, Sheet } from '../area/sheet';
import { groupIcon, RoomIcon } from '../chat/room-icon';
import { ForumSymbol, forumSymbols } from '../forum/symbol';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { PicturePicker } from './picture-picker';
import { Shell } from './shell';
import { Toggle } from './toggle';

/** Texte im Studio. Kanäle weichen nur dort ab, wo etwas anders heisst. */
export function useForumTexts(kind: ForumKind) {
  const { forumStudio, chatStudio } = useMessages();
  return kind === 'chat' ? { ...forumStudio, ...chatStudio } : forumStudio;
}

type FlairDraft = Omit<ForumFlair, 'id'> & { id?: string };
type ForumDraft = Omit<ForumSettings, 'id' | 'slug' | 'flairs'> & { flairs: FlairDraft[] };
const fresh = (kind: ForumKind, defaults = kind === 'chat' ? CHAT_DEFAULTS : FORUM_DEFAULTS): ForumDraft => ({
  kind,
  name: '',
  description: null,
  icon: null,
  cover: null,
  rules: null,
  titles_public: true,
  show_ranking: false,
  access: defaults.access.map((rule) => ({ ...rule })),
  auto: { ...defaults.auto },
  flairs: [],
});
const NUMBERS = {
  approve_first: 20,
  min_account_days: 365,
  min_reputation: 10_000,
  seconds_between: 86_400,
} as const;
const COLORS = ['#3057ee', '#0a7a52', '#b8253b', '#a2430f', '#7a3fd1', '#0f7c8f'];

function SymbolPicker({
  chat,
  original,
  value,
  onChange,
}: {
  chat: boolean;
  original?: string | null;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { forumStudio, chatStudio } = useMessages();
  const { fields, symbols } = forumStudio;
  const choices = forumSymbols.map(({ name, value }) =>
    chat && name === 'chat'
      ? { label: chatStudio.communitySymbol, value: groupIcon }
      : { label: symbols[name], value },
  );
  if (original && !choices.some((item) => item.value === original)) {
    choices.push({ label: original, value: original });
  }
  return (
    <div className="field forum-symbol-field">
      <span className="forum-symbol-label">
        <span id="forum-symbol-label">{fields.icon}</span>
        <small>{choices.find((item) => item.value === value)?.label}</small>
      </span>
      <div className="forum-symbols" role="radiogroup" aria-labelledby="forum-symbol-label">
        {choices.map((item) => (
          <label key={item.value ?? ''} title={item.label}>
            <input
              type="radio"
              name="forum-symbol"
              aria-label={item.label}
              checked={item.value === value}
              onChange={() => onChange(item.value)}
            />
            <span aria-hidden="true">
              {chat ? <RoomIcon icon={item.value} size={22} /> : <ForumSymbol value={item.value} />}
              {item.value === value && (
                <i>
                  <Icon name="ok" size={12} />
                </i>
              )}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** Einstellungen eines Forums (FO-1, FO-2, FO-7, FO-10, FO-14) oder eines Kanals (C-1, C-3). Gesichert wird mit der Schaltfläche. */
export function ForumForm({
  forum,
  kind = 'forum',
  onClose,
}: {
  forum?: ForumSettings;
  kind?: ForumKind;
  onClose?: () => void;
}) {
  const t = useMessages();
  const f = useForumTexts(kind);
  const chat = kind === 'chat';
  const area = `/studio/${kind}`;
  const router = useRouter();
  const { data, say } = useArea();
  // Erst die Zielansicht meldet die erfolgreiche Erstellung. Beim Neuladen erscheint sie nicht erneut.
  useEffect(() => {
    if (!forum || location.hash !== '#erstellt') return;
    history.replaceState(history.state, '', location.pathname + location.search);
    say(f.created);
  }, [forum, f.created, say]);
  const [draft, setDraft] = useState<ForumDraft>(() => forum ?? fresh(kind));
  const [dirty, setDirty] = useState(false);
  const [missing, setMissing] = useState(false);
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const change = (next: Partial<typeof draft>) => {
    setDraft((old) => ({ ...old, ...next }));
    setDirty(true);
  };
  useEffect(() => {
    if (!dirty || !forum) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty, forum]);

  function save() {
    setMissing(!draft.name.trim());
    if (!draft.name.trim()) return document.getElementById('forum-name')?.focus();
    void run('save', async () => {
      const { name, description, icon, cover, rules, titles_public, show_ranking, access, auto } = draft;
      const flairs = draft.flairs.filter(({ label }) => label.trim());
      const body = {
        name,
        description,
        icon,
        cover_media_id: cover?.media_id ?? null,
        rules,
        titles_public,
        show_ranking,
        // Im Kanal gibt es keine Themen, dort gilt überall dasselbe Recht zum Schreiben.
        access: chat
          ? access.flatMap((rule) =>
              rule.action === 'thread'
                ? []
                : rule.action === 'comment'
                  ? [rule, { ...rule, action: 'thread' as const }]
                  : [rule],
            )
          : access,
        auto,
        flairs,
        ...(!forum && { kind }),
      };
      const saved = await api<ForumSettings>(
        forum ? 'PATCH' : 'POST',
        forum ? `/forums/${forum.id}` : '/forums',
        body,
      );
      setDraft(saved);
      setDirty(false);
      if (forum) {
        say(t.area.saved);
        router.refresh();
      } else {
        const target = `${area}/${saved.id}#erstellt`;
        if (onClose) router.push(target);
        else router.replace(target);
      }
    });
  }
  const text = (key: 'name' | 'description', max: number) => (
    <div className="field">
      <label htmlFor={`forum-${key}`}>{f.fields[key]}</label>
      <input
        id={`forum-${key}`}
        maxLength={max}
        value={draft[key] ?? ''}
        aria-invalid={key === 'name' && missing}
        aria-describedby={`forum-${key}-hint`}
        onChange={({ target }) => change({ [key]: target.value || (key === 'name' ? '' : null) })}
      />
      <small id={`forum-${key}-hint`} className={key === 'name' && missing ? 'err' : undefined}>
        {key === 'name' && missing ? f.nameMissing : f.hints[key]}
      </small>
    </div>
  );
  const numbers = (Object.keys(NUMBERS) as (keyof typeof NUMBERS)[]).filter(
    // Eigene Themen gibt es im Kanal nicht.
    (key) => !chat || key !== 'min_reputation',
  );
  const readable = draft.access.some((r) => r.action === 'read' && r.kind === 'public');
  const fields = (
    <div className="stack wide forum-form">
      <section className="panel inner stack wide" aria-labelledby="forum-basics">
        <h2 id="forum-basics">{f.basics}</h2>
        {text('name', FORUM_NAME_MAX)}
        {text('description', FORUM_DESCRIPTION_MAX)}
        <SymbolPicker
          chat={chat}
          original={forum?.icon}
          value={draft.icon}
          onChange={(icon) => change({ icon })}
        />
        {!chat && (
          <div className="field">
            <span>{f.cover}</span>
            <PicturePicker
              image={draft.cover}
              className="forum-cover-small"
              texts={f.coverTexts}
              testId="forum-cover"
              onChange={async (id) =>
                change({ cover: id ? ({ media_id: id, url: coverUrl(id), alt: null } as ApiImage) : null })
              }
            />
          </div>
        )}
        <div className="field">
          <label htmlFor="forum-rules">{chat ? t.chat.rules : t.forum.rules}</label>
          <textarea
            id="forum-rules"
            rows={5}
            maxLength={FORUM_RULES_MAX}
            value={draft.rules ?? ''}
            aria-describedby="forum-rules-hint"
            onChange={({ target }) => change({ rules: target.value || null })}
          />
          <small id="forum-rules-hint">{f.rulesHint}</small>
        </div>
      </section>
      <section className="panel inner stack wide" aria-labelledby="forum-access">
        <h2 id="forum-access">{f.access}</h2>
        {FORUM_ACTIONS.filter((action) => !chat || action !== 'thread').map((action) => (
          <Access
            key={action}
            action={action}
            label={f.actions[action]}
            rules={draft.access.filter((rule) => rule.action === action)}
            onChange={(rules) =>
              change({ access: [...draft.access.filter((rule) => rule.action !== action), ...rules] })
            }
          />
        ))}
        {!chat && !readable && (
          <Toggle
            title={f.titles}
            text={f.titlesHint}
            checked={draft.titles_public}
            onChange={(titles_public) => change({ titles_public })}
          />
        )}
      </section>
      <section className="panel inner stack wide" aria-labelledby="forum-auto">
        <h2 id="forum-auto">{f.auto}</h2>
        <p className="sub">{f.autoHint}</p>
        {numbers.map((key) => (
          <div className="field" key={key}>
            <label htmlFor={`forum-${key}`}>{f.rule[key][0]}</label>
            <input
              id={`forum-${key}`}
              className="number"
              type="number"
              min={0}
              max={NUMBERS[key]}
              value={draft.auto[key]}
              aria-describedby={`forum-${key}-hint`}
              onChange={({ target }) =>
                change({
                  auto: {
                    ...draft.auto,
                    [key]: Math.min(NUMBERS[key], Math.max(0, Math.round(Number(target.value) || 0))),
                  },
                })
              }
            />
            <small id={`forum-${key}-hint`}>{f.rule[key][1]}</small>
          </div>
        ))}
        <fieldset>
          <legend>{f.links}</legend>
          <div className="radios">
            {LINK_RULES.map((key) => (
              <label key={key}>
                <input
                  type="radio"
                  name="links"
                  checked={draft.auto.links === key}
                  onChange={() => change({ auto: { ...draft.auto, links: key } })}
                />
                {f.linkRules[key]}
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <section className="panel inner stack wide" aria-labelledby="forum-flairs">
        <h2 id="forum-flairs">{f.flairs}</h2>
        {(['thread', 'member'] as const)
          .filter((kind) => !chat || kind === 'member')
          .map((kind) => (
            <Flairs
              key={kind}
              kind={kind}
              flairs={draft.flairs}
              onChange={(flairs) => change({ flairs } as object)}
            />
          ))}
        {!chat && (
          <Toggle
            title={f.ranking}
            text={f.rankingHint}
            checked={draft.show_ranking}
            onChange={(show_ranking) => change({ show_ranking })}
          />
        )}
      </section>
    </div>
  );
  if (!forum)
    return (
      <Sheet
        title={f.add}
        dirty={dirty}
        cancel
        onSubmit={save}
        onClose={onClose ?? (() => router.replace(area))}
        footer={
          <>
            <p className="err" role="alert">
              {error}
            </p>
            <button className="btn primary" disabled={!!pending}>
              {f.create}
            </button>
          </>
        }
      >
        {fields}
      </Sheet>
    );
  return (
    <Shell
      view={kind}
      title={forum.name}
      back={{ href: area, label: t.studio[kind] }}
      actions={
        data.creator.status === 'published' && (
          <a className="btn" href={`${data.creator.url}/${kind}/${forum.slug}`}>
            <Icon name="external" size={18} />
            {f.open}
          </a>
        )
      }
    >
      <form
        className="stack wide"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {fields}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          {forum && (
            <button type="button" className="btn danger quiet" onClick={() => setAsking(true)}>
              {f.remove}
            </button>
          )}
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.area.save}
          </button>
        </div>
      </form>
      {asking && (
        <Confirm
          title={f.removeTitle(forum.name)}
          text={f.removeText}
          action={f.remove}
          pending={pending !== null}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', `/forums/${forum.id}`);
              setDirty(false);
              router.replace(area);
              router.refresh();
            })
          }
          onClose={() => setAsking(false)}
        />
      )}
    </Shell>
  );
}
const coverUrl = (id: string) => new URL(`/v1/images/${id}/display`, location.origin).href;

/** Wer etwas darf: alle, wer folgt, oder ausgewählte Stufen. */
function Access({
  action,
  label,
  rules,
  onChange,
}: {
  action: ForumAction;
  label: string;
  rules: ForumRule[];
  onChange: (rules: ForumRule[]) => void;
}) {
  const f = useMessages().forumStudio;
  const { tiers } = useArea().data;
  const kind = rules[0]!.kind;
  const open = tiers.filter((tier) => tier.status !== 'archived' || rules.some((r) => r.tier_id === tier.id));
  const chosen = rules.flatMap((rule) => (rule.tier_id ? [rule.tier_id] : []));
  const pick = (next: ForumRule['kind']) =>
    onChange(
      next === 'tier'
        ? open.map((tier) => ({ action, kind: 'tier', tier_id: tier.id }))
        : [{ action, kind: next, tier_id: null }],
    );
  return (
    <fieldset className="stack">
      <legend>{label}</legend>
      <div className="radios">
        {(['public', 'follower', ...(open.length ? (['tier'] as const) : [])] as const).map((key) => (
          <label key={key}>
            <input type="radio" name={`access-${action}`} checked={kind === key} onChange={() => pick(key)} />
            {key === 'public' && action !== 'read' ? f.who.account : f.who[key]}
          </label>
        ))}
      </div>
      {kind === 'tier' && open.length > 1 && (
        <div className="stack tier-checks" role="group" aria-label={f.tiers}>
          {open.map((tier) => {
            const on = chosen.includes(tier.id);
            return (
              <label className="check" key={tier.id}>
                <input
                  type="checkbox"
                  checked={on}
                  // Mindestens eine Stufe bleibt gewählt.
                  aria-disabled={on && chosen.length === 1}
                  onChange={() => {
                    const next = on ? chosen.filter((id) => id !== tier.id) : [...chosen, tier.id];
                    if (next.length) onChange(next.map((tier_id) => ({ action, kind: 'tier', tier_id })));
                  }}
                />
                <span>{tier.name}</span>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

/** Kennzeichen für Themen oder Mitglieder. */
function Flairs({
  kind,
  flairs,
  onChange,
}: {
  kind: ForumFlair['kind'];
  flairs: FlairDraft[];
  onChange: (flairs: FlairDraft[]) => void;
}) {
  const f = useMessages().forumStudio;
  const own = flairs.filter((flair) => flair.kind === kind);
  const set = (flair: FlairDraft, next: Partial<FlairDraft>) =>
    onChange(flairs.map((other) => (other === flair ? { ...flair, ...next } : other)));
  return (
    <fieldset className="stack">
      <legend>{f.flairKinds[kind]}</legend>
      <p className="sub">{f.flairHints[kind]}</p>
      {own.map((flair, i) => (
        <div className="flair-edit" key={flair.id ?? i}>
          <input
            type="color"
            value={flair.color}
            aria-label={f.flairColor(i + 1)}
            onChange={({ target }) => set(flair, { color: target.value })}
          />
          <input
            value={flair.label}
            maxLength={FLAIR_MAX}
            aria-label={f.flairLabel(i + 1)}
            placeholder={f.flairLabel(i + 1)}
            onChange={({ target }) => set(flair, { label: target.value })}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={f.flairRemove(flair.label || String(i + 1))}
            onClick={() => onChange(flairs.filter((other) => other !== flair))}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
      {own.length < FLAIRS_MAX && (
        <button
          type="button"
          className="btn small self-start"
          onClick={() =>
            onChange([...flairs, { kind, label: '', color: COLORS[own.length % COLORS.length]! }])
          }
        >
          <Icon name="plus" size={16} />
          {f.flairAdd}
        </button>
      )}
    </fieldset>
  );
}
