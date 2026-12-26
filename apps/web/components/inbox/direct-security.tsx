'use client';
import {
  directContext,
  openSeal,
  seal,
  type DirectDirectory,
  type Identity,
  type PublicPart,
  type SecretFile,
} from '@aera/core/group-seal';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Message, Money } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useChatIdentity } from './group-security';

const none: Message[] = [];
const priceTag = (price?: Money) => (price ? price.currency + '-' + price.amount_minor : null);
const hide = (m: Message): Message =>
  m.seal
    ? { ...m, body: null, locked: true, attachments: [], reactions: [], privateFiles: undefined }
    : { ...m, reactions: m.reactions.filter((r) => !r.seal) };
async function read(
  room: DirectDirectory,
  key: Identity,
  known: Map<string, boolean>,
  message: Message,
): Promise<Message> {
  const { id, sender, seal: wire, from_creator: creator, unlock, paid, reply_to_id: reply } = message;
  const approved = (who: PublicPart | null | undefined, admin: boolean): who is PublicPart =>
    !!who && known.get(who.kid) === admin;
  try {
    const reactions = await Promise.all(
      message.reactions.map(async (r) => {
        if (!r.seal) return wire ? null : r;
        if (!approved(r.sender, r.from_creator)) return null;
        try {
          const result = await openSeal(
            key,
            r.sender,
            directContext(room, id, r.from_creator, 'reaction'),
            r.seal,
          );
          return { ...r, emoji: result.body };
        } catch {
          return null;
        }
      }),
    );
    const visible = reactions.filter((r) => r !== null);
    if (!wire) return { ...message, reactions: visible };
    if (!approved(sender, creator)) return hide(message);
    const value = await openSeal(
      key,
      sender,
      directContext(
        room,
        id,
        creator,
        paid ? 'paid' : unlock ? 'offer' : 'message',
        reply,
        priceTag(unlock?.price),
      ),
      wire,
    );
    const locked = unlock && !room.admin && !unlock.unlocked;
    let files = value.files;
    if (unlock && !locked) {
      if (!message.file_seal) return hide(message);
      files = (
        await openSeal(
          key,
          sender,
          directContext(room, id, creator, 'files', reply, priceTag(unlock.price)),
          message.file_seal,
        )
      ).files;
    }
    const attachments: Message['attachments'] = locked
      ? Array.from({ length: Math.min(10, message.file_count ?? 0) }, () => ({
          kind: 'file',
          locked: true,
          media: null,
          blurred: null,
        }))
      : [];
    return {
      ...message,
      body: value.body,
      privateFiles: locked ? [] : files,
      attachments,
      reactions: visible,
    };
  } catch {
    return hide(message);
  }
}

export function useDirectSecurity(target: string, messages: Message[] = none) {
  const t = useMessages().inbox;
  const [directory, setDirectory] = useState<{ target: string; room: DirectDirectory }>();
  const [failed, setFailed] = useState(false);
  const ticket = useRef(0);
  const room = directory?.target === target ? directory.room : undefined;
  const refresh = useCallback(async () => {
    const turn = ++ticket.current;
    try {
      const next = await api<DirectDirectory>('GET', '/inbox/directory?' + target);
      if (turn !== ticket.current) return;
      setDirectory((old) =>
        old?.target === target && JSON.stringify(old.room) === JSON.stringify(next)
          ? old
          : { target, room: next },
      );
      setFailed(false);
    } catch {
      if (turn === ticket.current) setFailed(true);
    }
  }, [target]);
  useEffect(() => {
    void refresh();
    const check = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = setInterval(check, room?.waiting ? 5000 : 60000);
    document.addEventListener('visibilitychange', check);
    return () => {
      ticket.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh, room?.waiting]);
  const history = messages.flatMap((m) =>
    m.sender
      ? [
          {
            kid: m.sender.kid,
            admin: m.from_creator,
            name: m.from_creator ? t.direct.creator : t.direct.member,
          },
        ]
      : [],
  );
  const { button, banner, modal, ready, key, active, peers } = useChatIdentity(
    'dm:' + room?.creator + ':' + room?.fan,
    room ?? null,
    history,
    refresh,
    true,
  );
  const enabled = !!room && ready && !failed;
  // Unveränderte Nachrichten und die lokalen Datei-URLs beim Nachladen erhalten.
  type Entry = { source: Message; token: string; item: Message };
  type Decoded = { slot: typeof active; entries: Map<string, Entry> };
  const [clear, setClear] = useState<Decoded>();
  const cache = useRef<Decoded | undefined>(undefined);
  useEffect(() => {
    if (!active || !room || !messages.length || !key) return;
    const known = new Map<string, boolean>();
    for (const entry of [...active.pins.past, ...active.pins.current]) {
      const [kid, admin] = JSON.parse(entry);
      known.set(kid, admin);
    }
    known.set(key.public.kid, room.admin);
    let live = true;
    const entries = new Map<string, Entry>();
    const decrypt = async (source: Message) => {
      const token = JSON.stringify(source);
      const previous = cache.current?.slot === active ? cache.current?.entries.get(source.id) : null;
      const item = previous?.token === token ? previous.item : await read(room, key, known, source);
      entries.set(source.id, { source, token, item });
    };
    void Promise.all(messages.map(decrypt)).then(() => {
      if (live) {
        cache.current = { slot: active, entries };
        setClear(cache.current);
      }
    });
    return () => {
      live = false;
    };
  }, [active, key, messages, room]);
  const entries = clear?.slot === active ? clear?.entries : undefined;
  const decoded = messages.every((m) => entries?.get(m.id)?.source === m);
  const items = messages.map((m) => {
    const stored = entries?.get(m.id);
    return stored && (stored.source === m || stored.token === JSON.stringify(m)) ? stored.item : hide(m);
  });
  async function protect(body: string, files: SecretFile[] = [], price?: Money, paid = false) {
    if (!key || !room || !enabled) throw Error('keys');
    const post = crypto.randomUUID();
    const context = directContext(
      room,
      post,
      room.admin,
      paid ? 'paid' : price ? 'offer' : 'message',
      null,
      priceTag(price),
    );
    const value = await seal(key, peers, context, { body, files: price ? [] : files });
    if (!price) return { seal: value };
    return {
      seal: value,
      unlock_price: price,
      file_seal: await seal(
        key,
        peers,
        directContext(room, post, room.admin, 'files', null, priceTag(price)),
        { body: '', files },
      ),
    };
  }
  async function react(id: string, emoji: string | null) {
    if (!key || !room || !enabled) throw Error('keys');
    return emoji
      ? seal(key, peers, directContext(room, id, room.admin, 'reaction'), { body: emoji, files: [] })
      : null;
  }
  const notice = failed ? (
    <div className="seal-note" role="alert">
      {t.groups.unavailable}
      <button type="button" className="btn small" onClick={() => void refresh()}>
        {t.retry}
      </button>
    </div>
  ) : !room ? (
    <div className="seal-note" role="status">
      <Icon name="lock" size={16} />
      {t.groups.preparing}
    </div>
  ) : (
    banner
  );
  return { items, protect, react, ready: enabled, button, notice, modal, refresh, decoded };
}
