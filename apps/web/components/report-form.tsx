'use client';
import { REPORT_CATEGORIES, REPORT_TEXT_MAX, type ReportCategory } from '@aera/core/moderation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Reported } from '@/lib/report';
import { useMessages } from './i18n';
import { useAction } from './use-action';

export function ReportForm({ reported, signedIn }: { reported: Reported; signedIn: boolean }) {
  const { report: t, inbox } = useMessages();
  const { run, pending, error } = useAction();
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [sent, setSent] = useState(false);
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);
  // Wer den Grund schon vor dem Laden der Skripte wählt, soll ihn nicht verlieren.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const chosen = form.current && new FormData(form.current).get('category');
    if (chosen) setCategory(chosen as ReportCategory);
  }, []);
  const copyright = category === 'copyright';

  if (sent) {
    return (
      <section className="panel">
        <div className="inner">
          <h1 ref={done} tabIndex={-1}>
            {t.doneTitle}
          </h1>
          <p>{t.doneText}</p>
          <div className="actions start">
            <a className="btn" href={reported.url}>
              {reported.type === 'message' ? inbox.aboutClose : t.back}
            </a>
          </div>
        </div>
      </section>
    );
  }
  const field = (name: string, label: string, hint?: string, input: React.ComponentProps<'input'> = {}) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} maxLength={200} aria-describedby={hint && `${name}-hinweis`} {...input} />
      {hint && (
        <p className="sub" id={`${name}-hinweis`}>
          {hint}
        </p>
      )}
    </div>
  );
  const long = (name: string, label: string, hint: string, required = false) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <textarea
        id={name}
        name={name}
        rows={4}
        maxLength={REPORT_TEXT_MAX}
        required={required}
        aria-describedby={`${name}-hinweis`}
      />
      <p className="sub" id={`${name}-hinweis`}>
        {hint}
      </p>
    </div>
  );
  return (
    <section className="panel">
      <form
        ref={form}
        className="inner"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const text = (name: string) => String(data.get(name) ?? '').trim() || undefined;
          void run('send', async () => {
            await api('POST', '/reports', {
              target_type: reported.type,
              target_id: reported.id,
              category,
              description: text('description'),
              email: text('email'),
              ...(copyright && {
                copyright_claim: {
                  rights_holder: text('rights_holder'),
                  work_description: text('work_description'),
                  original_url: text('original_url'),
                  good_faith_statement: true,
                  signature: text('signature'),
                },
              }),
            });
            setSent(true);
          });
        }}
      >
        <div>
          <h1>{t.title}</h1>
          <p className="sub">
            {t.lead} {reported.type === 'message' && t.messageNote}
          </p>
        </div>
        <p className="note">
          <strong>{t.target[reported.type](reported.title)}</strong>
        </p>
        <fieldset>
          <legend>{t.category}</legend>
          <div className="radios">
            {REPORT_CATEGORIES.map((key) => (
              <label key={key}>
                <input
                  type="radio"
                  name="category"
                  value={key}
                  required
                  checked={category === key}
                  onChange={() => setCategory(key)}
                />
                {t.categories[key]}
              </label>
            ))}
          </div>
        </fieldset>
        {copyright ? (
          <>
            {field('rights_holder', t.holder, undefined, { required: true })}
            {long('work_description', t.work, t.workHint, true)}
            {field('original_url', t.original, t.originalHint, { type: 'url', maxLength: 2000 })}
            <label className="check boxed">
              <input type="checkbox" required />
              <span>{t.faith}</span>
            </label>
            {field('signature', t.signature, undefined, { required: true, autoComplete: 'name' })}
          </>
        ) : (
          long('description', t.description, t.descriptionHint)
        )}
        {!signedIn &&
          field('email', t.email, t.emailHint, {
            type: 'email',
            required: true,
            maxLength: 254,
            autoComplete: 'email',
          })}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions start">
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.send}
          </button>
        </div>
      </form>
    </section>
  );
}
