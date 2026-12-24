'use client';
import Form from 'next/form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { postDate } from '@/lib/post-time';
import type { AdminUser, AdminUserDetail, User } from '@/lib/types';
import { initials } from '../creator-page';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Toggle } from '../studio/toggle';
import { useAction } from '../use-action';
import { AdminShell, Pager } from './shell';

const PATH = '/admin/konten';
const TABS = {
  all: PATH,
  creator: `${PATH}?gruppe=creator`,
  member: `${PATH}?gruppe=mitglieder`,
  guest: `${PATH}?gruppe=gaeste`,
  team: `${PATH}?gruppe=team`,
  suspended: `${PATH}?gruppe=gesperrt`,
};
export type AccountTab = keyof typeof TABS;

/** Alle Konten, die neusten zuerst (A-12). */
export function Accounts({
  user,
  items,
  next_cursor,
  total,
  tab,
  query,
  paged,
}: {
  user: User;
  items: AdminUser[];
  next_cursor: string | null;
  total: number;
  tab: AccountTab;
  query: string;
  paged: boolean;
}) {
  const { admin, accounts: t } = useMessages();
  const locale = useLocale();
  const [creating, setCreating] = useState(false);
  return (
    <AdminShell
      user={user}
      view="accounts"
      action={
        <button type="button" className="btn primary" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} />
          {t.create}
        </button>
      }
    >
      <section className="panel" aria-label={admin.accounts}>
        <div className="topline">
          <nav className="segments scroll" aria-label={t.group}>
            {(Object.keys(TABS) as AccountTab[]).map((key) => (
              <Link key={key} href={TABS[key]} aria-current={key === tab ? 'page' : undefined}>
                {t.tabs[key]}
              </Link>
            ))}
          </nav>
          <Form action={PATH} role="search" className="search" key={query}>
            <input
              type="search"
              name="suche"
              aria-label={t.search}
              placeholder={t.search}
              maxLength={100}
              defaultValue={query}
            />
            <button className="icon-btn" aria-label={admin.searchAction}>
              <Icon name="search" size={18} />
            </button>
          </Form>
        </div>
        {items.length ? (
          <>
            <p className="sub count">{t.total(total)}</p>
            <ul>
              {items.map((item) => (
                <li key={item.id} className="post-row">
                  <Link className="post-open" href={`${PATH}/${item.id}`}>
                    <AccountFace account={item} />
                    <span className="post-info">
                      <strong>{item.display_name ?? item.email}</strong>
                      {item.display_name && <small>{item.email}</small>}
                      <small>
                        {item.creator ? t.pageOf(item.creator.handle) : item.is_guest ? t.guest : t.member},{' '}
                        {t.since(postDate(item.created_at, user.time_zone, locale))}
                      </small>
                    </span>
                  </Link>
                  <AccountTags account={item} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="nothing">{query ? t.notFound : t.none[tab]}</p>
        )}
      </section>
      <Pager
        path={query ? `${PATH}?suche=${encodeURIComponent(query)}` : TABS[tab]}
        next={next_cursor}
        paged={paged}
      />
      {creating && <Create onClose={() => setCreating(false)} />}
    </AdminShell>
  );
}

/** Bild der Seite, sonst die Anfangsbuchstaben: Ein eigenes Bild haben nur Creator. */
export const AccountFace = ({ account }: { account: AdminUser }) => (
  <span className="face" aria-hidden="true">
    {account.avatar ? (
      <img src={imagePath(account.avatar)} alt="" loading="lazy" />
    ) : (
      initials(account.display_name ?? account.creator?.name ?? account.email)
    )}
  </span>
);

/** Nur, was vom Normalfall abweicht. */
export function AccountTags({ account }: { account: AdminUser }) {
  const { admin, accounts: t } = useMessages();
  return (
    <span className="tags">
      {account.role && <span className="tag plan">{admin.role[account.role]}</span>}
      {account.status === 'suspended' && <span className="tag warn">{admin.accountStatus.suspended}</span>}
      {account.deletion && <span className="tag warn">{t.deleting}</span>}
    </span>
  );
}

/** Legt ein Konto an. Ein Passwort gibt es nicht: Angemeldet wird mit einem Link an die Adresse. */
function Create({ onClose }: { onClose: () => void }) {
  const { admin, accounts: t } = useMessages();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [locale, setLocale] = useState<'de' | 'en'>('de');
  const [notify, setNotify] = useState(true);
  const [wrong, setWrong] = useState(false);
  return (
    <Dialog title={t.create} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.querySelector('input')!;
          const reject = () => {
            setWrong(true);
            input.focus();
          };
          if (!email.trim() || !input.validity.valid) return reject();
          void run('create', async () => {
            try {
              const body = { email, display_name: name.trim() || undefined, locale, notify };
              const { user } = await api<AdminUserDetail>('POST', '/admin/users', body);
              router.push(`${PATH}/${user.id}`);
            } catch (err) {
              if (!(err instanceof ApiError && err.fields.email)) throw err;
              reject();
            }
          });
        }}
      >
        <p>{t.createText}</p>
        <div className="field">
          <label htmlFor="new-email">{admin.email}</label>
          <input
            id="new-email"
            type="email"
            maxLength={254}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={email}
            onChange={({ target }) => {
              setEmail(target.value);
              setWrong(false);
            }}
            aria-invalid={wrong}
            aria-describedby="new-email-error"
          />
          <p className="err" id="new-email-error" role="alert">
            {wrong && t.emailWrong}
          </p>
        </div>
        <div className="field">
          <label htmlFor="new-name">{t.name}</label>
          <input
            id="new-name"
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={({ target }) => setName(target.value)}
            aria-describedby="new-name-hint"
          />
          <p className="sub" id="new-name-hint">
            {t.nameHint}
          </p>
        </div>
        <div className="field">
          <label htmlFor="new-locale">{t.language}</label>
          <select
            id="new-locale"
            value={locale}
            onChange={({ target }) => setLocale(target.value as 'de' | 'en')}
          >
            <option value="de">{t.languages.de}</option>
            <option value="en">{t.languages.en}</option>
          </select>
        </div>
        <Toggle title={t.notify} text={t.notifyText} checked={notify} onChange={setNotify} />
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {admin.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.createAction}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
