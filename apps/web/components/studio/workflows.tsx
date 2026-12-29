'use client';
import { fillName, TRIGGERS } from '@aera/core/automations';
import Link from 'next/link';
import { useState } from 'react';
import type { Automation } from '@/lib/types';
import { workflowTemplates } from '@/lib/assistant';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import styles from './assistant.module.css';

export function Workflows({
  items,
  limit,
  initial,
}: {
  items: Automation[];
  limit: number;
  initial?: string;
}) {
  const messages = useMessages();
  const { automations: t, assistant: g } = messages;
  const { open, data } = useArea();
  const [filter, setFilter] = useState(TRIGGERS.find((k) => k === initial) ?? '');
  const rules = workflowTemplates(messages).filter((rule) => !filter || rule.trigger === filter);
  return (
    <section className="panel" id="vorlagen" aria-labelledby="workflow-title">
      <header className="stack">
        <h2 id="workflow-title">{g.workflows}</h2>
        <p className="sub">{g.workflowHint}</p>
        <div className={styles.row}>
          <select aria-label={t.trigger} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{g.all}</option>
            {TRIGGERS.map((k) => (
              <option key={k} value={k}>
                {t.triggers[k]}
              </option>
            ))}
          </select>
          <Link href="/studio/assistent?format=message#entwurf" className="btn small">
            {g.draft}
          </Link>
        </div>
      </header>
      <ul className={styles.library}>
        {rules.map((rule) => {
          const overlap = items.some((item) => item.enabled && item.trigger === rule.trigger);
          return (
            <li key={rule.name}>
              <div>
                <strong>{rule.name}</strong>
                <details>
                  <summary>
                    {t.triggers[rule.trigger]} ·{' '}
                    {rule.steps.map((step) => t.delay(step.delay_hours)).join(' → ')}
                  </summary>
                  <ol>
                    {rule.steps.map((step, i) => (
                      <li key={i}>
                        <b>{t.delay(step.delay_hours)}</b>
                        <p>
                          {step.type === 'message' && fillName(step.text, data.user.display_name || 'Alex')}
                        </p>
                      </li>
                    ))}
                  </ol>
                </details>
                {overlap && <small className="sub">{g.similar}</small>}
              </div>
              <button
                type="button"
                disabled={items.length >= limit}
                className="btn small"
                aria-label={t.useIdea(rule.name)}
                onClick={() =>
                  open({ kind: 'automation', first: { ...rule, enabled: rule.enabled && !overlap } })
                }
              >
                {t.use}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
