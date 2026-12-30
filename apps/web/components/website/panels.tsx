import { useRef, useState } from 'react';
import {
  validSlug,
  type Website,
  type Block,
  type Kind,
  type WebPage,
  type Destination,
  type EditorState,
} from '@aera/core/website';
import { mediaPath } from '@/lib/images';
import { useArea } from '../area/area';
import { useLocale } from '../i18n';
import { editorLabels } from './social-editor-text';
import { removeEditorBlock } from './social-editor-model';
import { Icon, type IconName } from '../icons';
import { link, kinds, newBlock, presets, slugify, styles, uid } from './presets';
import { Choice, Field, ListLinks, Move, Panel, SortGrip, Tool, type Picker } from './fields';
import { FooterInspector } from './footer-inspector';

export function Templates({
  site,
  state,
  apply,
  save,
  load,
  remove,
  restart,
  social,
  configure,
}: {
  site: Website;
  state: EditorState;
  apply: (t: Website['type']) => void;
  save: (name: string) => void;
  load: (site: Website) => void;
  remove: (id: string) => void;
  restart: () => void;
  social: () => void;
  configure?: () => void;
}) {
  const t = editorLabels(useLocale());
  const [name, setName] = useState('');
  const socialHome = site.pages[0]?.blocks.some((b) => b.social && b.visible);
  const photo = site.pages[0]?.blocks.find((b) => b.kind === 'hero')?.img ?? state.images[0];
  return (
    <>
      <button className="btn primary" onClick={configure ?? social}>
        <Icon name="collections" size={18} />
        {configure ? t('configure') : t('profile')}
      </button>
      {configure && (
        <button className="btn small" onClick={social}>
          {t('variants')}
        </button>
      )}
      <div className="we-panel-title">
        <h3>Designvorlagen</h3>
        <span>{Object.keys(presets).length}</span>
      </div>
      <small>
        Ein Design ordnet die Startseite neu. Eigene Texte, Unterseiten und Links bleiben im Entwurf.
      </small>
      <div className="we-templates">
        {(Object.keys(presets) as (keyof typeof presets)[]).map((key) => {
          const p = presets[key],
            s = styles[p.style];
          return (
            <button key={key} aria-pressed={!socialHome && site.type === key} onClick={() => apply(key)}>
              <div className={'we-mini ' + p.arrange} style={{ background: s.bg, color: s.ink }}>
                <span>
                  <strong style={{ fontFamily: s.font === 'news' ? 'Georgia,serif' : undefined }}>
                    {site.brand || p.name}
                  </strong>
                  <i />
                  <i />
                  <b style={{ background: s.color }} />
                </span>
                {photo ? (
                  <img src={mediaPath(photo, 'thumbnail')} alt="" />
                ) : (
                  <em style={{ background: s.color }} />
                )}
              </div>
              <div>
                {p.name}
                {!socialHome && site.type === key && <Icon name="ok" size={14} />}
              </div>
            </button>
          );
        })}
      </div>
      <button className="btn small" onClick={() => apply('empty')}>
        {t('clear')}
      </button>
      <button className="btn small" disabled={state.templates.length >= 16} onClick={restart}>
        {t('restart')}
      </button>
      {state.templates.length >= 16 && <small>{t('freeSlot')}</small>}
      <Panel icon="bookmark" title={'Eigene Vorlagen (' + state.templates.length + ')'} open>
        {state.templates.map((t) => (
          <div className="we-row" key={t.id}>
            <button className="we-pick we-fill" onClick={() => load(t.site)}>
              {t.name}
            </button>
            <Tool icon="trash" title="Vorlage löschen" run={() => remove(t.id)} />
          </div>
        ))}
        <Field label="Name der Vorlage" max={64} value={name} on={setName} />
        <button
          className="btn small"
          disabled={!name.trim() || state.templates.length >= 16}
          onClick={() => {
            save(name);
            setName('');
          }}
        >
          Als Vorlage speichern
        </button>
      </Panel>
    </>
  );
}
const subpages: Record<string, Kind[]> = {
  'Leere Seite': [],
  'Über mich': ['bio', 'contact'],
  Portfolio: ['series', 'text'],
  Lesesaal: ['posts', 'links'],
  Community: ['forum', 'rooms'],
  Angebote: ['shop', 'courses', 'club'],
  Kontakt: ['contact', 'faq'],
};
type Structure = {
  site: Website;
  page: WebPage;
  update: (v: Partial<Website>) => void;
  change: (v: Partial<WebPage>) => void;
  select: (id: string) => void;
  picker: Picker;
};
export function Pages({ site, page, update, change, select, picker }: Structure) {
  const { data } = useArea();
  const [title, name] = useState('');
  const [kind, setKind] = useState('Leere Seite');
  const [slug, rename] = useState<string>();
  const path = slug ?? slugify(title);
  const allowed = (s: string, skip?: string) =>
    validSlug(s) && !site.pages.some((p) => p.id !== skip && p.slug === s);
  const canAdd = allowed(path) && !!title.trim() && site.pages.length < 32;
  const add = () => {
    const p = {
      name: title.trim(),
      slug: path,
      id: uid(),
      blocks: subpages[kind]!.map((k) => newBlock(k, data, picker.targets)),
    };
    update({
      pages: [...site.pages, p],
      nav: site.nav.length < 32 ? [...site.nav, link(p.name, 'page:' + p.id)] : site.nav,
    });
    name('');
    rename(undefined);
    select(p.id);
  };
  return (
    <>
      <h3>Deine Seiten</h3>
      {site.pages.map((p) => (
        <button key={p.id} className="we-pick" aria-pressed={p.id === page.id} onClick={() => select(p.id)}>
          <Icon name="page" size={17} />
          <span>
            {p.name}
            <small>/{p.slug}</small>
          </span>
        </button>
      ))}
      <Panel icon="settings" title="Seiteneinstellungen" open>
        <Field label="Seitenname" value={page.name} on={(name) => change({ name })} />
        {page.id !== 'home' && (
          <>
            <Rename
              key={page.id + page.slug}
              slug={page.slug}
              valid={(s) => allowed(s, page.id)}
              on={(slug) => change({ slug })}
            />
            <button
              className="btn small"
              onClick={() => {
                if (confirm('Seite «' + page.name + '» aus dem Entwurf löschen?')) {
                  const keep = (l: { target: string }) =>
                    l.target !== 'page:' + page.id && !l.target.startsWith('anchor:' + page.id + ':');
                  update({
                    pages: site.pages.filter((p) => p.id !== page.id),
                    nav: site.nav.filter(keep),
                    foot: site.foot.filter(keep),
                  });
                  select('home');
                }
              }}
            >
              Seite entfernen
            </button>
          </>
        )}
      </Panel>
      <Panel icon="plus" title="Unterseite erstellen" open>
        <Choice
          label="Aufbau"
          options={Object.fromEntries(Object.keys(subpages).map((s) => [s, s]))}
          value={kind}
          on={(v) => {
            setKind(v);
            if (!title || title === kind) name(v === 'Leere Seite' ? '' : v);
          }}
        />
        <Field label="Name" value={title} on={name} placeholder="Meine Projekte" />
        <Field label="Adresse" max={60} value={path} on={rename} placeholder="meine-projekte" />
        {path && !allowed(path) && (
          <small role="alert">Adresse ungültig, reserviert oder schon vergeben.</small>
        )}
        <button className="btn small" disabled={!canAdd} onClick={add}>
          + Unterseite erstellen
        </button>
      </Panel>
    </>
  );
}
function Rename({
  slug,
  valid,
  on,
}: {
  slug: string;
  valid: (s: string) => boolean;
  on: (s: string) => void;
}) {
  const [v, set] = useState(slug);
  return (
    <>
      <Field label="Adresse" value={v} on={set} max={60} />
      {slug !== v && (
        <>
          {!valid(v) && <small>Diese Adresse ist nicht verfügbar.</small>}
          <button className="btn small" disabled={!valid(v)} onClick={() => on(v)}>
            Adresse übernehmen
          </button>
        </>
      )}
    </>
  );
}

const hubs: Record<string, [string, IconName, string]> = {
  posts: ['Beiträge', 'posts', 'Beiträge, Sammlungen'],
  forum: ['Forum', 'comment', 'Foren und Diskussionen'],
  chat: ['Chat', 'chat', 'Räume'],
  shop: ['Shop', 'shop', 'Produkte'],
  courses: ['Kurse', 'education', 'Kursseiten'],
  club: ['Mitgliedschaft', 'memberships', 'Angebote'],
  links: ['Link-Seite', 'link', 'Kurzprofil'],
  message: ['Kontakt', 'inbox', 'Nachricht schreiben'],
};
export function LinkPanel({
  site,
  update,
  picker,
  add,
  show,
}: {
  site: Website;
  update: Structure['update'];
  picker: Picker;
  add: (b: Block) => void;
  show: (key: string) => void;
}) {
  const [where, setWhere] = useState('nav');
  const [group, setGroup] = useState('areas');
  const { data } = useArea();
  const insert = (d: Destination) => {
    if (where === 'button') {
      add({ ...newBlock('button', data, picker.targets), button: d.title, target: d.key });
      return;
    }
    if (where === 'section') {
      const k = d.key.split(':')[1]!;
      if (d.key.startsWith('hub:') && ['posts', 'forum', 'chat', 'shop', 'courses', 'club'].includes(k)) {
        add(newBlock(k === 'chat' ? 'rooms' : (k as Kind), data, picker.targets));
        return;
      }
      if (d.key.startsWith('post:')) {
        add({ ...newBlock('post', data, picker.targets), order: 'manual', chosen: [d.key] });
        return;
      }
      add({ ...newBlock('links', data, picker.targets), items: [link(d.title, d.key)] });
      return;
    }
    const key = where === 'nav' ? 'nav' : 'foot';
    if (site[key].length >= 32) return;
    update({ [key]: [...site[key], link(d.title, d.key)] });
    setGroup(key);
  };
  return (
    <>
      <div className="we-chips">
        {[
          ['areas', 'Bereiche'],
          ['nav', 'Menü · ' + site.nav.length],
          ['foot', 'Fuss · ' + site.foot.length],
        ].map(([k, t]) => (
          <button key={k} aria-pressed={k === group} onClick={() => setGroup(k!)}>
            {t}
          </button>
        ))}
      </div>
      {group === 'areas' ? (
        <>
          <h3>Ovateo verlinken</h3>
          <small>
            Öffne einen Bereich mit dem Auge. Mit dem Plus fügst du ihn an der gewählten Stelle ein.
          </small>
          <Choice
            label="Hinzufügen als"
            value={where}
            on={setWhere}
            options={{
              nav: 'Menülink',
              foot: 'Link in der Fusszeile',
              button: 'Button auf dieser Seite',
              section: 'Abschnitt auf dieser Seite',
            }}
          />
          <button className="btn small primary" onClick={() => picker.pick(insert)}>
            <Icon name="link" size={16} />
            Einzelnes Ziel auswählen
          </button>
          <div className="we-areas">
            {Object.entries(hubs).map(([id, [name, icon, hint]]) => {
              const key = 'hub:' + id;
              const d = picker.targets.find((d) => d.key === key);
              return (
                <div className="we-row" key={key}>
                  <Icon name={icon} size={18} />
                  <div className="we-fill">
                    <strong>{name}</strong>
                    <small>{d ? hint : 'Noch nicht eingerichtet'}</small>
                  </div>
                  {d ? (
                    <>
                      <Tool icon="eye" title={name + ' ansehen'} run={() => show(key)} />
                      <Tool icon="plus" title={name + ' hinzufügen'} run={() => insert(d)} />
                    </>
                  ) : (
                    <a
                      title="Im Studio einrichten"
                      href={id === 'forum' || id === 'chat' ? '/studio/' + id : '/studio/erweiterungen'}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Icon name="settings" size={17} />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
          <small>
            Bei einer Verlinkung gelten die Zugriffsregeln des Originals. Neue Inhalte erscheinen automatisch
            in den entsprechenden Abschnitten.
          </small>
        </>
      ) : (
        <>
          {group === 'foot' && <FooterInspector site={site} update={update} open />}
          <h3>{group === 'nav' ? 'Hauptmenü' : 'Links in der Fusszeile'}</h3>
          {group === 'nav' ? (
            <ListLinks picker={picker} list={site.nav} on={(nav) => update({ nav })} />
          ) : (
            <ListLinks picker={picker} list={site.foot} on={(foot) => update({ foot })} />
          )}
        </>
      )}
    </>
  );
}
const sectionIcons: Record<Kind, IconName> = {
  posts: 'posts',
  post: 'file',
  forum: 'comment',
  rooms: 'chat',
  live: 'stream_tools',
  courses: 'education',
  shop: 'shop',
  club: 'memberships',
  wishlist: 'gift',
  football: 'library',
  links: 'link',
  button: 'target',
  quote: 'quote',
  hero: 'picture',
  series: 'collections',
  bio: 'person',
  contact: 'inbox',
  text: 'text',
  events: 'calendar',
  faq: 'help',
};

function SectionLabel({ block: b }: { block: Block }) {
  const t = editorLabels(useLocale());
  const name = b.social ? t('profile') : kinds[b.kind];
  const title = b.kind === 'faq' && b.title === 'Fragen & Antworten' ? name : b.title || name;
  const details = [];
  if (!b.visible) details.push('Ausgeblendet');
  else if (b.kind === 'post') {
    details.push(
      {
        new: 'Neuester Beitrag',
        popular: 'Beliebtester Beitrag',
        discussed: 'Meistkommentierter Beitrag',
        reverse: 'Ältester Beitrag',
        manual: 'Fest ausgewählt',
      }[b.order ?? 'new'],
    );
  } else if (title !== name) details.push(name);
  else if (b.view)
    details.push({ slider: 'Slider', grid: 'Raster', list: 'Liste', card: 'Grosse Karten' }[b.view]);
  if (b.level) details.push('Geschützt');
  return (
    <span>
      <strong>{title}</strong>
      {details.length > 0 && <small>{details.join(' · ')}</small>}
    </span>
  );
}

export function StructurePanel({
  page,
  change,
  add,
  edit,
  site,
  update,
}: {
  page: WebPage;
  change: Structure['change'];
  add: (k: Kind) => void;
  edit: (id: string) => void;
  site: Website;
  update: Structure['update'];
}) {
  const library = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const results = (Object.keys(kinds) as Kind[]).filter((k) =>
    kinds[k].toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <>
      <div className="we-panel-title">
        <h3>{page.name}</h3>
        <span>{page.blocks.length}</span>
        <button
          className="btn small"
          onClick={() => {
            library.current?.focus({ preventScroll: true });
            library.current?.scrollIntoView({ block: 'start' });
          }}
        >
          <Icon name="plus" size={15} /> Hinzufügen
        </button>
      </div>
      <div className="we-section-list" data-sortable>
        {page.blocks.map((b, i) => (
          <div
            className="we-row we-section"
            key={b.id}
            data-hidden={!b.visible || undefined}
            data-sort-item={i}
          >
            <SortGrip list={page.blocks} i={i} on={(blocks) => change({ blocks })} />
            <button className="we-fill" onClick={() => edit(b.id)}>
              <Icon name={sectionIcons[b.kind]} size={16} />
              <SectionLabel block={b} />
            </button>
            <Tool
              icon="eye"
              title={b.visible ? 'Ausblenden' : 'Einblenden'}
              pressed={b.visible}
              run={() =>
                change({ blocks: page.blocks.map((v) => (v === b ? { ...b, visible: !b.visible } : v)) })
              }
            />
            <Move
              list={page.blocks}
              i={i}
              on={(blocks) => change({ blocks })}
              remove={() => update(removeEditorBlock(site, page, b))}
            />
          </div>
        ))}
      </div>
      <h3>Abschnitt hinzufügen</h3>
      <label className="we-find">
        <Icon name="search" size={16} />
        <input
          type="search"
          ref={library}
          aria-label="Abschnitt suchen"
          placeholder="Abschnitt suchen"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="we-add">
        {results.map((k) => (
          <button key={k} disabled={page.blocks.length >= 64} onClick={() => add(k)}>
            <Icon name={sectionIcons[k]} size={16} />
            {kinds[k]}
          </button>
        ))}
      </div>
      {!results.length && <small>Kein passender Abschnitt gefunden.</small>}
    </>
  );
}
