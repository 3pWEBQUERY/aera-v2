'use client';
import { MEMBER_QUERY_MAX, MEMBER_STATUSES, SEGMENT_NAME_MAX, type MemberFilter } from '@aera/core/members';
import Form from 'next/form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { startTransition, useOptimistic, useState } from 'react';
import { api } from '@/lib/api';
import { membersPath, sameFilter } from '@/lib/members';
import { formatPrice } from '@/lib/money';
import type { Member, Segment } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { ExportLink, Face, FilterPicks, MemberTag, useDay } from './member-parts';
import { Shell } from './shell';

/** Mitglieder und Follower mit Filtern und Segmenten (ST-4). Die Auswahl steht in der Adresse. */
export function Members({
  members,
  segments,
  filter: loaded,
  older,
  paged,
}: {
  members: Member[];
  segments: Segment[];
  filter: MemberFilter;
  older: string | null;
  paged: boolean;
}) {
  const { members: t, studio } = useMessages();
  const { data } = useArea();
  const router = useRouter();
  // Gilt schon, während die Seite lädt; sonst ginge die erste von zwei schnellen Änderungen verloren.
  const [filter, setFilter] = useOptimistic(loaded);
  const [naming, setNaming] = useState<Segment | 'new' | null>(null);
  const filtered = !sameFilter(loaded, {});
  const current = segments.find((segment) => sameFilter(segment.filter, filter));
  const pick = (change: MemberFilter) =>
    startTransition(() => {
      const next = { ...filter, ...change };
      setFilter(next);
      router.push(membersPath(next));
    });
  return (
    <Shell
      view="people"
      actions={
        <>
          <InviteMembers />
          <ExportLink />
        </>
      }
    >
      {segments.length > 0 && (
        <nav className="chips" aria-label={t.segments}>
          {segments.map((segment) => (
            <Link
              key={segment.id}
              href={membersPath(segment.filter)}
              aria-current={segment === current ? 'page' : undefined}
            >
              {segment.name} <small>{segment.member_count}</small>
            </Link>
          ))}
          {current && <SegmentMenu segment={current} onRename={() => setNaming(current)} />}
        </nav>
      )}
      <section className="panel spill" aria-label={t.list}>
        <div className="topline">
          <nav className="segments scroll" aria-label={t.filter}>
            {([undefined, ...MEMBER_STATUSES] as const).map((status) => (
              <Link
                key={status ?? 'all'}
                href={membersPath({ ...filter, status })}
                aria-current={status === filter.status ? 'page' : undefined}
              >
                {t.status[status ?? 'all']}
              </Link>
            ))}
          </nav>
          <Form action="/studio/mitglieder" role="search" className="search" key={membersPath(filter)}>
            {filter.status && <input type="hidden" name="status" value={filter.status} />}
            {filter.tier_id && <input type="hidden" name="stufe" value={filter.tier_id} />}
            {filter.min_months && <input type="hidden" name="monate" value={filter.min_months} />}
            {filter.at_risk && <input type="hidden" name="sinkt" value="true" />}
            {filter.purchase && <input type="hidden" name="kauf" value={filter.purchase} />}
            {filter.product_id && <input type="hidden" name="produkt" value={filter.product_id} />}
            <input
              type="search"
              name="suche"
              aria-label={t.search}
              placeholder={t.search}
              maxLength={MEMBER_QUERY_MAX}
              defaultValue={filter.query}
            />
            <button className="icon-btn" aria-label={studio.searchAction}>
              <Icon name="search" size={18} />
            </button>
          </Form>
          <div className="picks">
            <FilterPicks filter={filter} pick={pick} />
            {filtered && !current && (
              <button type="button" className="btn small" onClick={() => setNaming('new')}>
                {t.segmentSave}
              </button>
            )}
            {filtered && members.length > 0 && data.features.some((f) => f.key === 'inbox' && f.enabled) && (
              <Link
                className="btn small"
                href={membersPath(loaded).replace('/studio/mitglieder', '/studio/rundnachrichten/neu')}
              >
                {t.writeThem}
              </Link>
            )}
          </div>
        </div>
        {members.length ? (
          <ul>
            {members.map((member) => (
              <MemberRow key={member.user_id} member={member} />
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{filtered ? t.noMatch : t.none}</p>
            {filtered && (
              <Link className="btn small" href={membersPath({})}>
                {t.showAll}
              </Link>
            )}
          </div>
        )}
      </section>
      {(older || paged) && (
        <nav className="pager" aria-label={t.list}>
          {paged && (
            <Link className="btn" href={membersPath(filter)}>
              {t.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={membersPath(filter, older)}>
              {t.older}
            </Link>
          )}
        </nav>
      )}
      {naming && (
        <SegmentDialog
          segment={naming === 'new' ? undefined : naming}
          filter={filter}
          onClose={() => setNaming(null)}
        />
      )}
    </Shell>
  );
}

function MemberRow({ member }: { member: Member }) {
  const t = useMessages().members;
  const { data } = useArea();
  const day = useDay();
  const tier = data.tiers.find((x) => x.id === member.tier_id)?.name;
  const follower = member.status === 'follower';
  const facts = [
    follower && !tier ? t.status.follower : tier,
    follower && tier && t.granted,
    t.since(day(member.member_since)),
    ...member.total_spent.map((sum) => formatPrice(sum.amount_minor, sum.currency)),
  ];
  return (
    <li className="post-row">
      <Link className="post-open" href={`/studio/mitglieder/${member.user_id}`}>
        <Face name={member.name} image={member.avatar} />
        <span className="post-info">
          <strong>{member.name || member.email || t.noName}</strong>
          <small>{facts.filter(Boolean).join(' · ')}</small>
        </span>
        <MemberTag {...member} />
      </Link>
    </li>
  );
}

function SegmentMenu({ segment, onRename }: { segment: Segment; onRename: () => void }) {
  const t = useMessages().members;
  const { act } = useArea();
  const { name, filter } = segment;
  return (
    <Menu className="icon-btn" label={t.segmentOptions(name)} button={<Icon name="dots" />}>
      <button type="button" onClick={onRename}>
        <Icon name="edit" />
        {t.segmentRename}
      </button>
      <button
        type="button"
        onClick={() =>
          act(
            () => api('DELETE', `/segments/${segment.id}`),
            t.segmentDeleted,
            () => api('POST', '/segments', { name, filter }),
          )
        }
      >
        <Icon name="trash" />
        {t.segmentDelete}
      </button>
    </Menu>
  );
}

function SegmentDialog({
  segment,
  filter,
  onClose,
}: {
  segment?: Segment;
  filter: MemberFilter;
  onClose: () => void;
}) {
  const { area, members: t } = useMessages();
  const { say, refresh } = useArea();
  const [name, setName] = useState(segment?.name ?? '');
  const { run, pending, error, setError } = useAction();
  return (
    <Dialog title={segment ? t.segmentRename : t.segmentSave} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) {
            setError(t.segmentMissing);
            document.getElementById('segment-name')?.focus();
            return;
          }
          void run('save', async () => {
            const body = { name: name.trim(), filter };
            await (segment ? api('PUT', `/segments/${segment.id}`, body) : api('POST', '/segments', body));
            onClose();
            refresh();
            say(t.segmentSaved);
          });
        }}
      >
        {!segment && <p>{t.segmentText}</p>}
        <div className="field">
          <label htmlFor="segment-name">{t.segmentName}</label>
          <input
            id="segment-name"
            maxLength={SEGMENT_NAME_MAX}
            autoComplete="off"
            placeholder={t.segmentHint}
            value={name}
            onChange={({ target }) => {
              setName(target.value);
              setError('');
            }}
            aria-invalid={Boolean(error)}
            aria-describedby="segment-error"
          />
          <p className="err" id="segment-error" role="alert">
            {error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {area.save}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function InviteMembers() {
  const {
    data: { creator },
  } = useArea();
  const { members: t, area, site } = useMessages();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const url = open ? new URL('/folgen/' + creator.handle, window.location.origin).href : '';
  const subject = site.followTitle(creator.name);
  const close = () => {
    setOpen(false);
    setNotice('');
  };
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice(area.copied);
    } catch {
      setNotice(area.copyFailed(url));
    }
  }
  async function share() {
    try {
      await navigator.share({ title: subject, text: subject, url });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) await copy();
    }
  }
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        <Icon name="plus" size={18} />
        {t.invite}
      </button>
      {open && (
        <Dialog title={t.invite} onClose={close}>
          {creator.status === 'published' ? (
            <>
              <p className="sub">{t.inviteText}</p>
              <label className="field">
                {t.inviteLink}
                <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              </label>
              <div className="actions start">
                <button type="button" className="btn primary" onClick={copy}>
                  <Icon name="copy" size={17} />
                  {area.copy}
                </button>
                {typeof navigator.share === 'function' && (
                  <button type="button" className="btn" onClick={share}>
                    <Icon name="share" size={17} />
                    {t.inviteShare}
                  </button>
                )}
              </div>
              <p role="status" className="sub" hidden={!notice}>
                {notice}
              </p>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const email = String(new FormData(e.currentTarget).get('email')).trim();
                  window.location.href =
                    'mailto:' +
                    encodeURIComponent(email).replace('%40', '@') +
                    '?subject=' +
                    encodeURIComponent(subject) +
                    '&body=' +
                    encodeURIComponent(subject + '\n\n' + url);
                }}
              >
                <label className="field">
                  {t.email}
                  <input type="email" name="email" autoComplete="off" required maxLength={254} />
                </label>
                <div className="actions">
                  <button type="button" className="btn" onClick={close}>
                    {area.close}
                  </button>
                  <button className="btn">
                    <Icon name="inbox" size={17} />
                    {t.inviteEmail}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <p>{t.inviteDraft}</p>
              <div className="actions">
                <button type="button" className="btn" onClick={close}>
                  {area.close}
                </button>
                <Link className="btn primary" href="/seite">
                  {area.publish}
                </Link>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
