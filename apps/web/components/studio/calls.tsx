'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { Call, CallType } from '@/lib/types';
import { useArea } from '../area/area';
import { Blank } from '../area/sections';
import { amountOf, CallFacts, CallLists, CallTag, RoomLink, Told } from '../calls/parts';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { FeatureOff } from './feature-off';
import { CALL_OFFERS, CallOfferEditor } from './call-offer-editor';
import { Shell } from './shell';

export const CALLS = '/studio/calls';
export { CALL_OFFERS };

const TIMES = `${CALLS}/zeiten`;
export const GROUPS = `${CALLS}/gruppen`;

export function CallTabs({ here }: { here: 'list' | 'offers' | 'groups' | 'hours' }) {
  const { calls, groups } = useMessages();
  const t = calls.studio;
  const tabs = {
    list: [CALLS, t.list],
    offers: [CALL_OFFERS, t.offers],
    groups: [GROUPS, groups.studio.tab],
    hours: [TIMES, t.hours],
  } as const;
  return (
    <nav className="segments self-start" aria-label={t.tabs}>
      {Object.entries(tabs).map(([key, [href, label]]) => (
        <Link key={key} href={href} aria-current={here === key ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Ohne Zeiten sieht kein Fan ein Angebot. */
const NoHours = () => {
  const t = useMessages().calls.studio;
  return (
    <div className="notice between">
      <span>{t.noHours}</span>
      <Link className="btn small" href={TIMES}>
        {t.setHours}
      </Link>
    </div>
  );
};

/** Gebuchte Video-Calls, der nächste zuoberst (D-7). */
export function Calls({
  open,
  done,
  older,
  paged,
  offers,
  hours,
}: {
  open: Call[];
  done: Call[];
  older: string | null;
  paged: boolean;
  offers: boolean;
  hours: boolean;
}) {
  const t = useMessages().calls.studio;
  const router = useRouter();
  const { data } = useArea();
  const none = !paged && !open.length && !done.length;
  return (
    <Shell view="calls">
      <FeatureOff feature="inbox" />
      <p className="sub">{t.intro}</p>
      {data.guardian !== 'not_required' ? (
        <p>{t.minor}</p>
      ) : (
        <>
          <CallTabs here="list" />
          {offers && !hours && <NoHours />}
          {!none ? (
            <CallLists
              open={open}
              done={done}
              paged={paged}
              older={older}
              side="creator"
              zone={data.user.time_zone}
              path={CALLS}
            />
          ) : offers ? (
            <div className="blank">
              <span>
                <strong>{t.none}</strong>
                <small>{t.noneText}</small>
              </span>
            </div>
          ) : (
            <Blank text={t.noOffers} onClick={() => router.push(`${CALL_OFFERS}/neu`)} />
          )}
        </>
      )}
    </Shell>
  );
}

/** Was Fans buchen können. `open`: Es gibt Zeiten. */
export function CallOffers({
  create = false,
  offers,
  open,
}: {
  create?: boolean;
  offers: CallType[];
  open: boolean;
}) {
  const { studio: t, duration } = useMessages().calls;
  const [adding, setAdding] = useState(false);
  const { data } = useArea();
  const adult = data.guardian === 'not_required';
  const { default_currency: main } = data.creator;
  return (
    <Shell
      overlay={
        adult &&
        (create || adding) && <CallOfferEditor onClose={create ? undefined : () => setAdding(false)} />
      }
      view="calls"
      actions={
        adult &&
        offers.length > 0 && (
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} />
            {t.create}
          </button>
        )
      }
    >
      <FeatureOff feature="inbox" />
      <CallTabs here="offers" />
      {!adult && <p>{t.minor}</p>}
      {offers.length > 0 && !open && <NoHours />}
      {offers.length > 0 ? (
        <section className="panel" aria-label={t.offers}>
          <ul>
            {offers.map((offer) => {
              const price = offer.prices.find((p) => p.currency === main) ?? offer.prices[0];
              const facts = [
                price && formatPrice(price.amount_minor, price.currency),
                duration(offer.minutes),
              ];
              return (
                <li className="post-row" key={offer.id}>
                  <Link className="post-open" href={`${CALL_OFFERS}/${offer.id}`}>
                    <span className="post-info">
                      <strong>{offer.title}</strong>
                      <small>{facts.filter(Boolean).join(' · ')}</small>
                    </span>
                    {offer.status === 'draft' && <span className="tag calm">{t.draft}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        adult && <Blank text={t.noOffers} onClick={() => setAdding(true)} />
      )}
    </Shell>
  );
}

/** Ein Call: hinein, um eine andere Zeit bitten oder absagen. */
export function CallDetail({ call }: { call: Call }) {
  const { calls: all, studio } = useMessages();
  const t = all.studio;
  const { data } = useArea();
  const [asking, setAsking] = useState<'ask' | 'cancel' | null>(null);
  const { status, canceled_by: by, fan } = call;
  const zone = data.user.time_zone;
  const text =
    status === 'booked'
      ? call.move_asked
        ? t.text.asked
        : t.text.booked
      : status === 'canceled'
        ? by === 'fan'
          ? t.text.canceledByFan
          : by === 'creator'
            ? t.text.canceledByCreator
            : t.text.taken
        : t.text[status];
  return (
    <Shell view="calls" title={call.title} back={{ href: CALLS, label: studio.calls }}>
      <div className="member">
        <section className="panel" aria-label={all.state}>
          <div className="inner">
            <span role="status" className="self-start">
              <CallTag call={call} />
            </span>
            {status === 'booked' && <RoomLink room={call} href={`/calls/${call.id}/raum`} zone={zone} />}
            <p>{text}</p>
            <Told title={all.note} text={call.note} />
            <Told title={all.topic} text={call.topic} />
            {(call.can_move || call.can_cancel) && (
              <div className="actions start">
                {call.can_move && (
                  <button type="button" className="btn" onClick={() => setAsking('ask')}>
                    {t.ask}
                  </button>
                )}
                {call.can_cancel && (
                  <button type="button" className="btn quiet" onClick={() => setAsking('cancel')}>
                    {t.cancel}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
        <CallFacts
          call={call}
          zone={zone}
          fan={<Link href={`/studio/mitglieder/${fan!.user_id}`}>{fan!.display_name ?? t.unnamed}</Link>}
        />
      </div>
      {asking && <Tell call={call} what={asking} onClose={() => setAsking(null)} />}
    </Shell>
  );
}

/** Absage oder Bitte um eine andere Zeit, beides mit einer Nachricht an den Fan. */
function Tell({ call, what, onClose }: { call: Call; what: 'ask' | 'cancel'; onClose: () => void }) {
  const { calls, area } = useMessages();
  const t = calls.studio;
  const { say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [note, setNote] = useState('');
  const cancel = what === 'cancel';
  return (
    <Dialog title={cancel ? t.cancelTitle : t.askTitle} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void run(what, async () => {
            const path = `/bookings/${call.id}/${cancel ? 'cancel' : 'ask-to-move'}`;
            await api('POST', path, { note: note.trim() || null });
            say(cancel ? t.canceled : t.askedSaid);
            refresh();
            onClose();
          });
        }}
      >
        <p>{cancel ? t.cancelText(amountOf(call)) : t.askText}</p>
        <div className="field">
          <label htmlFor="call-note">{calls.noteOptional}</label>
          <textarea
            id="call-note"
            rows={3}
            maxLength={500}
            value={note}
            onChange={({ target }) => setNote(target.value)}
            aria-describedby="call-note-hint"
          />
          <small id="call-note-hint">{t.noteHint}</small>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className={cancel ? 'btn danger' : 'btn primary'} aria-disabled={pending !== null}>
            {cancel ? t.cancel : t.askAction}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
