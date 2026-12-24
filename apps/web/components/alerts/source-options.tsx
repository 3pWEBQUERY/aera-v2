'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';

/** Neuer Link und Löschen, gleich für Alerts und Overlays. */
export function SourceOptions({
  name,
  path,
  removeText,
  onLink,
}: {
  name: string;
  path: string;
  removeText: string;
  onLink: (url: string) => void;
}) {
  const t = useMessages().alerts;
  const { say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState<'renew' | 'remove' | null>(null);
  return (
    <>
      <Menu className="icon-btn" label={t.options(name)} button={<Icon name="dots" />}>
        <button type="button" onClick={() => setAsking('renew')}>
          <Icon name="link" />
          {t.renew}
        </button>
        <button type="button" onClick={() => setAsking('remove')}>
          <Icon name="trash" />
          {t.remove}
        </button>
      </Menu>
      {asking === 'renew' && (
        <Confirm
          title={t.renewTitle}
          text={error || t.renewText}
          action={t.renew}
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            run('renew', async () => {
              const { source_url } = await api<{ source_url: string }>('POST', `${path}/rotate-token`);
              setAsking(null);
              onLink(source_url);
              refresh();
            })
          }
        />
      )}
      {asking === 'remove' && (
        <Confirm
          title={t.removeTitle(name)}
          text={error || removeText}
          action={t.remove}
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            run('remove', async () => {
              await api('DELETE', path);
              setAsking(null);
              refresh();
              say(t.removed);
            })
          }
        />
      )}
    </>
  );
}
