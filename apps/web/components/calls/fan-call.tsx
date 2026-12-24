'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { meetingTime } from '@/lib/post-time';
import type { Call, CallSlots } from '@/lib/types';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { amountOf, CallFacts, CallTag, RoomLink, Told } from './parts';
import { SlotPicker } from './slot-picker';

/** Ein gebuchter Call für den Fan: hinein, verschieben oder absagen. */
export function FanCall({ call, zone }: { call: Call; zone: string }) {
  const t = useMessages().calls;
  const locale = useLocale();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState<'move' | 'cancel' | null>(null);
  const [said, setSaid] = useState('');
  const { status, creator } = call;
  const { text } = t.fan;
  const state = () => {
    if (status === 'missed') return text.missed(creator.name);
    if (status === 'canceled')
      return call.canceled_by === 'fan'
        ? text.canceledByFan
        : call.canceled_by === 'creator'
          ? text.canceledByCreator(creator.name)
          : text.taken;
    if (status !== 'booked') return text[status];
    if (call.move_asked) return t.fan.asked(creator.name);
    if (!call.can_cancel) return t.fan.tooLate;
    return call.can_move ? t.fan.freeUntil(meetingTime(call.free_until, zone, locale)) : t.fan.noMoves;
  };
  return (
    <div className="member">
      <section className="panel" aria-label={t.state}>
        <div className="inner">
          <div className="between">
            <strong>{t.fan.with(creator.name)}</strong>
            <CallTag call={call} />
          </div>
          {status === 'booked' && <RoomLink room={call} href={`/calls/${call.id}/raum`} zone={zone} />}
          <p suppressHydrationWarning>{state()}</p>
          <Told title={t.note} text={call.note} />
          <Told title={t.topic} text={call.topic} />
          <p className="ok-line" role="status">
            {said}
          </p>
          <p className="err" role="alert">
            {error}
          </p>
          {(call.can_move || call.can_cancel) && (
            <div className="actions start">
              {call.can_move && (
                <button type="button" className="btn" onClick={() => setAsking('move')}>
                  {t.fan.move}
                </button>
              )}
              {call.can_cancel && (
                <button type="button" className="btn quiet" onClick={() => setAsking('cancel')}>
                  {t.fan.cancel}
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      <CallFacts call={call} zone={zone} />
      {asking === 'move' && (
        <Move
          call={call}
          zone={zone}
          onClose={() => setAsking(null)}
          onMoved={() => {
            setSaid(t.fan.moved);
            router.refresh();
            setAsking(null);
          }}
        />
      )}
      {asking === 'cancel' && (
        <Confirm
          title={t.fan.cancelTitle}
          text={t.fan.cancelText(amountOf(call))}
          action={t.fan.cancel}
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            void run('cancel', async () => {
              setSaid('');
              await api('POST', `/bookings/${call.id}/cancel`, {});
              router.refresh();
            }).then(() => setAsking(null))
          }
        />
      )}
    </div>
  );
}

function Move({
  call,
  zone,
  onClose,
  onMoved,
}: {
  call: Call;
  zone: string;
  onClose: () => void;
  onMoved: () => void;
}) {
  const { calls: t, area, errors } = useMessages();
  const { run, pending, error, setError } = useAction();
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState('');
  const load = async () => {
    setSlot('');
    setSlots((await api<CallSlots>('GET', `/bookings/${call.id}/slots`)).slots);
  };
  useEffect(() => void run('load', load), []);
  const move = async () => {
    if (!slot) return setError(t.fan.pickTime);
    let taken = false;
    await run('move', async () => {
      try {
        await api('POST', `/bookings/${call.id}/move`, { start: slot });
        onMoved();
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'slot_taken') throw err;
        taken = true;
        await load();
      }
    });
    if (taken) setError(errors.slot_taken);
  };
  return (
    <Dialog title={t.fan.moveTitle} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void move();
        }}
      >
        {slots ? (
          <SlotPicker
            slots={slots}
            zone={zone}
            value={slot}
            onPick={(at) => {
              setError('');
              setSlot(at);
            }}
          />
        ) : (
          !error && <p role="status">{t.loading}</p>
        )}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          {Boolean(slots?.length) && (
            <button className="btn primary" aria-disabled={pending !== null}>
              {t.fan.moveAction}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
