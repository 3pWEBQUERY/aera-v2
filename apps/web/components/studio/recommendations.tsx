'use client';
import { CREDIT_MAX, CREDIT_MIN, RECOMMENDATION_NOTE_MAX, type RewardKind } from '@aera/core/growth';
import { useId, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { hostOf, imagePath } from '@/lib/images';
import { parsePrice, priceText } from '@/lib/money';
import type { FanReferralProgram, Recommendation } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { initials } from '../creator-page';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';
import { Toggle } from './toggle';

const REWARDS: RewardKind[] = ['free_month', 'credit'];

/** Was Fans für Empfehlungen bekommen (W-4). */
function FanProgram({ program }: { program: FanReferralProgram }) {
  const { area, recommend: t } = useMessages();
  const { say } = useArea();
  const id = useId();
  const [enabled, setEnabled] = useState(program.enabled);
  const [kind, setKind] = useState(program.reward_kind);
  const [amount, setAmount] = useState(priceText(program.credit?.amount_minor ?? 500));
  const [wrong, setWrong] = useState(false);
  const { run, pending, error } = useAction();
  const currency = program.credit?.currency ?? program.currency;
  const save = () => {
    const minor = parsePrice(amount);
    const bad = kind === 'credit' && (minor === null || minor < CREDIT_MIN || minor > CREDIT_MAX);
    setWrong(bad);
    if (bad) return document.getElementById(`${id}-amount`)?.focus();
    void run('save', async () => {
      await api('PUT', '/fan-referral-program', {
        enabled,
        reward_kind: kind,
        ...(kind === 'credit' && { credit_minor: minor }),
      });
      say(area.saved);
    });
  };
  return (
    <section className="panel" aria-labelledby={id}>
      <header>
        <h2 id={id}>{t.fans}</h2>
        <p className="sub">{t.fansText}</p>
      </header>
      <form
        className="inner"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Toggle title={t.on} text={t.onText} checked={enabled} onChange={setEnabled} />
        {enabled && (
          <>
            <fieldset className="field reward-kinds">
              <legend>{t.reward}</legend>
              {REWARDS.map((option) => (
                <label className="check" key={option}>
                  <input
                    type="radio"
                    name={`${id}-kind`}
                    checked={kind === option}
                    onChange={() => setKind(option)}
                  />
                  <span>
                    <strong>{option === 'credit' ? t.credit : t.freeMonth}</strong>
                    <small>{option === 'credit' ? t.creditText : t.freeMonthText}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            {kind === 'credit' && (
              <div className="field short-field">
                <label htmlFor={`${id}-amount`}>{t.amount(currency)}</label>
                <input
                  id={`${id}-amount`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  aria-invalid={wrong}
                  aria-describedby={`${id}-hint ${id}-error`}
                  onChange={({ target }) => {
                    setAmount(target.value);
                    setWrong(false);
                  }}
                />
                <p className="sub" id={`${id}-hint`}>
                  {t.amountHint(currency)}
                </p>
                <p className="err" id={`${id}-error`}>
                  {wrong && t.amountWrong}
                </p>
              </div>
            )}
            <p className="sub">{t.terms}</p>
          </>
        )}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions start">
          <button className="btn primary" aria-disabled={pending !== null}>
            {area.save}
          </button>
          {(program.waiting_count > 0 || program.rewarded_count > 0) && (
            <span className="sub">
              {[
                program.rewarded_count > 0 && t.rewarded(program.rewarded_count),
                program.waiting_count > 0 && t.waiting(program.waiting_count),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

/** Anfragen, zusagen oder den eigenen Satz ändern. */
type NoteTask = { kind: 'ask' } | { kind: 'accept' | 'edit'; item: Recommendation };
type Task = NoteTask | { kind: 'end'; item: Recommendation };

function NoteDialog({
  task,
  onDone,
  onClose,
}: {
  task: NoteTask;
  onDone: (item: Recommendation) => void;
  onClose: () => void;
}) {
  const { area, recommend: t } = useMessages();
  const id = useId();
  const [wrong, setWrong] = useState('');
  const { run, pending, error } = useAction();
  const item = task.kind === 'ask' ? null : task.item;
  const name = item?.partner.name ?? '';
  const [title, action] = {
    ask: [t.ask, t.send],
    accept: [t.acceptTitle(name), t.accept],
    edit: [t.editNote(name), area.save],
  }[task.kind];
  return (
    <Dialog title={title!} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const address = String(form.get('address') ?? '').trim();
          const note = String(form.get('note') ?? '').trim() || null;
          const show = (code: string) => {
            setWrong(t.addressErrors[code] ?? t.addressErrors.not_found!);
            document.getElementById(`${id}-address`)?.focus();
          };
          if (!item && !address) return show('required');
          void run('send', async () => {
            try {
              onDone(
                await (task.kind === 'ask'
                  ? api<Recommendation>('POST', '/recommendations', { address, note })
                  : task.kind === 'accept'
                    ? api<Recommendation>('POST', `/recommendations/${item!.id}/accept`, { note })
                    : api<Recommendation>('PATCH', `/recommendations/${item!.id}`, { note })),
              );
            } catch (err) {
              if (!(err instanceof ApiError) || !err.fields.address) throw err;
              show(err.fields.address);
            }
          });
        }}
      >
        {task.kind === 'accept' && <p>{t.acceptText(name)}</p>}
        {!item && (
          <div className="field">
            <label htmlFor={`${id}-address`}>{t.address}</label>
            <input
              id={`${id}-address`}
              name="address"
              maxLength={200}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(wrong)}
              aria-describedby={`${id}-hint ${id}-error`}
              onChange={() => setWrong('')}
            />
            <p className="sub" id={`${id}-hint`}>
              {t.addressHint}
            </p>
            <p className="err" id={`${id}-error`}>
              {wrong}
            </p>
          </div>
        )}
        <div className="field">
          <label htmlFor={`${id}-note`}>{t.note}</label>
          <textarea
            id={`${id}-note`}
            name="note"
            rows={3}
            maxLength={RECOMMENDATION_NOTE_MAX}
            defaultValue={item?.note ?? ''}
            aria-describedby={`${id}-note-hint`}
          />
          <p className="sub" id={`${id}-note-hint`}>
            {t.noteHint}
          </p>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {action}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Empfehlungen: Fans werben Fans (W-4), Creator empfehlen sich gegenseitig (W-5). */
export function Recommendations({
  program,
  first,
}: {
  program: FanReferralProgram;
  first: Recommendation[];
}) {
  const { area, recommend: t } = useMessages();
  const { say, data } = useArea();
  const [items, setItems] = useState(first);
  const [task, setTask] = useState<Task | null>(null);
  const { run, pending, error } = useAction();
  const online = data.creator.status === 'published';
  const drop = (item: Recommendation, done: string) =>
    run('drop', async () => {
      try {
        await api('DELETE', `/recommendations/${item.id}`);
        setItems((list) => list.filter((other) => other.id !== item.id));
        say(done);
      } finally {
        setTask(null);
      }
    });
  const stateOf = ({ status, direction }: Recommendation) =>
    t.status[status === 'active' ? 'active' : direction];
  return (
    <Shell view="recommend">
      <FanProgram program={program} />
      <section className="panel" aria-labelledby="recommend-creators">
        <header className="between ask-head">
          <div>
            <h2 id="recommend-creators">{t.creators}</h2>
            <p className="sub">{t.creatorsText}</p>
          </div>
          {online && (
            <button type="button" className="btn" onClick={() => setTask({ kind: 'ask' })}>
              <Icon name="plus" size={18} />
              {t.ask}
            </button>
          )}
        </header>
        {items.length ? (
          <ul>
            {items.map((item) => {
              const { partner } = item;
              return (
                <li className="post-row refer-row" key={item.id}>
                  <span className="face" aria-hidden="true">
                    {partner.avatar ? <img src={imagePath(partner.avatar)} alt="" /> : initials(partner.name)}
                  </span>
                  <span className="post-info">
                    <strong>
                      <a href={partner.url} target="_blank" rel="noopener">
                        {partner.name}
                      </a>
                    </strong>
                    <small>
                      {stateOf(item)} · {hostOf(partner.url)}
                    </small>
                    {item.partner_note && <small>{t.says(item.partner_note)}</small>}
                    {item.note && <small>{t.yours(item.note)}</small>}
                  </span>
                  <span className="refer-actions">
                    {item.status === 'pending' && item.direction === 'received' ? (
                      <>
                        <button
                          type="button"
                          className="btn small"
                          aria-label={`${t.decline}: ${partner.name}`}
                          aria-disabled={pending !== null}
                          onClick={() => void drop(item, t.declined)}
                        >
                          {t.decline}
                        </button>
                        <button
                          type="button"
                          className="btn small primary"
                          aria-label={`${t.accept}: ${partner.name}`}
                          onClick={() => setTask({ kind: 'accept', item })}
                        >
                          {t.accept}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={t.editNote(partner.name)}
                          onClick={() => setTask({ kind: 'edit', item })}
                        >
                          <Icon name="edit" size={18} />
                        </button>
                        <button
                          type="button"
                          className="btn small"
                          aria-label={`${item.status === 'active' ? t.end : t.withdraw}: ${partner.name}`}
                          aria-disabled={pending !== null}
                          onClick={() =>
                            item.status === 'active'
                              ? setTask({ kind: 'end', item })
                              : void drop(item, t.withdrawn)
                          }
                        >
                          {item.status === 'active' ? t.end : t.withdraw}
                        </button>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="nothing">
            <p>{online ? t.none : t.unpublished}</p>
          </div>
        )}
      </section>
      <p className="err" role="alert">
        {error}
      </p>
      {task && task.kind !== 'end' && (
        <NoteDialog
          task={task}
          onClose={() => setTask(null)}
          onDone={(item) => {
            setItems((list) =>
              list.some((other) => other.id === item.id)
                ? list.map((other) => (other.id === item.id ? item : other))
                : [item, ...list],
            );
            say({ ask: t.asked, accept: t.accepted, edit: area.saved }[task.kind]);
            setTask(null);
          }}
        />
      )}
      {task?.kind === 'end' && (
        <Confirm
          title={t.endTitle(task.item.partner.name)}
          text={t.endText}
          action={t.end}
          pending={pending !== null}
          onClose={() => setTask(null)}
          onConfirm={() => void drop(task.item, t.ended)}
        />
      )}
    </Shell>
  );
}
