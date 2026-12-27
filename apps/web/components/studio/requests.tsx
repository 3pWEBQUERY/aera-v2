'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import type { RequestType, WishRequest } from '@/lib/types';
import { useArea } from '../area/area';
import { Blank } from '../area/sections';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { nothingAttached, useAttach } from '../inbox/attachments';
import { amountOf, Answers, RequestLists, RequestTag, useRequestTimes } from '../requests/parts';
import { useAction } from '../use-action';
import { FeatureOff } from './feature-off';
import { OFFERS, RequestOfferEditor } from './request-offer-editor';
import { Shell } from './shell';

export const REQUESTS = '/studio/anfragen';
export { OFFERS };

const Tabs = ({ here }: { here: 'requests' | 'offers' }) => {
  const t = useMessages().requests;
  return (
    <nav className="segments self-start" aria-label={t.studio.tabs}>
      <Link href={REQUESTS} aria-current={here === 'requests' ? 'page' : undefined}>
        {t.list}
      </Link>
      <Link href={OFFERS} aria-current={here === 'offers' ? 'page' : undefined}>
        {t.studio.offers}
      </Link>
    </nav>
  );
};

/** Anfragen der Fans, die nächste Frist zuoberst (D-6). */
export function Requests({
  open,
  done,
  older,
  paged,
  offers,
}: {
  open: WishRequest[];
  done: WishRequest[];
  older: string | null;
  paged: boolean;
  /** Es gibt schon Angebote. */
  offers: boolean;
}) {
  const t = useMessages().requests.studio;
  const router = useRouter();
  const { data } = useArea();
  const none = !paged && !open.length && !done.length;
  return (
    <Shell view="requests">
      <FeatureOff feature="inbox" />
      <p className="sub">{t.intro}</p>
      {data.guardian !== 'not_required' ? (
        <p>{t.minor}</p>
      ) : !offers && none && !data.user.team ? (
        <Blank text={t.noOffers} onClick={() => router.push(`${OFFERS}/neu`)} />
      ) : (
        <>
          {!data.user.team && <Tabs here="requests" />}
          {none ? (
            <div className="blank">
              <span>
                <strong>{t.none}</strong>
                <small>{t.noneText}</small>
              </span>
            </div>
          ) : (
            <RequestLists
              open={open}
              done={done}
              paged={paged}
              older={older}
              side="creator"
              zone={data.user.time_zone}
              path={REQUESTS}
            />
          )}
        </>
      )}
    </Shell>
  );
}

/** Was Fans bestellen können. */
export function RequestOffers({
  create = false,
  sponsor = false,
  offers,
}: {
  create?: boolean;
  sponsor?: boolean;
  offers: RequestType[];
}) {
  const t = useMessages().requests;
  const [adding, setAdding] = useState(false);
  const { data } = useArea();
  const adult = data.guardian === 'not_required';
  const { default_currency: main } = data.creator;
  return (
    <Shell
      overlay={
        adult &&
        (create || adding) && (
          <RequestOfferEditor sponsor={sponsor} onClose={create ? undefined : () => setAdding(false)} />
        )
      }
      view="requests"
      actions={
        adult &&
        offers.length > 0 && (
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} />
            {t.studio.create}
          </button>
        )
      }
    >
      <FeatureOff feature="inbox" />
      <Tabs here="offers" />
      {!adult && <p>{t.studio.minor}</p>}
      {offers.length > 0 ? (
        <section className="panel" aria-label={t.studio.offers}>
          <ul>
            {offers.map((offer) => {
              const price = offer.prices.find((p) => p.currency === main) ?? offer.prices[0];
              const facts = [
                price && formatPrice(price.amount_minor, price.currency),
                t.days(offer.delivery_days),
              ];
              return (
                <li className="post-row" key={offer.id}>
                  <Link className="post-open" href={`${OFFERS}/${offer.id}`}>
                    <span className="post-info">
                      <strong>{offer.title}</strong>
                      <small>{facts.filter(Boolean).join(' · ')}</small>
                    </span>
                    {offer.status === 'draft' && <span className="tag calm">{t.studio.draft}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        adult && <Blank text={t.studio.noOffers} onClick={() => setAdding(true)} />
      )}
    </Shell>
  );
}

/** Eine Anfrage: entscheiden, liefern oder nachsehen, was daraus wurde. */
export function RequestDetail({ request }: { request: WishRequest }) {
  const { requests: all, studio } = useMessages();
  const t = all.studio;
  const { data, say, refresh } = useArea();
  const { time, deadline } = useRequestTimes(data.user.time_zone);
  const { run, pending, error } = useAction();
  const [declining, setDeclining] = useState(false);
  const { status, note, fan } = request;
  const path = `/requests/${request.id}`;
  useEffect(() => {
    if (status !== 'delivering') return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [status, refresh]);
  const by = deadline(request);
  const facts: [string, React.ReactNode][] = [
    [
      t.fan,
      <Link key="fan" href={`/studio/mitglieder/${fan!.user_id}`}>
        {fan!.display_name ?? t.unnamed}
      </Link>,
    ],
    [t.state, by ?? t.status[status]],
    [all.price, amountOf(request)],
    [all.ordered, time(request.created_at)],
  ];
  return (
    <Shell view="requests" title={request.title} back={{ href: REQUESTS, label: studio.requests }}>
      <div className="member">
        <div className="stack">
          <section className="panel" aria-label={t.state}>
            <div className="inner">
              <span role="status" className="self-start">
                <RequestTag request={request} side="creator" />
              </span>
              <p>{t.text[status]}</p>
              {note && (
                <div>
                  <strong>{all.note}</strong>
                  <p className="broadcast-text">{note}</p>
                </div>
              )}
              <p className="err" role="alert">
                {error}
              </p>
              <div className="actions start">
                {status === 'open' && (
                  <button
                    type="button"
                    className="btn primary"
                    aria-disabled={pending !== null}
                    onClick={() =>
                      void run('accept', async () => {
                        await api('POST', `${path}/accept`);
                        say(t.accepted);
                        refresh();
                      })
                    }
                  >
                    {t.accept}
                  </button>
                )}
                {(status === 'open' || status === 'accepted') && (
                  <button type="button" className="btn" onClick={() => setDeclining(true)}>
                    {status === 'open' ? t.decline : t.withdraw}
                  </button>
                )}
                <Link className="btn" href={`/studio/postfach/${request.conversation_id}`}>
                  {t.talk}
                </Link>
              </div>
            </div>
          </section>
          <Answers request={request} title={t.answers} />
          {status === 'accepted' && <Delivery path={path} />}
        </div>
        <section className="panel" aria-label={t.facts}>
          <dl className="pairs">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd suppressHydrationWarning>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      {declining && <Decline request={request} path={path} onClose={() => setDeclining(false)} />}
    </Shell>
  );
}

function Decline({ request, path, onClose }: { request: WishRequest; path: string; onClose: () => void }) {
  const { requests, area } = useMessages();
  const t = requests.studio;
  const { say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [note, setNote] = useState('');
  return (
    <Dialog title={t.declineTitle} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void run('decline', async () => {
            await api('POST', `${path}/decline`, { note: note.trim() || null });
            say(t.declined);
            refresh();
            onClose();
          });
        }}
      >
        <p>{t.declineText(amountOf(request))}</p>
        <div className="field">
          <label htmlFor="decline-note">{t.declineNote}</label>
          <textarea
            id="decline-note"
            rows={3}
            maxLength={500}
            value={note}
            onChange={({ target }) => setNote(target.value)}
            aria-describedby="decline-hint"
          />
          <small id="decline-hint">{t.declineHint}</small>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn danger" aria-disabled={pending !== null}>
            {t.decline}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Delivery({ path }: { path: string }) {
  const t = useMessages().requests.studio;
  const { data, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [text, setText] = useState('');
  const [files, setFiles] = useState(nothingAttached);
  const [missing, setMissing] = useState(false);
  const attach = useAttach(
    files,
    (update) => {
      setMissing(false);
      setFiles(update);
    },
    { currency: data.creator.default_currency, sale: 'none', named: true },
  );
  return (
    <section className="panel" aria-labelledby="delivery">
      <header>
        <h2 id="delivery">{t.deliver}</h2>
      </header>
      <form
        className="inner"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (pending || attach.busy) return;
          if (!text.trim() && !files.files.length) {
            setMissing(true);
            return document.getElementById('delivery-text')?.focus();
          }
          void run('deliver', async () => {
            const { status } = await api<WishRequest>('POST', `${path}/deliver`, {
              ...(text.trim() && { body: text.trim() }),
              media_ids: files.files.map((file) => file.id),
            });
            say(status === 'delivering' ? t.sentVideo : t.sent);
            refresh();
          });
        }}
      >
        <div className="field">
          <label htmlFor="delivery-text">{t.deliverText}</label>
          <textarea
            id="delivery-text"
            className="area"
            rows={5}
            maxLength={MESSAGE_MAX}
            value={text}
            onChange={({ target }) => {
              setMissing(false);
              setText(target.value);
            }}
            aria-invalid={missing}
            aria-describedby="delivery-hint delivery-error"
          />
          <small id="delivery-hint">{t.deliverHint}</small>
          <p className="err" id="delivery-error">
            {missing && t.deliverMissing}
          </p>
        </div>
        <div className="broadcast-files">
          {attach.row}
          {attach.list}
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="btn primary" aria-disabled={pending !== null || attach.busy}>
            {t.send}
          </button>
        </div>
      </form>
    </section>
  );
}
