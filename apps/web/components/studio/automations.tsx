'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Automation, AutomationInput, PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

/** Was die API zum Ändern erwartet. */
const inputOf = ({ id: _, runs: _runs, created_at: _at, ...input }: Automation): AutomationInput => input;

/** Schaltet sofort um und springt zurück, wenn es nicht geklappt hat. */
function Switch({ item }: { item: Automation }) {
  const t = useMessages().automations;
  const { act } = useArea();
  const [on, setOn] = useState(item.enabled);
  const change = (enabled: boolean) => {
    setOn(enabled);
    void act(
      async () => {
        try {
          await api('PUT', `/automations/${item.id}`, { ...inputOf(item), enabled });
        } catch (err) {
          setOn(!enabled);
          throw err;
        }
      },
      enabled ? t.turnedOn : t.turnedOff,
    );
  };
  return (
    <input
      type="checkbox"
      role="switch"
      className="switch"
      aria-label={t.toggle(item.name)}
      checked={on}
      onChange={({ target }) => change(target.checked)}
    />
  );
}

/** Eigene Automationen nach dem Muster Wenn–Dann (ST-8). */
export function Automations({
  items,
  limit,
  posts,
}: {
  items: Automation[];
  limit: number;
  posts: PostDraft[];
}) {
  const { automations: t, area } = useMessages();
  const { data, open, say, refresh } = useArea();
  const [removing, setRemoving] = useState<Automation | null>(null);
  const { run, pending, error } = useAction();
  const inbox = data.features.some((f) => f.key === 'inbox' && f.enabled);
  const writes = items.some((item) => item.enabled && item.steps.some((step) => step.type === 'message'));

  const names = new Map([
    ...data.tiers.map((tier) => [tier.id, tier.name] as const),
    ...data.products.map((product) => [product.id, product.name] as const),
    ...posts.map((post) => [post.id, post.title || area.untitled] as const),
  ]);
  const about = ({ trigger, tier_ids, item_ids, steps }: Automation) => {
    const only = [...tier_ids, ...item_ids].map((id) => names.get(id) ?? t.gone);
    const then = steps.map((step) =>
      t.then(
        step.delay_hours,
        step.type === 'message' ? t.messageStep : t.accessStep(names.get(step.resource_id) ?? t.gone),
      ),
    );
    return `${t.when(t.triggers[trigger], only)} → ${then.join(', ')}`;
  };
  const add = items.length < limit && (
    <button type="button" className="btn" onClick={() => open({ kind: 'automation', posts })}>
      <Icon name="plus" size={18} />
      {t.add}
    </button>
  );
  return (
    <Shell view="automations" actions={add}>
      <p className="sub">{t.lead}</p>
      {writes && !inbox && <p className="note">{t.inboxOff}</p>}
      {items.length ? (
        <section className="panel" aria-label={t.title}>
          <ul>
            {items.map((item) => (
              <li className="post-row short-link code-row" key={item.id}>
                <span className="post-info">
                  <strong>{item.name}</strong>
                  <small>{about(item)}</small>
                  <small>{t.runs(item.runs)}</small>
                </span>
                <span className="short-result">
                  <Switch key={String(item.enabled)} item={item} />
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.change(item.name)}
                  onClick={() => open({ kind: 'automation', id: item.id, first: inputOf(item), posts })}
                >
                  <Icon name="edit" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.remove(item.name)}
                  onClick={() => setRemoving(item)}
                >
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="panel" aria-labelledby="automation-ideas">
          <header>
            <h2 id="automation-ideas">{t.ideas}</h2>
            <p className="sub">{t.ideasText}</p>
          </header>
          <ul className="rows inner-rows">
            {t.templates.map(({ name, trigger, delay_hours, text }) => (
              <li className="between" key={trigger}>
                <span>
                  <strong>{name}</strong>
                  <br />
                  <small className="sub">
                    {t.when(t.triggers[trigger], [])} → {t.then(delay_hours, t.messageStep)}
                  </small>
                </span>
                <button
                  type="button"
                  className="btn small"
                  aria-label={t.useIdea(name)}
                  onClick={() =>
                    open({
                      kind: 'automation',
                      first: {
                        name,
                        trigger,
                        tier_ids: [],
                        item_ids: [],
                        once: true,
                        enabled: true,
                        steps: [{ type: 'message', delay_hours, text }],
                      },
                      posts,
                    })
                  }
                >
                  {t.use}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items.length >= limit && <p className="sub">{t.full(limit)}</p>}
      <p className="err" role="alert">
        {error}
      </p>
      {removing && (
        <Confirm
          title={t.removeTitle(removing.name)}
          text={t.removeText(removing.runs.waiting)}
          action={t.removeAction}
          pending={pending !== null}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void run('remove', async () => {
              try {
                await api('DELETE', `/automations/${removing.id}`);
                refresh();
                say(t.removed);
              } finally {
                setRemoving(null);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
