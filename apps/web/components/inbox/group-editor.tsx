'use client';
import { GROUP_DESCRIPTION_MAX, GROUP_ICONS, GROUP_NAME_MAX, GROUP_SIZE } from '@aera/core/inbox';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import type { Contact, Group } from '@/lib/inbox';
import { imagePath } from '@/lib/images';
import { announce } from '@/lib/realtime';
import { Sheet } from '../area/sheet';
import { initials } from '../creator-page';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';

export function NewGroup() {
  const [open, setOpen] = useState(false);
  const t = useMessages().inbox.groups;
  return (
    <>
      <button className="btn primary new-group" type="button" onClick={() => setOpen(true)}>
        <Icon name="plus" size={18} />
        {t.new}
      </button>
      {/* Die Gesprächsliste verschwindet auf schmalen Bildschirmen, der offene Dialog bleibt. */}
      {open && createPortal(<GroupEditor onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Contacts({
  group,
  selected,
  onChange,
}: {
  group?: Group;
  selected: Contact[];
  onChange: (items: Contact[]) => void;
}) {
  const { inbox: t } = useMessages();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Contact[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const room = GROUP_SIZE - (group?.members.length ?? 0);
  const id = group?.id;
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api<{ items: Contact[] }>(
        'GET',
        '/inbox/contacts?q=' + encodeURIComponent(query.trim()) + (id ? '&group=' + id : ''),
      ).then(
        (data) => {
          if (active) {
            setItems(data.items);
            setFailed(false);
          }
        },
        () => {
          if (active) setFailed(true);
        },
      );
    }, 160);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, id, attempt]);
  const name = (p: Contact) => p.name || t.nameless + ' · ' + p.id.slice(-5);
  const remove = (person: Contact) => onChange(selected.filter((s) => s.id !== person.id));
  return (
    <fieldset className="group-contacts">
      <legend>
        {t.groups.people}{' '}
        <span>
          {selected.length} / {room}
        </span>
      </legend>
      <p className="sub">{t.groups.contacts}</p>
      <label className="group-search">
        <Icon name="search" size={18} />
        <input
          type="search"
          aria-label={t.groups.find}
          placeholder={t.groups.find}
          value={query}
          maxLength={80}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {selected.length > 0 && (
        <div className="group-chips">
          {selected.map((p) => (
            <button type="button" key={p.id} onClick={() => remove(p)} aria-label={t.detach(name(p))}>
              {name(p)} <Icon name="close" size={14} />
            </button>
          ))}
        </div>
      )}
      {failed ? (
        <button type="button" className="btn small" onClick={() => setAttempt((n) => n + 1)}>
          {t.retry}
        </button>
      ) : items?.length === 0 ? (
        <p className="sub">{t.groups.none}</p>
      ) : (
        <div className="group-picker">
          {items?.map((p) => {
            const checked = selected.some((s) => s.id === p.id);
            return (
              <label className="group-person" key={p.id}>
                <span className="face" aria-hidden="true">
                  {p.avatar ? <img src={imagePath(p.avatar)} alt="" /> : initials(name(p))}
                </span>
                <strong>{name(p)}</strong>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && selected.length >= room}
                  onChange={() => (checked ? remove(p) : onChange([...selected, p]))}
                />
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

export function GroupEditor({
  group,
  adding = false,
  onClose,
  onSaved,
}: {
  group?: Group;
  adding?: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const {
    area,
    inbox: { groups: t },
  } = useMessages();
  const router = useRouter();
  const [selected, setSelected] = useState<Contact[]>([]);
  const [icon, setIcon] = useState<string>(group?.icon ?? GROUP_ICONS[0]);
  const [name, setName] = useState(group?.name ?? '');
  const [invalid, setInvalid] = useState('');
  const { pending, error, run } = useAction();
  const title = adding ? t.invite : group ? t.manage : t.new;
  const save = (form: HTMLFormElement) => {
    if (!adding && !name.trim()) {
      form.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
      return setInvalid(t.missing);
    }
    if ((adding || !group) && !selected.length) {
      form.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
      return setInvalid(t.select);
    }
    setInvalid('');
    const data = new FormData(form);
    const users = selected.map((p) => p.id);
    const settings = {
      name: name.trim(),
      icon,
      description: data.get('description'),
      only_admins: data.has('only_admins'),
    };
    void run('save', async () => {
      if (group) {
        await api(
          'PATCH',
          '/inbox/groups/' + group.id,
          adding ? { action: 'invite', users } : { action: 'settings', ...settings },
        );
        onSaved?.();
      } else {
        const { id } = await api<{ id: string }>('POST', '/inbox/groups', { ...settings, users });
        router.push('/studio/postfach/gruppe/' + id);
      }
      announce({ type: 'read' });
      onClose();
    });
  };
  const fields = (
    <>
      <label className="field">
        {t.name}
        <input
          className="input"
          name="name"
          required
          aria-invalid={invalid === t.missing || undefined}
          maxLength={GROUP_NAME_MAX}
          value={name}
          placeholder={t.name}
          onChange={(e) => {
            setName(e.target.value);
            if (invalid === t.missing && e.target.value.trim()) setInvalid('');
          }}
        />
      </label>
      <div className="field">
        <span>{t.icon}</span>
        <div className="group-icons" role="group" aria-label={t.icon}>
          {GROUP_ICONS.map((option) => (
            <button type="button" key={option} aria-pressed={option === icon} onClick={() => setIcon(option)}>
              {option}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        {t.description}
        <textarea
          className="area"
          rows={2}
          maxLength={GROUP_DESCRIPTION_MAX}
          name="description"
          defaultValue={group?.description}
        />
      </label>
      <label className="check">
        <input type="checkbox" name="only_admins" defaultChecked={group?.only_admins} />
        {t.only}
      </label>
    </>
  );
  const contacts = (
    <Contacts
      group={group}
      selected={selected}
      onChange={(people) => {
        setSelected(people);
        if (invalid === t.select && people.length) setInvalid('');
      }}
    />
  );
  const message = (error || invalid) && (
    <p role="alert" className="err">
      {error || invalid}
    </p>
  );
  const actions = (
    <>
      <button type="button" className="btn" onClick={onClose}>
        {area.cancel}
      </button>
      <button type="submit" className="btn primary" disabled={!!pending}>
        {adding ? t.invite : group ? area.save : t.create}
      </button>
    </>
  );

  if (!group) {
    return (
      <Sheet
        title={title}
        onClose={onClose}
        onSubmit={save}
        side={contacts}
        footer={
          <>
            {message}
            {actions}
          </>
        }
      >
        <div className="group-form">{fields}</div>
      </Sheet>
    );
  }

  return (
    <Dialog title={title} onClose={onClose} style={{ width: 'min(560px,calc(100vw - 24px))' }}>
      <form
        className="group-form"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        {adding ? contacts : fields}
        <div className="group-submit">
          {message}
          <div className="actions">{actions}</div>
        </div>
      </form>
    </Dialog>
  );
}
