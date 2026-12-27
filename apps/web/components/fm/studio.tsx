'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import {
  sections,
  readerViews,
  viewEnabled,
  type PressMaterial,
  type Book,
  type Studio,
  type Frame,
  type Section,
  type Snapshot,
} from '@aera/core/fm';
import { PhotoDesk, readDesk, ImageStudio } from './photo-desk';
import { LocalTime } from './common';
import { useArea } from '../area/area';
import { Shell } from '../studio/shell';
import { useMessages } from '../i18n';
import { may } from '@/lib/team';
import { uploadMedia } from '@/lib/upload';
import { mediaPath } from '@/lib/images';
import {
  Check,
  Field,
  field,
  form,
  path,
  options,
  local,
  clubName,
  useSend,
  playerOptions,
  type Send,
  type Reply,
} from './common';
import { Importer } from './importer';
import { Rounds, Moderation, StudioStream } from './studio-community';
import { PreviewCard } from './lineup';

type Tab = 'setup' | 'import' | 'edit' | 'photosFM' | 'community' | 'moderation' | 'sales' | 'stream';
const previewPath = (b: Book, stand: string, role: string) =>
  path(b) + '?preview=' + role + '&draft=' + stand + '&stand=' + stand;

export function FootballStudio({
  studio: s,
  selected,
  origin,
  images = false,
}: {
  studio: Studio;
  selected?: string;
  origin: string;
  images?: boolean;
}) {
  const { fm: t } = useMessages(),
    {
      data: { user, creator },
    } = useArea(),
    { send, message, busy } = useSend(true);
  const editor = may(user, 'editorial'),
    owner = !user.team;
  const b = s.books.find((b) => b.id === selected) ?? s.books[0];
  // The index covers the entire selected book, even when the editor shows an older window.
  const live = creator.status === 'published' && s.index.some((issue) => issue.published);
  const preview = !live && editor ? s.frames.findLast((frame) => !frame.withdrawn_at) : undefined;
  const [tab, setTab] = useState<Tab>(
    editor ? (images ? 'photosFM' : 'setup') : may(user, 'moderation') ? 'moderation' : 'sales',
  );
  const [uploading, setUploading] = useState(false);
  const [fresh, setFresh] = useState(false);
  const tabs: Tab[] = [
    ...(editor ? (['setup', 'import', 'edit', 'photosFM'] as const) : []),
    ...(owner ? (['community'] as const) : []),
    ...(may(user, 'moderation') ? (['moderation'] as const) : []),
    ...(may(user, 'finance') ? (['sales'] as const) : []),
    ...(owner ? (['stream'] as const) : []),
  ];
  const router = useRouter();
  const go = (id: string) => {
    setFresh(false);
    router.push('/studio/vereinsheft?book=' + id + (tab === 'photosFM' ? '&view=photos' : ''));
  };
  return (
    <Shell view="football">
      <div className="fm fm-stack" aria-busy={busy}>
        {message}
        {!s.enabled ? (
          <article className="fm-hero">
            <div>
              <small>FM26 / FM27</small>
              <h2>{t.title}</h2>
              <p>{t.labelFollowYourCareerFromThe} </p>
              {owner && (
                <button className="btn" disabled={busy} onClick={() => send({ op: 'enable', enabled: true })}>
                  {t.enable}
                </button>
              )}
            </div>
          </article>
        ) : (
          <>
            <div className="fm-bar">
              {b && (
                <select
                  disabled={uploading}
                  aria-label={t.title}
                  value={fresh ? '' : b.id}
                  onChange={(e) => go(e.target.value)}
                >
                  {fresh && <option value="">{t.new}</option>}
                  {s.books.map((o) => (
                    <option value={o.id} key={o.id}>
                      {o.featured ? '★ ' : ''}
                      {o.title}
                    </option>
                  ))}
                </select>
              )}
              {editor && b && (
                <button
                  className="btn"
                  disabled={uploading}
                  onClick={() => {
                    setFresh(true);
                    setTab('setup');
                  }}
                >
                  + {t.new}
                </button>
              )}
              {b &&
                !fresh &&
                (live ? (
                  <a className="btn" target="_blank" href={path(b)} rel="noreferrer">
                    {t.title} ↗
                  </a>
                ) : preview ? (
                  <a
                    className="btn"
                    target="_blank"
                    href={previewPath(b, preview.id, 'guest')}
                    rel="noreferrer"
                  >
                    {t.preview} · {t.issueGuest} ↗
                  </a>
                ) : null)}
            </div>
            {b && !fresh && editor && s.index.length > s.frames.length && (
              <label>
                {t.labelThrough}{' '}
                <select
                  value={s.frames.at(-1)?.id}
                  disabled={uploading}
                  onChange={(e) =>
                    router.push(
                      '/studio/vereinsheft?book=' +
                        b.id +
                        '&at=' +
                        e.target.value +
                        (tab === 'photosFM' ? '&view=photos' : ''),
                    )
                  }
                >
                  {s.index.map((i) => (
                    <option key={i.id} value={i.id}>
                      #{i.episode} · {i.day} · v{i.revision} {i.withdrawn ? t.labelWithdrawn : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {b && !fresh && (
              <nav className="fm-tabs" aria-label={t.title}>
                {tabs.map((k) => (
                  <button
                    disabled={uploading}
                    key={k}
                    aria-current={tab === k ? 'page' : undefined}
                    onClick={() => setTab(k)}
                  >
                    {t[k]}
                  </button>
                ))}
              </nav>
            )}
            {(tab === 'setup' || !b || fresh) && editor ? (
              <Setup
                key={fresh ? 'new' : b?.id}
                b={fresh ? undefined : b}
                origin={origin}
                live={live}
                send={send}
                saved={go}
              />
            ) : (
              b && (
                <>
                  {tab === 'import' && (
                    <Importer book={b.id} frames={s.frames} rounds={s.rounds} send={send} />
                  )}
                  {tab === 'edit' && <Editor b={b} s={s} send={send} />}
                  {tab === 'photosFM' && editor && (
                    <ImageStudio
                      images={s.teamImages}
                      frames={s.frames}
                      book={b}
                      send={send}
                      busy={busy || uploading}
                      uploading={setUploading}
                      start={() => setTab('import')}
                    />
                  )}
                  {tab === 'community' && <Rounds b={b} s={s} send={send} />}
                  {tab === 'moderation' && <Moderation b={b} s={s} send={send} />}
                  {tab === 'sales' && <Sales b={b} s={s} send={send} />}
                  {tab === 'stream' && <StudioStream b={b} s={s} send={send} />}
                </>
              )
            )}
            {owner && tab === 'setup' && (
              <div className="fm-row">
                {b && !fresh && (
                  <button
                    className="btn"
                    onClick={() => send({ op: 'archive', book: b.id, archived: !b.archived })}
                  >
                    {b.archived ? t.labelReopenArchive : t.labelArchiveMagazine}
                  </button>
                )}
                <button
                  className="btn quiet"
                  onClick={() => {
                    if (confirm(t.labelPauseAllMagazinesAndOBS)) void send({ op: 'enable', enabled: false });
                  }}
                >
                  {t.disable}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}
function Setup({
  b,
  origin,
  live,
  send,
  saved,
}: {
  b?: Book;
  origin: string;
  live: boolean;
  send: Send;
  saved: (id: string) => void;
}) {
  const { fm: t } = useMessages(),
    { data } = useArea();
  const [cover, setCover] = useState(b?.cover),
    [upload, setUpload] = useState(''),
    [title, setTitle] = useState(b?.title ?? ''),
    [color, setColor] = useState(b?.color ?? '#16483c');
  return (
    <div className="fm-split">
      <form
        className="fm-card fm-stack"
        onSubmit={form(async (f) => {
          const r = await send({
            op: 'book',
            book: b?.id,
            input: {
              title,
              slug: b?.slug ?? field(f, 'slug'),
              description: field(f, 'description'),
              color,
              cover: cover ?? null,
              mode: field(f, 'mode'),
              featured: f.has('featured'),
              founders: f.has('founders'),
              founder_limit: Number(f.get('founder_limit') || 20),
              guest_lineup: f.has('guest'),
            },
          });
          if (r?.id) saved(r.id);
        })}
      >
        <h2>{b ? t.setup : t.new}</h2>
        <Field name="title" label={t.heading}>
          <input required maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        {b && live ? (
          <a href={origin + '/' + b.handle + '/' + b.slug}>
            {origin}/{b.handle}/{b.slug} ↗
          </a>
        ) : b ? (
          <div>
            <strong>
              {t.slug} · {b.slug}
            </strong>
            <p>{t.publicAfterRelease}</p>
          </div>
        ) : (
          <Field name="slug" label={t.slug} hint={origin + '/' + data.creator.handle + '/… · a–z, 0–9, -'}>
            <input name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,58}" placeholder="meine-karriere" />
          </Field>
        )}
        <Field
          type="area"
          name="description"
          label={t.summary}
          initial={b?.description}
          max={800}
          hint={t.setupTheTitleCoverAndTeaser}
        />
        <Field
          name="mode"
          label={t.roundFormat}
          initial={b?.mode}
          options={[
            ['career', t.setupManagerCareer],
            ['simulation', t.setupSimulation],
          ]}
        />
        <div className="fm-grid">
          <Field name="color" label={t.theme}>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </Field>
          <Field name="cover" label={t.coverImage}>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUpload('…');
                try {
                  const image = await uploadMedia(file, { kind: 'image', purpose: 'public_image' });
                  setCover(image.id);
                  setUpload('');
                } catch {
                  setUpload(t.setupCheckTheImageAndUpload);
                }
              }}
            />
          </Field>
        </div>
        {upload && <p role="status">{upload}</p>}
        {cover && (
          <button className="btn small" type="button" onClick={() => setCover(null)}>
            {t.setupRemoveCover}{' '}
          </button>
        )}
        <Check name="featured" label={t.setupFeatureAsMainMagazine} initial={b?.featured} />
        <Check name="guest" label={t.setupLetGuestsTryTheDream} initial={b?.guest_lineup} />
        <Field
          name="founder_limit"
          type="number"
          min={1}
          max={10000}
          label={t.earlyLimit}
          initial={b?.founder_limit ?? 20}
        />
        <Check name="founders" label={t.setupMarkEarlySupporters} initial={b?.founders} />
        <button className="btn primary" disabled={upload === '…'}>
          {b ? t.save : t.new}
        </button>
      </form>
      <div className="fm-stack">
        <div className="fm-cover-mini" style={{ backgroundColor: color }}>
          {cover && <img src={mediaPath(cover)} alt="" />}
          <small>OVATEO · @{data.creator.handle}</small>
          <h2>{title || t.title}</h2>
          <p>FM26 / FM27</p>
        </div>
        <div className="fm-card">
          <h3>{t.setupFromGameToMagazine}</h3>
          <ol className="fm-steps">
            <li>{t.setupCreateYourCareerAndConfirm}</li>
            <li>{t.setupCheckSavesLocallyAndAssign}</li>
            <li>{t.setupChooseSectionsAndAccessPreview}</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
function newspaper(
  material: PressMaterial,
  at: Frame,
  month: boolean,
  s: Studio,
  t: ReturnType<typeof useMessages>['fm'],
) {
  const period = month ? at.day.slice(0, 7) : at.season;
  const { rows, moves, awards, games } = material,
    people = new Map(material.names);
  const table = at.data.tables.filter((row) => row.team === at.data.team);
  const youth = at.data.players.filter((p) => p.generated).map((p) => p.name);
  const decisions = s.rounds.filter(
    (r) => r.published_at && r.result?.outcome && rows.some((f) => f.id === r.resolved_id),
  );
  return [
    at.editorial.headline || clubName(at.data) + ' · ' + period,
    at.editorial.story,
    ...games.map(
      (m) =>
        m.day +
        ' · ' +
        m.home +
        ' ' +
        m.homeGoals +
        ' : ' +
        m.awayGoals +
        ' ' +
        m.away +
        ' · ' +
        m.competition +
        '\n' +
        (m.report ?? ''),
    ),
    ...table.map(
      (x) =>
        x.competition +
        ' · ' +
        x.position +
        '. ' +
        x.name +
        ' · ' +
        x.played +
        ' ' +
        t.importMatches +
        ' · ' +
        x.points +
        ' ' +
        t.points,
    ),
    ...moves.map((v) => v.day + ' · ' + (people.get(v.player) ?? v.player) + ' · ' + v.from + ' → ' + v.to),
    youth.length ? t.labelAcademyLabel + ' ' + youth.join(', ') : '',
    ...awards,
    ...decisions.map((r) => r.rules.title + ' · ' + r.result?.outcome),
    t.labelSources + ' ' + rows.map((f) => '#' + f.episode + ' (' + f.day + ')').join(', '),
  ]
    .filter(Boolean)
    .join('\n\n');
}
function IssueCover({ initial, video = false }: { initial?: string | null; video?: boolean }) {
  const { fm: t } = useMessages();
  const label = video ? t.thumbnail : t.issueCover;
  const [id, set] = useState(initial ?? '');
  const [status, show] = useState('');
  return (
    <div className="fm-stack">
      <input type="hidden" name={video ? 'thumbnail' : 'cover'} value={id} />
      <label className="fm-field">
        {label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            show('…');
            try {
              const image = await uploadMedia(file, { kind: 'image', purpose: 'public_image' });
              set(image.id);
              show('');
            } catch {
              show(t.setupCheckTheImageAndUpload);
            }
          }}
        />
      </label>
      {status && <p role="status">{status}</p>}
      {id && (
        <div className="fm-row">
          <img src={mediaPath(id)} width="90" alt={label} />
          <button className="btn small" type="button" onClick={() => set('')}>
            {t.setupRemoveCover}
          </button>
        </div>
      )}
    </div>
  );
}
function Editor({ b, s, send }: { b: Book; s: Studio; send: Send }) {
  const { fm: t } = useMessages(),
    {
      data: { user },
    } = useArea();
  const frames = s.frames.filter((f) => !f.withdrawn_at);
  const [review, showReview] = useState<{ stand: string; rows: Reply['changes'] }>();
  const [selected, setSelected] = useState(''),
    [paper, setPaper] = useState<string>(),
    [writing, write] = useState(false),
    [period, setPeriod] = useState<'month' | 'season'>(),
    [notice, setNotice] = useState('');
  const f = frames.find((f) => f.id === selected) ?? frames.at(-1);
  if (!f)
    return (
      <p className="fm-card">
        {t.issueFirstCreateAPrivateDraft}
        {t.import}
        {t.issueCreateDraftEnd}
      </p>
    );
  const e = f.editorial,
    stand = f.id,
    book = b.id,
    zone = user.time_zone;
  const affected = s.rounds.filter((r) =>
    frames.some((x) => x.lineage === f.lineage && [r.snapshot_id, r.resolved_id].includes(x.id)),
  );
  const edit = async (formData: FormData) => {
    const input = {
      ...e,
      ...readDesk(formData),
      cover: field(formData, 'cover') || null,
      thumbnail: field(formData, 'thumbnail') || null,
      paperPeriod: period ?? e.paperPeriod,
      paperQuotes: user.team ? e.paperQuotes : formData.getAll('paperQuotes'),
      question: s.questions ? field(formData, 'question') || undefined : e.question,
      sections: formData.getAll('section'),
      views: formData.getAll('readerView'),
      intermediate: formData.has('intermediate'),
      ...Object.fromEntries(
        ['headline', 'teaser', 'story', 'source', 'video', 'paper', 'correction'].map((k) => [
          k,
          field(formData, k),
        ]),
      ),
    };
    const r = await send({ op: 'edit', book, stand, input, episode: Number(formData.get('episode')) });
    if (r?.id) {
      setSelected(r.id);
      setPaper(undefined);
      setPeriod(undefined);
    }
  };
  return (
    <div className="fm-stack">
      <select
        aria-label={t.episode}
        value={stand}
        disabled={writing}
        onChange={(e) => {
          setSelected(e.target.value);
          setPaper(undefined);
          setPeriod(undefined);
          setNotice('');
        }}
      >
        {options(frames).map(([v, k]) => (
          <option key={v} value={v}>
            {k}
          </option>
        ))}
      </select>
      <div className="fm-split" key={stand}>
        <form
          className="fm-card fm-stack"
          onSubmit={(ev) => {
            if (ev.currentTarget.querySelector('.fm-desk progress')) {
              ev.preventDefault();
              return;
            }
            void form(edit)(ev);
          }}
        >
          <h2>
            {f.release_at ? local(f.release_at, t.intl) : t.draft} · v{f.revision}
          </h2>
          <Field label={t.episode} name="episode" type="number" min={1} initial={f.episode} required />
          <Check name="intermediate" label={t.intermediate} initial={e.intermediate} />
          <IssueCover initial={e.cover} />
          <PhotoDesk frames={frames} f={f} book={b} images={s.teamImages} />
          <Field label={t.headline} name="headline" initial={e.headline} max={170} />
          <Field label={t.issueSeparatelyApprovedTeaser} name="teaser" initial={e.teaser} max={320} />
          <Field label={t.story} name="story" type="area" initial={e.story} />
          <Field name="video" label={t.videoTime} initial={e.video} type="url" />
          <IssueCover video initial={e.thumbnail} />
          <Field name="source" label={t.editorData} initial={e.source} />
          {!!s.questions && (s.questions.length > 0 || e.question) && (
            <Field
              name="question"
              label={t.labelQuestionsAndDiscussion}
              initial={e.question}
              options={[['', '–'], ...s.questions.map((q) => [q.id, q.title] as const)]}
            />
          )}
          <Field name="correction" label={t.changeNote} initial={e.correction} />
          <fieldset>
            <legend>{t.fields}</legend>
            <div className="fm-grid">
              {sections.map((k) => (
                <Check key={k} name="section" value={k} label={t[k]} initial={e.sections.includes(k)} />
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>
              {t.analysisFM} · {t.manager}
            </legend>
            <div className="fm-stack">
              {readerViews.map((k) => (
                <Check
                  key={k}
                  name="readerView"
                  value={k}
                  label={t[k]}
                  initial={(e.views ?? readerViews).includes(k)}
                />
              ))}
              <small>{t.viewPermissions}</small>
            </div>
          </fieldset>
          <h3>{t.paper}</h3>
          <div className="fm-row">
            {[true, false].map((month) => (
              <button
                className="btn small"
                key={String(month)}
                type="button"
                disabled={writing}
                onClick={async () => {
                  const period = month ? 'month' : 'season';
                  write(true);
                  try {
                    const source = await api<PressMaterial>(
                      'GET',
                      '/fm/studio?book=' + book + '&at=' + f.id + '&press=' + period,
                    );
                    setPaper(newspaper(source, f, month, s, t));
                    setPeriod(period);
                    setNotice('');
                  } catch {
                    setNotice(t.noticeCheckTheFieldsDatesAnd);
                  } finally {
                    write(false);
                  }
                }}
              >
                {month ? t.labelMonth : t.season} · {t.draft}
              </button>
            ))}
          </div>
          {!user.team && (
            <details>
              <summary>{t.fanVoices}</summary>
              {s.entries
                .filter(
                  (x) =>
                    x.approval &&
                    x.body.paperConsent &&
                    x.body.text &&
                    ['proposal', 'legend', 'transfer', 'answer'].includes(x.kind) &&
                    s.index.some(
                      (a) =>
                        !a.withdrawn && a.id === x.snapshot_id && a.episode <= f.episode && a.day <= f.day,
                    ) &&
                    (x.kind !== 'answer' ||
                      s.rounds.some(
                        (r) => r.id === x.round_id && r.published_at && r.rules.kind !== 'board',
                      )),
                )
                .map((x) => (
                  <Check
                    key={x.id}
                    name="paperQuotes"
                    value={x.id}
                    label={x.body.text}
                    initial={e.paperQuotes?.includes(x.id)}
                  />
                ))}
              <small>{t.pressConsent}</small>
            </details>
          )}
          <Field name="paper" label={t.issueWebAndPDF} hint={t.issueReviewTheTextAsA}>
            <textarea
              name="paper"
              readOnly={writing}
              rows={10}
              maxLength={32000}
              value={paper ?? e.paper}
              onChange={(e) => setPaper(e.target.value)}
            />
          </Field>
          {paper && paper.length > 32000 && <p role="alert">{t.trimPaper}</p>}
          <button className="btn primary" disabled={writing || (!!paper && paper.length > 32000)}>
            {f.release_at ? t.issueSaveAsNewVersion : t.save}
          </button>
        </form>
        <aside className="fm-stack">
          <div className="fm-card fm-stack">
            <h2>{t.preview}</h2>
            <div className="fm-row">
              {['guest', 'fan', 'member'].map((k, i) => (
                <a
                  key={k}
                  className="btn small"
                  href={previewPath(b, stand, k)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {[t.issueGuest, t.labelFan, t.issueMember][i]} ↗
                </a>
              ))}
            </div>
            <div className="fm-row">
              {readerViews
                .filter((k) => viewEnabled(e, k))
                .map((k) => (
                  <a
                    key={k}
                    target="_blank"
                    rel="noreferrer"
                    href={
                      previewPath(b, stand, 'guest') + '&section=' + (k === 'practiceManager' ? 'manager' : k)
                    }
                  >
                    {t[k]} · {t.issueGuest} ↗
                  </a>
                ))}
            </div>
            <PreviewCard frame={f} book={b} />
            <p>{t.issuePreviewShowsTheSavedVersion}</p>
            {!user.team &&
              (f.scheduled_at ? (
                <div className="fm-stack">
                  <p>
                    {t.plan} · {local(f.scheduled_at, t.intl)}
                  </p>
                  <button className="btn" onClick={() => send({ op: 'unschedule', book, stand })}>
                    {t.cancelPlan}
                  </button>
                </div>
              ) : !f.release_at ? (
                <form
                  className="fm-stack"
                  onSubmit={form((d) => {
                    const at = field(d, 'at');
                    return send({
                      op: 'release',
                      book,
                      stand,
                      confirm: true,
                      at: at || undefined,
                    });
                  })}
                >
                  {f.schedule_error && <p role="alert">{t.planBlocked}</p>}
                  {f.revision > 1 && (
                    <>
                      <p>
                        {t.importCorrection}{' '}
                        {affected.map((r) => r.rules.title).join(', ') || t.issueNoRoundsAffected}
                      </p>
                      <button
                        type="button"
                        className="btn"
                        onClick={async () => {
                          const result = await send({ op: 'review', book, stand });
                          if (result) showReview({ stand, rows: result.changes });
                        }}
                      >
                        {t.issuePreviewScoreChanges}{' '}
                      </button>
                      {review?.stand === stand &&
                        review.rows?.map((row, i) => (
                          <details key={i} open>
                            <summary>{row.title}</summary>
                            <div className="fm-grid">
                              <div>
                                <p>{t.issuePreviousScore}</p>
                                <pre>{JSON.stringify(row.before, null, 2)}</pre>
                              </div>
                              <div>
                                <p>{t.issueNewScore}</p>
                                <pre>{JSON.stringify(row.after, null, 2)}</pre>
                              </div>
                            </div>
                          </details>
                        ))}
                      <Check name="confirm" label={t.issueReplacePreviousVersionAndCorrect} required />
                    </>
                  )}
                  <LocalTime zone={zone} name="at" label={t.plan} hint={t.issueLeaveBlankToPublishNow} />
                  <button className="btn primary" disabled={f.revision > 1 && review?.stand !== stand}>
                    {t.publish}
                  </button>
                </form>
              ) : (
                <button
                  className="btn"
                  onClick={async () => {
                    const report = await send({ op: 'review', book, stand });
                    if (report?.affected == null) return;
                    if (
                      confirm(
                        t.affectedAccess + ' · ' + report.affected + '\n\n' + t.issueBuyersWillAlsoLoseAccess,
                      )
                    )
                      await send({ op: 'withdraw', book, stand, confirm: true, affected: report.affected });
                  }}
                >
                  {t.issueWithdrawRelease}{' '}
                </button>
              ))}
          </div>
          <Contributions key={stand} f={f} book={book} send={send} saved={setSelected} />
          <details className="fm-card fm-stack">
            <summary>{t.issueEditStructuredData}</summary>
            <p>{t.issueAddMissingDetailsToThe} </p>
            <form
              className="fm-stack"
              onSubmit={form(async (d) => {
                try {
                  const packet = JSON.parse(field(d, 'packet')) as Snapshot;
                  for (const key of [
                    'matches',
                    'players',
                    'tables',
                    'transfers',
                    'finances',
                    'clubs',
                    'honours',
                    'stats',
                    'history',
                  ] as const)
                    if (JSON.stringify(packet[key]) !== JSON.stringify(f.data[key]))
                      packet.coverage[key] = 'editorial';
                  const r = await send({
                    op: 'import',
                    book,
                    packet,
                    confirm: true,
                    episode: f.episode,
                    correct: stand,
                    reason: field(d, 'reason'),
                  });
                  if (r?.id) setSelected(r.id);
                } catch {
                  setNotice(t.invalidPacket);
                }
              })}
            >
              <Field
                type="area"
                name="packet"
                label={t.import + ' · JSON'}
                initial={JSON.stringify(f.data, null, 2)}
              />
              <Field name="reason" label={t.issueWhatWasAdded} required />
              {notice && <p role="alert">{notice}</p>}
              <button className="btn">{t.issueCorrectionDraft}</button>
            </form>
          </details>
        </aside>
      </div>
    </div>
  );
}
function Sales({ b, s, send }: { b: Book; s: Studio; send: Send }) {
  const { data, open } = useArea(),
    { fm: t } = useMessages();
  const select = (items: { id: string; name: string; status: string }[]) => [
    ['', '–'] as const,
    ...items.filter((i) => i.status === 'published').map((i) => [i.id, i.name] as const),
  ];
  const templates = [
    [t.salesGuestAndFan, 'cover', 'public', t.salesCoverAndFreePredictions],
    [t.salesClubMember, 'book', 'member', t.salesMagazineAndArchive],
    [t.salesScout, 'market', 'offer', t.salesComparisonsAndWatchlist],
    [t.salesBoard, 'board', 'offer', t.salesMeetingsAndParticipation],
    [t.salesSponsor, 'sponsors', 'offer', t.salesSponsorshipApplicationWithoutAGuaranteed],
  ] as const;
  const [i, set] = useState(0),
    v = templates[i]!;
  return (
    <div className="fm-split">
      <form
        key={i}
        className="fm-card fm-stack"
        onSubmit={form((f) =>
          send({
            op: 'rule',
            book: b.id,
            input: {
              section: field(f, 'section'),
              audience: field(f, 'audience'),
              episode: Number(f.get('episode')),
              season: field(f, 'season'),
              terms: field(f, 'terms'),
              tier_id: field(f, 'tier') || null,
              product_id: field(f, 'product') || null,
              pass_id: field(f, 'pass') || null,
            },
          }),
        )}
      >
        <h2>{t.rules}</h2>
        <Field name="template" label={t.template}>
          <select value={i} onChange={(e) => set(+e.target.value)}>
            {templates.map(([name], n) => (
              <option key={name} value={n}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          name="section"
          label={t.salesSection}
          options={[['book', t.title], ...sections.map((k) => [k, t[k]] as const)]}
          initial={v[1]}
        />
        <div className="fm-grid">
          <Field name="season" label={t.season} options={['', ...new Set(s.index.map((f) => f.season))]} />
          <Field
            name="episode"
            label={t.episode}
            type="number"
            min={0}
            hint={t.salesLeaveBlankForAllIssues}
          />
        </div>
        <Field
          name="audience"
          label={t.salesAccess}
          initial={v[2]}
          options={[
            ['public', t.salesPublic],
            ['follow', t.follow],
            ['member', t.salesAllMembers],
            ['offer', t.salesLinkedOffersOnly],
          ]}
        />
        <p>{t.salesAnyMatchingOfferGrantsAccess}</p>
        <Field name="tier" label={t.membership} options={select(data.tiers)} />
        <Field name="product" label={t.salesSinglePurchaseOrSeasonPass} options={select(data.products)} />
        <Field
          name="pass"
          label={t.salesTimedPass}
          options={select(data.passes.map((p) => ({ ...p, name: p.hours + ' h' })))}
        />
        <Field name="terms" type="area" label={t.salesBenefitsAndTerms} initial={v[3]} required />
        <button className="btn primary">{t.save}</button>
      </form>
      <aside className="fm-stack">
        <section className="fm-card fm-stack">
          <h2>Ovateo</h2>
          <div className="fm-row">
            <button className="btn small" onClick={() => open({ kind: 'tier' })}>
              {t.salesMembership}{' '}
            </button>
            <button className="btn small" onClick={() => open({ kind: 'product' })}>
              {t.salesProduct}{' '}
            </button>
          </div>
          {s.rules.map((r, n) => (
            <div className="fm-line" key={n}>
              <strong>
                {r.section === 'book' ? t.title : t[r.section as Section]} · {r.season} {r.episode || ''}
              </strong>
              <p>
                {r.terms} · {r.audience}
              </p>
            </div>
          ))}
        </section>
        <section className="fm-card fm-stack">
          <h2>{t.salesRevenueAndReach}</h2>
          {s.reports.map((r, i) => (
            <dl key={i} className="fm-facts">
              {Object.entries(r).map(([k, v]) => (
                <div key={k}>
                  <dt>
                    {
                      (
                        {
                          episode: t.salesEpisode,
                          previews: t.salesSignedInPreviews,
                          sales: t.salesMagazineSales,
                          converted: t.salesAfterPreview,
                          views: t.fmViews,
                          readers: t.salesReaders,
                          returning_readers: t.salesReturning,
                          members: t.salesPageMembers,
                          participants: t.salesParticipants,
                          seats: t.salesPlaces,
                          currency: t.salesCurrency,
                          purchases: t.salesPurchases,
                          refunds: t.salesCancellations,
                          gross_minor: t.salesGross,
                          returned_minor: t.salesReturned,
                          fees_minor: t.salesFees,
                          net_minor: t.salesNet,
                        } as Record<string, string>
                      )[k]
                    }
                  </dt>
                  <dd>
                    {v == null ? '–' : k.endsWith('_minor') ? formatPrice(Number(v), String(r.currency)) : v}
                  </dd>
                </div>
              ))}
            </dl>
          ))}
          <a href="/studio/einnahmen">{t.salesOpenBilling}</a>
        </section>
      </aside>
    </div>
  );
}

function Contributions({
  f,
  book,
  send,
  saved,
}: {
  f: Frame;
  book: string;
  send: Send;
  saved: (id: string) => void;
}) {
  const { fm: t } = useMessages();
  const [part, choose] = useState<'matches' | 'players' | 'clubs' | 'honours' | 'transfers'>('matches'),
    [id, setId] = useState('');
  const data = f.data;
  const match = data.matches.find((m) => m.id === id) ?? data.matches[0];
  const player = data.players.find((m) => m.id === id) ?? data.players[0];
  const club = data.clubs.find((m) => m.id === id) ?? data.clubs[0];
  const options =
    part === 'matches'
      ? data.matches.map((m) => [m.id, m.day + ' · ' + m.home + ' – ' + m.away] as const)
      : part === 'players'
        ? playerOptions(data.players)
        : part === 'clubs'
          ? data.clubs.map((c) => [c.id, c.name] as const)
          : [];
  const submit = async (d: FormData) => {
    const packet = structuredClone(data);
    const optional = (key: string) => field(d, key) || undefined;
    const number = (key: string) => (optional(key) ? Number(field(d, key)) : undefined);
    if (part === 'matches' && match) {
      const m = packet.matches.find((x) => x.id === match.id)!;
      Object.assign(m, {
        report: optional('report'),
        formation: optional('formation'),
        stage: optional('stage'),
        advancesTo: optional('advancesTo'),
        video: optional('video'),
      });
      if (optional('event') && optional('player'))
        m.events.push({
          type: field(d, 'event') as (typeof m.events)[number]['type'],
          minute: number('minute'),
          player: field(d, 'player'),
        });
    } else if (part === 'players' && player) {
      const p = packet.players.find((x) => x.id === player.id)!;
      Object.assign(p, {
        role: optional('role'),
        status: optional('status'),
        quote: optional('quote'),
        clip: optional('video'),
        generated: d.has('generated'),
        retired: d.has('retired'),
        captain: d.has('captain'),
      });
    } else if (part === 'clubs' && club) {
      Object.assign(
        packet.clubs.find((x) => x.id === club.id)!,
        {
          country: optional('country'),
          stadium: optional('stadium'),
          lat: number('lat'),
          lon: number('lon'),
          staff: optional('staff'),
          facilities: optional('facilities'),
          youth: optional('youth'),
          goals: optional('goals'),
        },
      );
    } else if (part === 'honours') {
      packet.honours.push({
        kind: field(d, 'kind') as Snapshot['honours'][number]['kind'],
        title: field(d, 'title'),
        story: optional('story'),
        player: optional('player'),
        match: optional('match'),
        video: optional('video'),
      });
    } else if (part === 'transfers') {
      packet.transfers.push({
        player: field(d, 'player'),
        day: field(d, 'day'),
        from: field(d, 'from'),
        to: field(d, 'to'),
        loan: d.has('loan'),
        fee: number('fee'),
      });
    } else return;
    packet.coverage[part] = 'editorial';
    const answer = await send({
      op: 'import',
      book,
      packet,
      confirm: true,
      episode: f.episode,
      correct: f.id,
      reason: field(d, 'reason'),
    });
    if (answer?.id) saved(answer.id);
  };
  return (
    <details className="fm-card">
      <summary>{t.editorReportsAndAdditions}</summary>
      <form className="fm-stack" onSubmit={form(submit)} key={part + id}>
        <label>
          {t.editorCategory}{' '}
          <select
            value={part}
            onChange={(e) => {
              choose(e.target.value as typeof part);
              setId('');
            }}
          >
            {(['matches', 'clubs', 'players', 'transfers', 'honours'] as const).map((k) => (
              <option key={k} value={k}>
                {t[k === 'players' ? 'profiles' : k === 'clubs' ? 'club' : k]}
              </option>
            ))}
          </select>
        </label>
        {options.length > 0 && (
          <label>
            {t.editorEntry}{' '}
            <select value={id || options[0]?.[0]} onChange={(e) => setId(e.target.value)}>
              {options.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {part === 'matches' && match && (
          <>
            <Field type="area" name="report" label={t.editorMatchReport} initial={match.report} max={3000} />
            <Field name="formation" label={t.tactic} initial={match.formation} />
            <Field name="stage" label={t.editorGroupOrRound} initial={match.stage} />
            <Field
              name="advancesTo"
              label={t.advancesTo}
              initial={match.advancesTo}
              options={[
                ['', '–'],
                ...data.matches
                  .filter(
                    (m) =>
                      m.day > match.day &&
                      (m.competitionId ?? m.competition) === (match.competitionId ?? match.competition) &&
                      (m.id === match.advancesTo ||
                        data.matches.filter((g) => g.advancesTo === m.id).length < 2),
                  )
                  .map(
                    (m) => [m.id, m.day + ' · ' + (m.stage ?? '') + ' · ' + m.home + ' – ' + m.away] as const,
                  ),
              ]}
            />
            <Field
              name="event"
              label={t.editorAddEvent}
              options={[
                ['', '–'],
                ['goal', t.labelGoal],
                ['assist', t.labelAssist],
                ['start', t.labelStartingEleven],
                ['red', t.labelRed],
                ['yellow', t.labelYellow],
                ['in', t.editorComingOn],
                ['out', t.editorGoingOff],
                ['captain', t.captain],
              ]}
            />
            <Field name="minute" label={t.editorMinute} type="number" min={0} />
          </>
        )}
        {part === 'players' && player && (
          <>
            <Field name="role" label={t.role} initial={player.role} />
            <Field name="status" label={t.editorAvailability} initial={player.status} />
            <Field name="quote" label={t.editorQuote} initial={player.quote} />
            <Check name="captain" label={t.captain} initial={player.captain} />
            <Check name="generated" label={t.editorGeneratedYouthPlayer} initial={player.generated} />
            <Check name="retired" label={t.editorRetired} initial={player.retired} />
          </>
        )}
        {part === 'clubs' && club && (
          <>
            {(['country', 'stadium', 'facilities', 'staff', 'youth', 'goals'] as const).map((k, i) => (
              <Field
                key={k}
                name={k}
                label={
                  [
                    t.editorCountry,
                    t.stadium,
                    t.labelFacilities,
                    t.staff,
                    t.labelAcademy,
                    t.labelSeasonGoals,
                  ][i]!
                }
                type={k === 'staff' ? 'area' : 'text'}
                max={k === 'staff' ? 12000 : undefined}
                hint={k === 'staff' ? t.staffFormat : undefined}
                initial={club[k]}
              />
            ))}
            <label>
              {t.editorLatitude}{' '}
              <input name="lat" type="number" step="any" min="-90" max="90" defaultValue={club.lat} />
            </label>
            <label>
              {t.editorLongitude}{' '}
              <input name="lon" type="number" step="any" min="-180" max="180" defaultValue={club.lon} />
            </label>
          </>
        )}
        {part === 'transfers' && (
          <>
            <Field name="day" label={t.date} type="date" required initial={f.day} />
            <Field name="from" label={t.from} required />
            <Field name="to" label={t.to} required />
            <Field name="fee" label={t.editorVerifiedFee} type="number" min={0} />
            <Check name="loan" label={t.loan} />
          </>
        )}
        {part === 'honours' && (
          <>
            <Field
              name="kind"
              label={t.editorType}
              options={[
                ['title', t.importTitles],
                ['final', t.editorFinal],
                ['record', t.streamRecord],
                ['legend', t.editorLegend],
                ['match', t.editorMatch],
                ['award', t.labelAward],
              ]}
            />
            <Field name="title" label={t.heading} required />
            <Field name="story" label={t.editorStory} type="area" />
            <Field
              name="match"
              label={t.editorMatch}
              options={[
                ['', '–'],
                ...data.matches.map((m) => [m.id, m.day + ' · ' + m.home + ' – ' + m.away] as const),
              ]}
            />
          </>
        )}
        {['matches', 'honours', 'transfers'].includes(part) && (
          <Field
            name="player"
            label={t.player}
            required={part === 'transfers'}
            options={[['', '–'], ...playerOptions(data.players)]}
          />
        )}
        {['matches', 'players', 'honours'].includes(part) && (
          <Field
            type="url"
            name="video"
            label="YouTube / Twitch"
            initial={part === 'matches' ? match?.video : part === 'players' ? player?.clip : ''}
          />
        )}
        <Field name="reason" label={t.editorSourceAndReason} required />
        <button className="btn" disabled={!options.length && !['honours', 'transfers'].includes(part)}>
          {t.editorSaveAdditionAsDraft}{' '}
        </button>
      </form>
    </details>
  );
}
