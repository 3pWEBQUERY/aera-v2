'use client';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { matches } from '@/lib/search';
import { useArea } from '../area/area';
import { BetaBadge } from '../beta-badge';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import {
  Flyout,
  NavLink,
  NavParts,
  useSidebar,
  type Accordion,
  type NavItem,
  type NavPart,
} from '../sidebar';

type Group = Extract<NavPart, { items: NavItem[] }>;
const LIMIT = 3;
const empty = () => '';
const updates = 'ovateo:studio-favorites';
const memory = new Map<string, string>();

function subscribe(update: () => void) {
  window.addEventListener('storage', update);
  window.addEventListener(updates, update);
  return () => {
    window.removeEventListener('storage', update);
    window.removeEventListener(updates, update);
  };
}

/** Nur Schlüssel speichern. Ziele und Rechte kommen bei jedem Aufruf aus dem aktuellen Menü. */
function useFavorites(groups: Group[]) {
  const { user, creator } = useArea().data;
  const scope = `ovateo:studio-favorites:${user.id}:${creator.id}`;
  const value = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return memory.get(scope) ?? localStorage.getItem(scope) ?? '';
      } catch {
        return memory.get(scope) ?? '';
      }
    },
    empty,
  );
  const allowed = groups.flatMap((group) => group.items);
  const favorites = [...new Set(value.split('.'))]
    .flatMap((key) => allowed.find((item) => item.key === key) ?? [])
    .slice(0, LIMIT);
  function save(selected: NavItem[]) {
    const next = selected.map((item) => item.key).join('.');
    try {
      localStorage.setItem(scope, next);
      memory.delete(scope);
    } catch {
      // Im privaten Modus bleibt die Auswahl für die aktuelle Sitzung erhalten.
      memory.set(scope, next);
    }
    window.dispatchEvent(new Event(updates));
  }
  return { favorites, save };
}

function FavoritePicker({
  groups,
  initial,
  save,
  close,
}: {
  groups: Group[];
  initial: NavItem[];
  save: (picks: NavItem[]) => void;
  close: () => void;
}) {
  const { studio: t, area, find } = useMessages();
  const [selected, setSelected] = useState(initial);
  const [query, setQuery] = useState('');
  const visible = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !query.trim() || matches(query, group.name, item.name)),
    }))
    .filter((group) => group.items.length);
  const remove = (item: NavItem) => setSelected(selected.filter((pick) => pick.key !== item.key));
  return (
    <Dialog title={t.editFavorites} onClose={close}>
      <div className="studio-picker">
        <div className="studio-pick-hint">
          <p>{t.favoritesHint}</p>
          <span role="status">
            {selected.length} / {LIMIT}
          </span>
        </div>
        {selected.length > 0 && (
          <div className="studio-picks">
            {selected.map((item) => (
              <button
                type="button"
                key={item.key}
                aria-label={area.remove(item.name)}
                onClick={() => remove(item)}
              >
                {item.name}
                <Icon name="close" size={14} />
              </button>
            ))}
          </div>
        )}
        <label className="studio-pick-search">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={find.open}
            placeholder={find.placeholder}
          />
        </label>
        <div className="studio-pick-list" key={query}>
          {!visible.length && <p className="sub">{find.none(query)}</p>}
          {visible.map((group) => (
            <div role="group" key={group.key} aria-label={group.name}>
              <strong>{group.name}</strong>
              {group.items.map((item) => {
                const checked = selected.some(({ key }) => key === item.key);
                return (
                  <label key={item.key}>
                    <Icon name={item.icon} size={18} />
                    {item.name}
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && selected.length >= LIMIT}
                      onChange={() => (checked ? remove(item) : setSelected([...selected, item]))}
                    />
                  </label>
                );
              })}
            </div>
          ))}
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={close}>
            {area.cancel}
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              save(selected);
              close();
            }}
          >
            {area.save}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export function StudioNavigation({
  view,
  quick,
  docked,
  groups,
  search,
  mobile = false,
}: {
  view: string;
  quick: NavItem[];
  docked: string[];
  groups: Group[];
  search: React.ReactNode;
  mobile?: boolean;
}) {
  const { studio: t } = useMessages();
  const { data } = useArea();
  const { state, change } = useSidebar();
  const rail = !mobile && state.rail;
  const [editing, setEditing] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const { favorites, save } = useFavorites(groups);
  // Bis zur eigenen Auswahl liegen die wichtigsten Ziele wie im mobilen Dock einen Klick entfernt.
  const defaults =
    !mobile && !data.user.team && !favorites.length
      ? groups.flatMap((group) => group.items).filter((item) => item.key === 'posts' || item.key === 'offers')
      : [];
  const pinned = (key: string) =>
    favorites.some((item) => item.key === key) ||
    defaults.some((item) => item.key === key) ||
    (mobile && docked.includes(key));
  const remaining = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !pinned(item.key)),
    }))
    .filter((group) => group.items.length);
  // Alte Cookies konnten mehrere Kategorien zugleich öffnen.
  const categories = remaining.filter((group) => group.items.length > 1);
  const current = categories.find((group) => group.items.some((item) => item.key === view));
  const remembered = categories.find((group) => state.groups[group.key])?.key;
  // Bei einem Seitenwechsel (z. B. über die Suche) hat das neue Ziel Vorrang.
  // Danach kann man andere Kategorien öffnen oder alle bewusst schliessen.
  const open =
    current && !browsing && (remembered || state.groups[current.key] !== false) ? current.key : remembered;
  const accordion: Accordion = {
    open,
    toggle(key) {
      setBrowsing(true);
      const next = { ...state.groups };
      for (const group of groups) next[group.key] = group.key === key && open !== key;
      change({ ...state, groups: next });
    },
  };
  function parts(bottom: boolean) {
    return remaining
      .filter((group) => (group.key === 'manage') === bottom)
      .flatMap((group): NavPart[] => (group.items.length === 1 ? group.items : [group]));
  }
  const editButton = (
    <button
      type="button"
      className="nav-item studio-favorites-edit"
      aria-haspopup="dialog"
      aria-label={t.editFavorites}
      data-tip={t.editFavorites}
      onClick={() => setEditing(true)}
    >
      <Icon name="star" />
      <span className="nav-name">{t.favorites}</span>
      {!rail && <Icon name={favorites.length ? 'edit' : 'plus'} size={16} />}
    </button>
  );
  const shortcuts = favorites.map((item) => <NavLink key={item.key} item={item} view={view} />);
  return (
    <>
      <div className="studio-browse">
        <div className="studio-quick" role="group" aria-label={t.quickAccess}>
          {search}
          {[...quick, ...defaults].map((item) => (
            <NavLink key={item.key} item={item} view={view} />
          ))}
          {groups.length > 0 && (
            <div className="studio-favorites" role="group" aria-label={t.favorites}>
              {rail && favorites.length ? (
                <Flyout name={t.favorites} icon="star" count={favorites.length + 1} here={pinned(view)}>
                  {favorites.map((item) => (
                    <Link
                      key={item.key}
                      href={item.href}
                      aria-current={item.key === view ? 'page' : undefined}
                    >
                      {item.name}
                      {item.beta && <BetaBadge decorative />}
                    </Link>
                  ))}
                  <button type="button" aria-haspopup="dialog" onClick={() => setEditing(true)}>
                    <Icon name="edit" size={16} />
                    {t.editFavorites}
                  </button>
                </Flyout>
              ) : (
                <>
                  {editButton}
                  {shortcuts}
                </>
              )}
            </div>
          )}
        </div>
        <div className="studio-sections">
          <NavParts parts={parts(false)} view={view} rail={rail} accordion={accordion} />
        </div>
      </div>
      <div className="studio-bottom">
        <NavParts parts={parts(true)} view={view} rail={rail} accordion={accordion} />
        <NavLink
          item={{ key: 'help-center', icon: 'help', name: t.helpCenter, href: data.helpUrl }}
          view={view}
        />
      </div>
      {editing && (
        <FavoritePicker groups={groups} initial={favorites} save={save} close={() => setEditing(false)} />
      )}
    </>
  );
}
