'use client';
import { useEffect, useRef, useState } from 'react';
import {
  backupIdentity,
  importIdentity,
  newIdentity,
  registration,
  seal,
  openSeal,
  type Identity,
  type Peer,
  type SecretFile,
} from '@aera/core/group-seal';
import { api } from '@/lib/api';
import type { Group, GroupPost } from '@/lib/inbox';
import { saveIdentity, loadIdentity, loadTrust, saveTrust, type Trust } from '@/lib/group-vault';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { inboxAccount, prepareInbox, syncEvent } from '@/lib/inbox-identity';
import { StandaloneSync } from './inbox-sync';
import { Dialog } from '../dialog';

const fingerprint = (kid: string) => kid.match(/.{1,5}/g)?.join(' ');
type Contact = Pick<Peer, 'kid' | 'admin' | 'name'>;
const senderOf = (m: GroupPost): Contact | null =>
  m.sender && { kid: m.sender.kid, admin: m.from_creator, name: m.author };
const pin = (p: Contact) => JSON.stringify([p.kid, p.admin, p.name]);
const keyOf = (p: Peer) => ({ kid: p.kid, enc: p.enc, sign: p.sign });

async function reveal(
  group: string,
  m: GroupPost,
  key: Identity,
  trusted: Set<string>,
  known: Set<string>,
): Promise<GroupPost> {
  if (m.deleted) return m;
  const where = { group, post: m.id };
  const reactions = await Promise.all(
    m.reactions.map(async (r) => {
      if (!r.seal) return m.seal ? null : r;
      if (!r.sender || !known.has(r.sender.kid)) return null;
      try {
        const opened = await openSeal(
          key,
          r.sender,
          { ...where, creator: false, revision: 0, reply: null, action: 'reaction' },
          r.seal,
        );
        return { ...r, emoji: opened.body };
      } catch {
        return null;
      }
    }),
  );
  const visible = reactions.filter((r) => r !== null);
  if (!m.seal) return { ...m, reactions: visible };
  try {
    if (!m.sender || (m.sender.kid !== key.public.kid && !trusted.has(pin(senderOf(m)!))))
      throw Error('sender');
    const msg = await openSeal(
      key,
      m.sender,
      { ...where, creator: m.from_creator, revision: m.revision, reply: m.reply_seq, action: 'post' },
      m.seal,
    );
    return {
      ...m,
      body: msg.body,
      privateFiles: msg.files,
      recipients: msg.recipients,
      reactions: visible,
      attachments: [],
      locked: false,
    };
  } catch {
    return { ...m, body: null, reply: null, attachments: [], reactions: [], locked: true };
  }
}

type Local = { slot: string; key: Identity | null; pins: Trust };
async function resetIdentity(group: string, owner: string, previous: string) {
  const key = await newIdentity();
  await saveIdentity(owner, key);
  await api(
    'PUT',
    group.startsWith('dm:') ? '/inbox/key' : '/inbox/groups/' + group + '/key',
    await registration(key, owner, previous),
  );
}

export function useChatIdentity(
  id: string,
  security: Group['security'],
  senders: Contact[],
  refresh: () => Promise<void>,
  direct = false,
) {
  const { inbox: t, area } = useMessages();
  const g = t.groups;
  const wording = direct ? t.direct : g;
  const mine = security?.peers.find((p) => p.me);
  const owner = security?.owner;
  const current = mine?.kid;
  const slot = 'trust:' + owner + ':' + id + ':' + current;
  const [local, setLocal] = useState<Local>();
  const [failed, setFailed] = useState(false);
  const [attempt, tryAgain] = useState(0);
  const [snapshot, setSnapshot] = useState<string>();
  const [task, setTask] = useState<'keys' | 'backup' | 'restore' | 'reset'>('keys');
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = local?.slot === slot ? local : undefined;
  const key = active?.key;
  const peers = security?.peers ?? [];
  const confirm = !!key && peers.some((p) => !p.me && !active?.pins.current.includes(pin(p)));
  const history = new Map<string, Contact>();
  if (key && active)
    for (const sender of senders) {
      if (
        !peers.some((p) => p.kid === sender.kid) &&
        !active.pins.past.includes(pin(sender)) &&
        !active.pins.current.includes(pin(sender))
      )
        history.set(pin(sender), sender);
    }
  // Eine während des Vergleichs eintreffende Änderung darf nicht mitbestätigt werden.
  const roster = JSON.stringify([slot, peers.map(pin), ...history.keys()]);
  const peerList = JSON.stringify(peers.map(pin));
  const show = snapshot === roster;
  const openSecurity = () => {
    setSnapshot(roster);
    setProblem(false);
    setTask('keys');
  };
  const review = confirm || history.size > 0;
  const ready = !!key && !security?.waiting && !confirm;
  const missing = key === null;
  const need = !!security && (!ready || review);
  const selfSign = mine?.sign,
    selfEnc = mine?.enc;

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    setFailed(false);
    async function load(actor: string) {
      if (!window.isSecureContext || !crypto.subtle) throw Error('secure context');
      if (!current || !selfSign || !selfEnc) {
        try {
          await prepareInbox(actor, null, id);
        } finally {
          if (alive) await refresh();
        }
        return;
      }
      const found = await loadIdentity(actor, { kid: current, enc: selfEnc, sign: selfSign });
      if (!found && alive) {
        // An older directory response can arrive after the setup event in this or another tab.
        const latest = await inboxAccount();
        if (latest.owner !== actor) throw Error('account');
        if (latest.key?.kid !== current) {
          if (alive) await refresh();
          return;
        }
      }
      let pins = await loadTrust(slot);
      // Beim ersten Direktkontakt die beiden bekannten Seiten lokal merken. Änderungen und weitere Teamkonten erfordern den Codevergleich.
      if (
        direct &&
        found &&
        !pins.current.length &&
        peers.length === 2 &&
        peers.some((p) => p.admin) &&
        peers.some((p) => !p.admin)
      ) {
        pins = { ...pins, current: peers.map(pin) };
        await saveTrust(slot, pins);
      }
      if (alive) setLocal({ slot, key: found, pins });
    }
    const reload = () => {
      // A new key changes the recipient directory as well as our local identity.
      void refresh();
      tryAgain((n) => n + 1);
    };
    window.addEventListener(syncEvent, reload);
    load(owner).catch(() => {
      if (alive) setFailed(true);
    });
    return () => {
      window.removeEventListener(syncEvent, reload);
      alive = false;
    };
  }, [id, owner, current, selfSign, selfEnc, refresh, slot, attempt, direct, peerList]);

  const close = () => {
    setSnapshot(undefined);
    setProblem(false);
    setTask('keys');
  };
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem(false);
    try {
      await fn();
      close();
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  };
  const approve = () =>
    run(async () => {
      if (!key || !active) return;
      const current = peers.map(pin);
      const past = [...new Set([...active.pins.past, ...active.pins.current, ...history.keys()])].filter(
        (p) => !current.includes(p),
      );
      const pins = { current, past };
      await saveTrust(slot, pins);
      setLocal({ ...active, pins });
    });
  const change = async (data: FormData) => {
    if (!owner || !mine) throw Error('identity');
    const password = String(data.get('password'));
    if (task === 'backup' && key) {
      const encrypted = await backupIdentity(key, password);
      const link = document.createElement('a');
      link.download = 'Ovateo-' + mine.kid.slice(0, 8) + '.ovkey';
      link.href = URL.createObjectURL(new Blob([encrypted], { type: 'application/octet-stream' }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } else if (task === 'restore') {
      const file = data.get('file');
      if (!(file instanceof File) || file.size > 8192) throw Error('file');
      const restored = await importIdentity(await file.text(), password, keyOf(mine));
      await saveIdentity(owner, restored);
      window.dispatchEvent(new Event(syncEvent));
    } else if (task === 'reset') {
      await resetIdentity(id, owner, mine.kid);
      await refresh();
    }
  };
  const status = failed
    ? g.unavailable
    : missing
      ? t.sync.title
      : !key
        ? g.preparing
        : security?.waiting
          ? wording.waiting
          : review
            ? g.verify
            : g.encrypted;
  const button = security && (
    <button
      type="button"
      className="icon-btn"
      title={g.security}
      aria-label={g.security}
      onClick={openSecurity}
    >
      <Icon name="lock" size={18} />
    </button>
  );
  const banner =
    missing && !failed ? (
      <StandaloneSync />
    ) : (
      need && (
        <div className="seal-note">
          <Icon name="lock" size={16} />
          <span>{status}</span>
          {failed ? (
            <button className="btn small" type="button" onClick={() => tryAgain((n) => n + 1)}>
              {t.retry}
            </button>
          ) : (
            (missing || review) && (
              <button className="btn small" type="button" onClick={openSecurity}>
                {g.security}
              </button>
            )
          )}
        </div>
      )
    );
  const modal = show && security && (
    <Dialog title={g.security} onClose={close} style={{ width: 'min(525px, calc(100vw - 24px))' }}>
      {task === 'keys' ? (
        <>
          <p>{wording.explain}</p>
          <p className="sub">{g.compare}</p>
          <ul className="seal-peers">
            {[...peers]
              .sort((a, b) => Number(b.me) - Number(a.me))
              .map((p) => (
                <li key={p.kid}>
                  <strong>
                    {p.me ? t.fromYou : p.name || t.nameless}
                    {p.admin ? ' · Creator' : ''}
                  </strong>
                  <code dir="ltr">{fingerprint(p.kid)}</code>
                </li>
              ))}
          </ul>
          {!!history.size && (
            <>
              <p className="sub">{g.previous}</p>
              <ul className="seal-peers">
                {Array.from(history, ([id, p]) => (
                  <li key={id}>
                    <strong>
                      {p.name || t.nameless}
                      {p.admin ? ' · Creator' : ''}
                    </strong>
                    <code dir="ltr">{fingerprint(p.kid)}</code>
                  </li>
                ))}
              </ul>
            </>
          )}
          {review && (
            <button type="button" className="btn primary" disabled={busy} onClick={() => void approve()}>
              {g.approve}
            </button>
          )}
          {security.waiting > 0 && <p className="sub">{wording.waiting}</p>}
          <p className="sub">{g.backupHint}</p>
          {mine && (
            <div className="actions">
              <button className="btn" type="button" onClick={() => setTask(key ? 'backup' : 'restore')}>
                {key ? g.backup : g.restore}
              </button>
              <button className="btn quiet group-danger" type="button" onClick={() => setTask('reset')}>
                {g.reset}
              </button>
            </div>
          )}
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => change(new FormData(e.currentTarget)));
          }}
        >
          {task === 'reset' ? (
            <>
              <p>{t.direct.resetWarn}</p>
              <label className="check">
                <input type="checkbox" required />
                {g.resetCheck}
              </label>
            </>
          ) : (
            <>
              <p>{g.backupHint}</p>
              {task === 'restore' && (
                <label className="field">
                  {g.restore}
                  <input type="file" required accept=".ovkey" name="file" />
                </label>
              )}
              <label className="field">
                {g.password}
                <input
                  className="input"
                  type="password"
                  autoComplete={task === 'backup' ? 'new-password' : 'current-password'}
                  name="password"
                  required
                  minLength={14}
                  maxLength={256}
                />
              </label>
            </>
          )}
          <button type="submit" className={task === 'reset' ? 'btn danger' : 'btn primary'} disabled={busy}>
            {g[task]}
          </button>
        </form>
      )}
      {problem && (
        <p role="alert" className="err">
          {g.keyError}
        </p>
      )}
      <button type="button" className="btn" onClick={close}>
        {area.close}
      </button>
    </Dialog>
  );
  return { button, banner, modal, ready, key, active, peers };
}

export function useGroupSecurity(group: Group, refresh: () => Promise<void>) {
  const { id, security, admin } = group;
  const senders = group.items.flatMap((m) => (m.seal && m.sender ? [senderOf(m)!] : []));
  const { button, banner, modal, ready, key, active, peers } = useChatIdentity(
    id,
    security,
    senders,
    refresh,
  );
  const [clear, setClear] = useState<{ local: Local; source: GroupPost[]; messages: GroupPost[] }>();
  const cache = useRef(new Map<string, { local: Local; token: string; message: GroupPost }>());
  // Die entschlüsselten Inhalte bleiben im geöffneten Gespräch. Gleiche Chiffretexte müssen beim Lesen nicht erneut entschlüsselt werden.
  useEffect(() => {
    if (!key || !active) return;
    let alive = true;
    const trusted = new Set([...active.pins.current, ...active.pins.past]);
    const known = new Set<string>([key.public.kid, ...Array.from(trusted, (p) => JSON.parse(p)[0])]);
    const next = new Map<string, { local: Local; token: string; message: GroupPost }>();
    const decrypt = async (m: GroupPost) => {
      const token = JSON.stringify(m);
      const old = cache.current.get(m.id);
      const message =
        old?.local === active && old.token === token ? old.message : await reveal(id, m, key, trusted, known);
      next.set(m.id, { local: active, token, message });
      return message;
    };
    void Promise.all(group.items.map(decrypt)).then((messages) => {
      if (alive) {
        cache.current = next;
        setClear({ local: active, source: group.items, messages });
      }
    });
    return () => {
      alive = false;
    };
  }, [group.items, key, id, active]);
  const decoded = clear?.local === active ? clear?.messages : undefined;
  const items = group.items.map((m) => {
    const found = decoded?.find((x) => x.id === m.id && x.seal === m.seal && x.deleted === m.deleted);
    if (found && !m.deleted) return found;
    return m.seal ? { ...m, body: null, locked: true, attachments: [], reactions: [], reply: null } : m;
  });
  const messages = items.map((m) => {
    if (!m.reply || m.locked) return m;
    const original = items.find((x) => x.seq === m.reply?.seq);
    return {
      ...m,
      reply:
        original && !original.deleted && !original.locked ? { seq: original.seq, body: original.body } : null,
    };
  });
  function canEdit(post: GroupPost) {
    if (!ready || !post.mine || !post.recipients || post.sender?.kid !== key?.public.kid) return false;
    const audience = peers.filter((p) => p.start <= post.seq);
    return (
      post.recipients.length === audience.length && audience.every((p) => post.recipients!.includes(p.kid))
    );
  }
  async function protect(
    action: 'post' | 'edit' | 'reaction',
    body: string,
    files: SecretFile[] = [],
    post?: GroupPost,
    reply?: number,
  ) {
    if (!key || !ready || (action === 'edit' && (!post || !canEdit(post)))) throw Error('keys');
    const audience = peers.filter((p) => !post || p.start <= post.seq);
    return seal(
      key,
      audience,
      {
        group: id,
        post: post?.id ?? crypto.randomUUID(),
        action: action === 'reaction' ? 'reaction' : 'post',
        creator: action === 'reaction' ? false : admin,
        revision: action === 'edit' ? post!.revision + 1 : 0,
        reply: action === 'reaction' ? null : (post?.reply_seq ?? reply ?? null),
      },
      { body, files },
    );
  }
  return {
    button,
    banner,
    modal,
    ready,
    protect,
    items: messages,
    canEdit,
    own: key?.public.kid,
    decoded: decoded && clear?.source === group.items,
  };
}
