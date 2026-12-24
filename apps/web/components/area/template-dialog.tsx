'use client';
import { TEMPLATE_NAME_MAX } from '@aera/core/page';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { SalesSettings } from '@/lib/types';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { useArea } from './area';

/** Hält Zugang und Preis des offenen Beitrags als Vorlage fest (V-6). */
export function TemplateDialog({ sales, onClose }: { sales: SalesSettings; onClose: () => void }) {
  const { area } = useMessages();
  const t = area.template;
  const { data, say, refresh } = useArea();
  const [name, setName] = useState('');
  const [start, setStart] = useState(false);
  const { run, pending, error, setError } = useAction();
  const save = () => {
    if (!name.trim()) {
      setError(t.nameMissing);
      document.getElementById('template-name')?.focus();
      return;
    }
    void run('save', async () => {
      await api('POST', '/pricing-templates', { name: name.trim(), ...sales });
      if (start) await api('PATCH', '/creators/me', { post_defaults: sales });
      onClose();
      refresh();
      say(t.saved);
    });
  };
  return (
    <Dialog title={t.save} onClose={onClose}>
      <p>{t.text}</p>
      <div className="field">
        <label htmlFor="template-name">{t.name}</label>
        <input
          id="template-name"
          maxLength={TEMPLATE_NAME_MAX}
          autoComplete="off"
          placeholder={t.nameHint}
          value={name}
          onChange={({ target }) => {
            setName(target.value);
            setError('');
          }}
          // Der Dialog liegt im Formular des Editors; die Eingabetaste schickte sonst den Beitrag ab.
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            save();
          }}
          aria-invalid={Boolean(error)}
          aria-describedby="template-error"
        />
        <p className="err" id="template-error" role="alert">
          {error}
        </p>
      </div>
      {/* Womit neue Beiträge beginnen, legt der Inhaber fest. */}
      {!data.user.team && (
        <label className="check">
          <input type="checkbox" checked={start} onChange={({ target }) => setStart(target.checked)} />
          <span>{t.start}</span>
        </label>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {area.cancel}
        </button>
        <button type="button" className="btn primary" aria-disabled={pending !== null} onClick={save}>
          {area.save}
        </button>
      </div>
    </Dialog>
  );
}
