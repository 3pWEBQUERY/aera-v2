'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { salesFields, type SalesForm } from '@/lib/sales';
import type { PostDraft } from '@/lib/types';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { useArea } from './area';
import {
  focusField,
  SALES_FIELDS,
  SalesFields,
  useSales,
  VisibilityField,
  type SalesErrors,
} from './sales-fields';
import { Sheet } from './sheet';

/** Zugang und Preis mehrerer Beiträge zugleich (V-6). Beginnt mit den Werten des ersten. */
export function BulkEditor({ posts: chosen, onDone }: { posts: PostDraft[]; onDone: () => void }) {
  const { area } = useMessages();
  const t = area.bulk;
  const { data, close, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  /** Schlägt ein Teil fehl, bleibt nur dieser für den nächsten Versuch. */
  const [posts, setPosts] = useState(chosen);
  const [changed, setChanged] = useState(0);
  const [form, setForm] = useState<SalesForm>(() =>
    salesFields(
      chosen[0]!,
      data.tiers.map((tier) => tier.id),
      data.creator.default_currency,
      data.user.time_zone,
    ),
  );
  const [others, setOthers] = useState(false);
  const [errors, setErrors] = useState<SalesErrors>({});
  const [dirty, setDirty] = useState(false);
  const { access, price, closed, sold, rules, errors: check } = useSales(form);
  const change = (value: SalesForm) => {
    setForm(value);
    setErrors({});
    setDirty(true);
  };

  function submit() {
    const wrong = check(true);
    setErrors(wrong);
    const first = SALES_FIELDS.find(([key]) => wrong[key]);
    if (first) {
      focusField(first[1]);
      return;
    }
    void run('save', async () => {
      const { updated, failed } = await api<{ updated: number; failed: { id: string }[] }>(
        'PATCH',
        '/posts',
        {
          post_ids: posts.map((post) => post.id),
          access,
          sales_rules: rules,
          ...(sold && { prices: price }),
          ...(closed && others && { locked_visibility: form.visibility }),
        },
      );
      refresh();
      if (failed.length) {
        setPosts(posts.filter((post) => failed.some(({ id }) => id === post.id)));
        setChanged(changed + updated);
        return;
      }
      close();
      onDone();
      say(t.done(changed + updated));
    });
  }

  const failed = posts.length < chosen.length || changed > 0;
  return (
    <Sheet
      title={t.title(posts.length)}
      dirty={dirty}
      onSubmit={submit}
      footer={
        <>
          <p className="err" role="alert">
            {error || (failed && t.partly(changed, posts.length))}
          </p>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.save(posts.length)}
          </button>
        </>
      }
    >
      <div>
        <p className="sub">{t.text}</p>
        <ul className="plain-list">
          {posts.map((post) => (
            <li key={post.id}>{post.title || area.untitled}</li>
          ))}
        </ul>
      </div>
      <SalesFields
        value={form}
        onChange={change}
        errors={errors}
        live={posts.some((post) => post.published_at)}
        onTemplate={(value, setsVisibility) => {
          change(value);
          if (setsVisibility) setOthers(true);
        }}
      />
      {closed && (
        <fieldset>
          <legend>{area.editor.others}</legend>
          <label className="check">
            <input
              type="checkbox"
              checked={others}
              onChange={({ target }) => {
                setOthers(target.checked);
                setDirty(true);
              }}
            />
            <span>{t.others}</span>
          </label>
          {others && <VisibilityField value={form} onChange={change} />}
        </fieldset>
      )}
    </Sheet>
  );
}
