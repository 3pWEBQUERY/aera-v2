'use client';
import {
  ANSWER_MAX,
  EMAIL,
  MESSAGE_MAX,
  type LinkContent,
  type LinkRequestInput,
} from '@aera/core/link-page';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { Dialog } from './dialog';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { SocialIcon } from './social-icons';
import { useAction } from './use-action';

export type GuestError = 'name' | 'email' | 'message';
/** Was in einem Formular für Besucher fehlt oder nicht stimmt. Name und E-Mail braucht es immer. */
export function guestErrors(data: FormData, required: 'message'[] = []): GuestError[] {
  const text = (name: string) => String(data.get(name) ?? '').trim();
  return (['name', 'email', ...required] as const).filter((name) =>
    name === 'email' ? !EMAIL.test(text(name)) : !text(name),
  );
}

export function GuestField({
  id: form,
  wrong,
  name,
  label,
  lines,
  maxLength = 120,
  ...input
}: {
  id: string;
  wrong: GuestError[];
  name: string;
  label: string;
  /** Mehrzeilig, mit so vielen Zeilen. */
  lines?: number;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, 'maxLength' | 'type' | 'autoComplete' | 'autoFocus'>) {
  const { formMissing } = useMessages().linkSite;
  // Die Meldung verschwindet beim Tippen, bis zum nächsten Absenden.
  const [edited, setEdited] = useState<GuestError[]>();
  const problem = edited === wrong ? undefined : wrong.find((key) => key === name);
  const id = `${form}-${name}`;
  const shared = {
    id,
    name,
    maxLength,
    onInput: () => setEdited(wrong),
    'aria-invalid': Boolean(problem),
    'aria-describedby': problem && `${id}-error`,
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {lines ? <textarea {...shared} rows={lines} /> : <input {...input} {...shared} />}
      {problem && (
        <p className="err" id={`${id}-error`} role="alert">
          {formMissing[problem]}
        </p>
      )}
    </div>
  );
}

/** Für Menschen unsichtbar; wer es ausfüllt, ist ein Programm. */
export const Trap = () => (
  <input className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
);

/** Kontaktformular im Dialog. Die Anfrage geht ins Studio des Creators und per E-Mail an ihn. */
export function ContactForm({
  id,
  creator,
  title,
  note,
  ask_phone,
  no_message,
  items = [],
  preview,
}: LinkContent<'form'> & { id: string; creator: string; preview?: boolean }) {
  const messages = useMessages();
  const t = messages.linkSite;
  const field = useId();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [wrong, setWrong] = useState<GuestError[]>([]);
  const { run, pending, error } = useAction();

  async function send(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const missing = guestErrors(data, no_message ? [] : ['message']);
    setWrong(missing);
    if (missing[0]) return form.querySelector<HTMLElement>(`[name=${missing[0]}]`)?.focus();
    await run('send', async () => {
      await api('POST', `/link-blocks/${id}/requests`, {
        name: text('name'),
        email: text('email'),
        ...(ask_phone && text('phone') && { phone: text('phone') }),
        ...(!no_message && { message: text('message') }),
        answers: items.map((_, i) => text(`answer-${i}`)),
        website: text('website'),
      } satisfies LinkRequestInput);
      setSent(true);
    });
  }
  const guest = { id: field, wrong };
  return (
    <>
      <button
        type="button"
        className="link-row"
        aria-haspopup="dialog"
        data-counts
        onClick={() => {
          if (preview) return;
          setSent(false);
          setOpen(true);
        }}
      >
        <span className="link-pic">
          <SocialIcon network="email" />
        </span>
        <span>
          <strong>{title}</strong>
          {note && <small>{note}</small>}
        </span>
        <Icon name="right" size={16} />
      </button>
      {open && (
        <Dialog title={sent ? t.formSent : title} onClose={() => setOpen(false)}>
          {sent ? (
            <>
              <p role="status">{t.formSentText(creator)}</p>
              <div className="actions">
                <button type="button" className="btn primary" autoFocus onClick={() => setOpen(false)}>
                  {t.close}
                </button>
              </div>
            </>
          ) : (
            <form
              className="stack"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void send(event.currentTarget);
              }}
            >
              <GuestField {...guest} name="name" label={t.formName} autoComplete="name" autoFocus />
              <GuestField
                {...guest}
                name="email"
                label={t.networks.email}
                type="email"
                autoComplete="email"
                maxLength={200}
              />
              {ask_phone && (
                <GuestField
                  {...guest}
                  name="phone"
                  label={t.formPhone}
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                />
              )}
              {items.map(({ question }, i) => (
                <GuestField
                  key={i}
                  {...guest}
                  name={`answer-${i}`}
                  label={t.formOptional(question)}
                  maxLength={ANSWER_MAX}
                />
              ))}
              {!no_message && (
                <GuestField
                  {...guest}
                  name="message"
                  label={t.formMessage}
                  maxLength={MESSAGE_MAX}
                  lines={5}
                />
              )}
              <Trap />
              <p className="sub">{t.formPrivacy(creator)}</p>
              <p className="err" role="alert">
                {error}
              </p>
              <div className="actions">
                <button type="button" className="btn" onClick={() => setOpen(false)}>
                  {messages.area.cancel}
                </button>
                <button className="btn primary" aria-disabled={pending !== null}>
                  {t.formSend}
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
