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
import { ExportLink, Face, MemberTag, useDay } from './member-parts';
import { Shell } from './shell';

const MONTHS = [3, 6, 12, 24];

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
  // Der eigene Wert bleibt wählbar, auch wenn er nur aus der Adresse kommt.
  const months = [...new Set([...MONTHS, ...(filter.min_months ? [filter.min_months] : [])])];
  return (
    <Shell view="people" actions={<ExportLink />}>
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
            <select
              aria-label={t.tier}
              value={filter.tier_id ?? ''}
              onChange={({ target }) => pick({ tier_id: target.value || undefined })}
            >
              <option value="">{t.allTiers}</option>
              {data.tiers.map((tier) => (
                <option key={tier.id} value={tier.id}>
                  {tier.name}
                </option>
              ))}
            </select>
            <select
              aria-label={t.months}
              value={filter.min_months ?? ''}
              onChange={({ target }) => pick({ min_months: Number(target.value) || undefined })}
            >
              <option value="">{t.anyMonths}</option>
              {months
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {t.fromMonth(n)}
                  </option>
                ))}
            </select>
            <select
              aria-label={t.activity}
              value={filter.at_risk ? 'fading' : ''}
              onChange={({ target }) => pick({ at_risk: target.value ? true : undefined })}
            >
              <option value="">{t.anyActivity}</option>
              <option value="fading">{t.fading}</option>
            </select>
            {filtered && !current && (
              <button type="button" className="btn small" onClick={() => setNaming('new')}>
                {t.segmentSave}
              </button>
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
        <Face name={member.name} />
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
