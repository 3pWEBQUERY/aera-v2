import { useState } from 'react';
import { socialTabs, type Block, type Destination, type SocialProfile } from '@aera/core/website';
import { cardImagePath } from '@/lib/images';
import { useLocale } from '../i18n';
import { Choice, Field, Move, Panel, Range, SortGrip, Toggle, Tool } from './fields';
import { updateCrop, withTabs } from './social-editor-model';
import { editorLabels } from './social-editor-text';
import styles from './social-editor.module.css';

type Settings = {
  profile: SocialProfile;
  targets: Destination[];
  change: (next: SocialProfile) => void;
};

type Tab = SocialProfile['tabs'][number];

/** Auch in grossen Katalogen bleiben die Auswahl und der aktuelle Eintrag erreichbar. */
function SourceChoice({
  label,
  value,
  sources,
  on,
  empty,
  marked,
}: {
  label: string;
  value: string;
  sources: Destination[];
  on: (key: string) => void;
  empty?: string;
  marked?: Set<string>;
}) {
  const t = editorLabels(useLocale());
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const size = 60;
  const many = sources.length > size;
  const needle = query.trim().toLowerCase();
  const rows = many && needle ? sources.filter((d) => d.title.toLowerCase().includes(needle)) : sources;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * size, (current + 1) * size);
  const selected = value && sources.find((d) => d.key === value);
  if (selected && !visible.includes(selected)) visible.unshift(selected);
  const options = Object.fromEntries(visible.map((d) => [d.key, (marked?.has(d.key) ? '✓ ' : '') + d.title]));
  return (
    <>
      {many && (
        <Field
          type="search"
          label={t('search') + ' · ' + label}
          value={query}
          on={(v) => {
            setQuery(v);
            setPage(0);
          }}
        />
      )}
      <Choice<string>
        label={label}
        value={value}
        options={{
          ...(empty !== undefined && { '': empty }),
          ...(value && !selected && { [value]: t('missing') }),
          ...options,
        }}
        on={on}
      />
      {many && !rows.length && <small role="status">{t('noMatches')}</small>}
      {pages > 1 && (
        <div className="we-row">
          <button className="btn small" disabled={!current} onClick={() => setPage(current - 1)}>
            {t('back')}
          </button>
          <small className="we-fill">
            {current + 1} / {pages}
          </small>
          <button className="btn small" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            {t('next')}
          </button>
        </div>
      )}
    </>
  );
}

function Tabs({ profile, change }: Pick<Settings, 'profile' | 'change'>) {
  const t = editorLabels(useLocale());
  const [hidden, setHidden] = useState<Partial<Record<Tab['key'], Tab>>>({});
  const { tabs } = profile;
  const set = (next: Tab[]) => change(withTabs(profile, next));
  const available = socialTabs.filter((key) => !tabs.some((tab) => tab.key === key));
  return (
    <Panel icon="page" title={t('tabs')}>
      <small>{t('tabsHint')}</small>
      <div className="we-stack" data-sortable>
        {tabs.map((tab, i) => {
          const update = (patch: Partial<Tab>) =>
            set(tabs.map((entry) => (entry === tab ? { ...tab, ...patch } : entry)));
          return (
            <div key={tab.key} data-sort-item={i} className="we-item">
              <div className="we-row">
                <SortGrip list={tabs} i={i} on={set} />
                <strong className="we-fill">{t(tab.key)}</strong>
                <Move list={tabs} i={i} on={set} keep />
                <Tool
                  icon="eye"
                  title={t('hide') + ' · ' + t(tab.key)}
                  disabled={tabs.length <= 1}
                  run={() => {
                    setHidden({ ...hidden, [tab.key]: tab });
                    set(tabs.filter((entry) => entry !== tab));
                  }}
                />
              </div>
              <Field
                label={t('tabLabel')}
                value={tab.label}
                placeholder={t(tab.key)}
                max={40}
                on={(label) => update({ label: label || undefined })}
              />
              <Choice
                label={t('visibility')}
                value={String(tab.level ?? 0)}
                options={{ 0: t('all'), 1: t('followers'), 2: t('members') }}
                on={(value) => update({ level: Number(value) })}
              />
            </div>
          );
        })}
      </div>
      {available.length > 0 && (
        <Choice<string>
          label={t('addTab')}
          value=""
          options={{ '': '–', ...Object.fromEntries(available.map((key) => [key, t(key)])) }}
          on={(value) => {
            const key = available.find((key) => key === value);
            if (key) set([...tabs, hidden[key] ?? { key }]);
          }}
        />
      )}
    </Panel>
  );
}

function Highlights({ profile, change, targets }: Settings) {
  const t = editorLabels(useLocale());
  const { highlights } = profile;
  const set = (highlights: string[]) => change({ ...profile, highlights });
  const sources = targets.filter((d) => d.key.startsWith('collection:'));
  const remaining = sources.filter((d) => !highlights.includes(d.key));
  return (
    <Panel icon="collections" title={t('highlights') + ' · ' + highlights.length + '/12'}>
      <div className="we-stack" data-sortable>
        {highlights.map((key, i) => (
          <div className="we-row" key={key} data-sort-item={i}>
            <SortGrip list={highlights} i={i} on={set} />
            <span className="we-fill">{sources.find((d) => d.key === key)?.title ?? t('missing')}</span>
            <Move list={highlights} i={i} on={set} />
          </div>
        ))}
      </div>
      {remaining.length > 0 && highlights.length < 12 && (
        <SourceChoice
          label={t('addHighlight')}
          value=""
          sources={remaining}
          empty="–"
          on={(key) => {
            if (key) set([...highlights, key]);
          }}
        />
      )}
      <a href="/studio/sammlungen" target="_blank" rel="noopener noreferrer">
        {t('manageCollections')} ↗
      </a>
    </Panel>
  );
}

function Grid({ profile, change, targets }: Settings) {
  const t = editorLabels(useLocale());
  const [selected, select] = useState('');
  const { crops = [] } = profile;
  const sources = targets.filter((d) => d.key.startsWith('post:') && cardImagePath(d));
  const available = new Set(sources.map((d) => d.key));
  const missing = crops.filter((crop) => !available.has(crop.post));
  const post = sources.find((d) => d.key === selected) ?? sources[0];
  const crop = crops.find((c) => c.post === post?.key);
  const x = crop?.x ?? 50;
  const y = crop?.y ?? 50;
  return (
    <Panel icon="picture" title={t('grid')}>
      <Choice
        label={t('ratio')}
        value={profile.ratio ?? 'square'}
        options={{ square: '1:1', portrait: '4:5' }}
        on={(ratio) => change({ ...profile, ratio })}
      />
      <div className={styles.columns}>
        <Choice
          label={t('desktop')}
          value={String(profile.columns ?? 3)}
          options={{ 3: '3', 4: '4' }}
          on={(value) => change({ ...profile, columns: value === '4' ? 4 : 3 })}
        />
        <Choice
          label={t('mobile')}
          value={String(profile.phoneColumns ?? 2)}
          options={{ 2: '2', 3: '3' }}
          on={(value) => change({ ...profile, phoneColumns: value === '3' ? 3 : 2 })}
        />
      </div>
      <strong>{t('crop')}</strong>
      {post ? (
        <>
          <SourceChoice
            label={t('post')}
            value={post.key}
            sources={sources}
            marked={new Set(crops.map((c) => c.post))}
            on={select}
          />
          <img
            className={styles.crop}
            alt={post.title}
            src={cardImagePath(post)}
            style={{
              aspectRatio: profile.ratio === 'portrait' ? '4/5' : '1',
              objectPosition: x + '% ' + y + '%',
            }}
          />
          {crops.length === 100 && !crop ? (
            <small>{t('postLimit')}</small>
          ) : (
            <>
              <Range
                label={t('x')}
                min={0}
                max={100}
                n={x}
                on={(v) => change(updateCrop(profile, post.key, v, y))}
              />
              <Range
                label={t('y')}
                min={0}
                max={100}
                n={y}
                on={(v) => change(updateCrop(profile, post.key, x, v))}
              />
              <button
                className="btn small"
                disabled={!crop}
                onClick={() => change(updateCrop(profile, post.key, 50, 50))}
              >
                {t('reset')}
              </button>
            </>
          )}
        </>
      ) : (
        <small>{t('noImage')}</small>
      )}
      {missing.map(({ post }) => (
        <div className="we-row" key={post}>
          <span className="we-fill">{t('missing')}</span>
          <Tool icon="trash" title={t('remove')} run={() => change(updateCrop(profile, post, 50, 50))} />
        </div>
      ))}
    </Panel>
  );
}

export function SocialSettings({
  profile,
  targets,
  change,
  block,
  classic,
  template,
}: Settings & {
  block: Block;
  classic: () => void;
  template: () => void;
}) {
  const t = editorLabels(useLocale());
  const patch = (part: Partial<SocialProfile>) => change({ ...profile, ...part });
  const boards = targets.filter((d) => d.key.startsWith('board:'));
  const hasPosts = targets.some((d) => d.key.startsWith('post:'));
  const forum = profile.tabs.some((tab) => tab.key === 'club') || !!profile.board;
  const entries = { profile, targets, change };
  return (
    <>
      <Panel icon="art" title={t('profile') + ' · ' + t(profile.variant)} open>
        <button className="btn small" onClick={template}>
          {t('variants')}
        </button>
        {!!block.level && <small>{t('restrict')}</small>}
        <Choice<string>
          label={t('start')}
          value={profile.start}
          options={Object.fromEntries(profile.tabs.map((tab) => [tab.key, tab.label?.trim() || t(tab.key)]))}
          on={(value) => {
            const selected = profile.tabs.find((tab) => tab.key === value);
            if (selected) patch({ start: selected.key });
          }}
        />
        <Toggle
          label={t('join')}
          value={profile.showMembership !== false}
          on={(showMembership) => patch({ showMembership })}
        />
        <Toggle
          label={t('share')}
          value={profile.showShare !== false}
          on={(showShare) => patch({ showShare })}
        />
        {!hasPosts && <small>{t('noPosts')}</small>}
        <a href="/studio/beitraege" target="_blank" rel="noopener noreferrer">
          {t('configurePosts')} ↗
        </a>
      </Panel>
      <Tabs profile={profile} change={change} />
      <Highlights {...entries} />
      {forum && (
        <Panel icon="comment" title={t('forum')} open={profile.start === 'club'}>
          <SourceChoice
            label={t('forum')}
            value={profile.board ?? ''}
            sources={boards}
            empty={t('automatic')}
            on={(board) => patch({ board: board || undefined })}
          />
          {!boards.length && <small>{t('noBoard')}</small>}
          <a href="/studio/forum" target="_blank" rel="noopener noreferrer">
            {t('rules')} ↗
          </a>
        </Panel>
      )}
      <Grid {...entries} />
      {block.img && (
        <Panel icon="crop" title={t('phoneCover')}>
          <small>{t('coverHint')}</small>
          <Range
            label={t('x')}
            min={0}
            max={100}
            n={profile.phoneFocalX ?? block.focalX ?? 50}
            on={(phoneFocalX) => patch({ phoneFocalX })}
          />
          <Range
            label={t('y')}
            min={0}
            max={100}
            n={profile.phoneFocal ?? block.focal ?? 50}
            on={(phoneFocal) => patch({ phoneFocal })}
          />
          <button
            className="btn small"
            onClick={() => patch({ phoneFocal: undefined, phoneFocalX: undefined })}
          >
            {t('reset')}
          </button>
        </Panel>
      )}
      <button className="btn small" onClick={classic}>
        {t('classic')}
      </button>
    </>
  );
}
