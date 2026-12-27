'use client';
import {
  fields,
  episodeContent,
  type Content,
  type Desk,
  type Episode,
  type Step,
  type Field,
} from '@aera/core/episodes';
import { useState, useEffect } from 'react';
import { mediaPath } from '@/lib/images';
import { useUpload } from '../use-upload';
import { useLocale } from '../i18n';
import { formats } from './formats';
import { Price } from './signal';
import styles from './episodes.module.css';

function Picture({
  image,
  set,
  label,
}: {
  image: string | null;
  set: (id: string | null) => void;
  label: string;
}) {
  const upload = useUpload('public_image');
  const de = useLocale() === 'de';
  return (
    <div className={styles.row}>
      {image && <img className={styles.thumb} src={mediaPath(image)} alt="" />}
      <label>
        {label}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={upload.busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file || !upload.valid(file)) return;
            const result = await upload.upload(file);
            if (result) set(result.id);
          }}
        />
      </label>
      {upload.busy && <progress value={upload.progress} max={1} />}
      {image && (
        <button className="btn quiet" type="button" onClick={() => set(null)}>
          {de ? 'Bild entfernen' : 'Remove image'}
        </button>
      )}
      {upload.error && <p role="alert">{upload.error}</p>}
    </div>
  );
}

type Props = {
  desk: Desk;
  prior?: Episode;
  initial: Content;
  busy: boolean;
  save: (content: Content, publish: boolean) => void;
  cancel: () => void;
};
const emptyStep: Step = { title: '', note: '', amount: 0, unit: '', seconds: 0, image: null, link: '' };
export function Editor({ desk, prior, initial, busy, save, cancel }: Props) {
  const de = useLocale() === 'de';
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState('');
  const [publish, setPublish] = useState(prior?.published ?? false);
  const f = formats(de)[draft.field];
  const locked = prior?.votes.some((n) => n > 0);
  const change = (d: Partial<Content>) => {
    setDraft((prev) => {
      const next = { ...prev, ...d };
      if (d.offers)
        next.steps = next.steps.map((step) =>
          step.product && !next.offers.includes(step.product) ? { ...step, product: undefined } : step,
        );
      return next;
    });
    setProblem('');
  };
  const patch = (index: number, d: Partial<Step>) =>
    setDraft((prev) => ({ ...prev, steps: prev.steps.map((s, i) => (i === index ? { ...s, ...d } : s)) }));
  const dirty = draft !== initial;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const timed = ['fitness', 'music', 'podcast', 'gaming'].includes(draft.field);
  const missing = draft.offers.filter((id) => !desk.offers.some((o) => o.id === id));
  return (
    <form
      className={styles.stack}
      onSubmit={(e) => {
        e.preventDefault();
        if (e.currentTarget.querySelector('input[type=file]:disabled'))
          return setProblem(de ? 'Bitte warte auf den Upload.' : 'Please wait for the upload.');
        const parsed = episodeContent.safeParse(draft);
        if (!parsed.success)
          return setProblem(
            de
              ? 'Prüfe Titel, unterschiedliche Antworten und sichere HTTPS-Links.'
              : 'Check the titles, distinct poll choices and HTTPS links.',
          );
        if (
          publish &&
          !draft.steps.length &&
          !draft.question &&
          !draft.replay &&
          !draft.extra &&
          !draft.offers.length
        )
          return setProblem(
            de
              ? 'Ergänze einen Schritt, eine Abstimmung, einen Link oder ein Angebot.'
              : 'Add a step, poll, link or offer.',
          );
        save(parsed.data, publish);
      }}
    >
      <fieldset className={styles.stack} disabled={busy}>
        <section className={styles.card}>
          <div className={styles.row}>
            <h2>{prior ? (de ? 'Folge bearbeiten' : 'Edit episode') : de ? 'Neue Folge' : 'New episode'}</h2>
            <button
              className="btn quiet"
              type="button"
              onClick={() => {
                if (!dirty || confirm(de ? 'Änderungen verwerfen?' : 'Discard changes?')) cancel();
              }}
            >
              {de ? 'Abbrechen' : 'Cancel'}
            </button>
          </div>
          {prior?.sponsor && (
            <p>
              {de
                ? 'Diese Folge ist mit ' +
                  prior.sponsor +
                  ' verbunden. Wenn du den Inhalt änderst oder die Veröffentlichung zurückziehst, endet die Partnernennung. Aufzeichnung und Abstimmungsstatus kannst du separat ändern.'
                : 'This episode is linked to ' +
                  prior.sponsor +
                  '. Editing its content or unpublishing it ends the credit. You can change the replay or poll status separately.'}
            </p>
          )}
          <label>
            {de ? 'Format' : 'Format'}
            <select value={draft.field} onChange={(e) => change({ field: e.target.value as Field })}>
              {fields.map((key) => (
                <option key={key} value={key}>
                  {formats(de)[key].name} · {formats(de)[key].series}
                </option>
              ))}
            </select>
          </label>
          <label>
            {de ? 'Titel' : 'Title'}
            <input
              required
              maxLength={100}
              value={draft.title}
              placeholder={f.example}
              onChange={(e) => change({ title: e.target.value })}
            />
          </label>
          <label>
            {de ? 'Einleitung' : 'Introduction'}
            <textarea
              rows={3}
              maxLength={1800}
              value={draft.intro}
              onChange={(e) => change({ intro: e.target.value })}
            />
          </label>
          <Picture
            label={de ? 'Titelbild' : 'Cover'}
            image={draft.cover}
            set={(cover) => change({ cover })}
          />
          <label>
            {de
              ? 'Aufzeichnung · YouTube, Twitch, Vimeo oder HTTPS-Link'
              : 'Replay · YouTube, Twitch, Vimeo or HTTPS link'}
            <input
              type="url"
              placeholder="https://"
              maxLength={1000}
              value={draft.replay}
              onChange={(e) => change({ replay: e.target.value })}
            />
          </label>
          <label>
            {de
              ? 'Ergänzender Beitrag · es gelten dessen Zugriffsregeln'
              : 'Related post · existing access rules apply'}
            <select value={draft.extra ?? ''} onChange={(e) => change({ extra: e.target.value || null })}>
              <option value="">—</option>
              {desk.posts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
        </section>
        <section className={styles.card}>
          <h2>{f.series}</h2>
          {draft.field === 'cooking' && (
            <label>
              {de ? 'Portionen im Grundrezept' : 'Base servings'}
              <input
                type="number"
                min={1}
                max={50}
                value={draft.servings || ''}
                required
                onChange={(e) => change({ servings: Number(e.target.value) })}
              />
            </label>
          )}
          {draft.steps.map((s, i) => (
            <section key={i} className={styles.sub}>
              <div className={styles.row}>
                <b>
                  {f.unit} {i + 1}
                </b>
                <div className={styles.actions}>
                  {i > 0 && (
                    <button
                      className="btn"
                      type="button"
                      aria-label={de ? 'Nach oben' : 'Move up'}
                      onClick={() => {
                        const steps = [...draft.steps];
                        steps.splice(i, 1);
                        steps.splice(i - 1, 0, s);
                        change({ steps });
                      }}
                    >
                      ↑
                    </button>
                  )}
                  <button
                    className="btn quiet"
                    type="button"
                    onClick={() => change({ steps: draft.steps.filter((_, n) => n !== i) })}
                  >
                    {de ? 'Entfernen' : 'Remove'}
                  </button>
                </div>
              </div>
              <label>
                {f.unit}
                <input
                  required
                  maxLength={100}
                  value={s.title}
                  onChange={(e) => patch(i, { title: e.target.value })}
                />
              </label>
              {['cooking', 'fitness', 'travel', 'beauty'].includes(draft.field) && (
                <div className={styles.columns}>
                  <label>
                    {de ? 'Menge' : 'Quantity'}
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step="any"
                      value={s.amount || ''}
                      onChange={(e) => patch(i, { amount: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    {de ? 'Einheit' : 'Unit'}
                    <input
                      value={s.unit}
                      maxLength={24}
                      onChange={(e) => patch(i, { unit: e.target.value })}
                    />
                  </label>
                </div>
              )}
              <label>
                {de ? 'Beschreibung' : 'Description'}
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={s.note}
                  onChange={(e) => patch(i, { note: e.target.value })}
                />
              </label>
              {draft.field === 'travel' && (
                <>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={!!s.location}
                      onChange={(e) => patch(i, { location: e.target.checked ? [0, 0] : undefined })}
                    />
                    {de ? 'Auf der Route markieren' : 'Mark on route'}
                  </label>
                  {s.location && (
                    <div className={styles.columns}>
                      <label>
                        {de ? 'Breitengrad' : 'Latitude'}
                        <input
                          type="number"
                          step="any"
                          min={-90}
                          max={90}
                          required
                          defaultValue={s.location[0]}
                          onChange={(e) => patch(i, { location: [Number(e.target.value), s.location![1]] })}
                        />
                      </label>
                      <label>
                        {de ? 'Längengrad' : 'Longitude'}
                        <input
                          type="number"
                          step="any"
                          min={-180}
                          max={180}
                          required
                          defaultValue={s.location[1]}
                          onChange={(e) => patch(i, { location: [s.location![0], Number(e.target.value)] })}
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
              {draft.field === 'dev' && (
                <label>
                  {de ? 'Projektstatus' : 'Project status'}
                  <select
                    value={s.phase ?? 'planned'}
                    onChange={(e) => patch(i, { phase: e.target.value as Step['phase'] })}
                  >
                    <option value="planned">{de ? 'Geplant' : 'Planned'}</option>
                    <option value="building">{de ? 'In Arbeit' : 'In progress'}</option>
                    <option value="done">{de ? 'Veröffentlicht' : 'Released'}</option>
                  </select>
                </label>
              )}
              {!!desk.offers.length && (
                <label>
                  {de ? 'Angebot direkt verknüpfen' : 'Link an offer'}
                  <select
                    value={s.product ?? ''}
                    onChange={(e) => {
                      const product = e.target.value || undefined;
                      if (product && !draft.offers.includes(product))
                        change({ offers: [...draft.offers, product] });
                      patch(i, { product });
                    }}
                  >
                    <option value="">—</option>
                    {desk.offers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {timed && (
                <label>
                  {draft.field === 'fitness'
                    ? de
                      ? 'Timer in Sekunden'
                      : 'Timer in seconds'
                    : de
                      ? 'Zeitmarke in Sekunden'
                      : 'Timestamp in seconds'}
                  <input
                    type="number"
                    min={0}
                    max={86400}
                    placeholder="0"
                    value={s.seconds || ''}
                    onChange={(e) => patch(i, { seconds: Number(e.target.value) })}
                  />
                </label>
              )}
              <label>
                {f.link}
                <input
                  type="url"
                  placeholder="https://"
                  maxLength={1000}
                  value={s.link}
                  onChange={(e) => patch(i, { link: e.target.value })}
                />
              </label>
              <Picture label={de ? 'Bild' : 'Image'} image={s.image} set={(image) => patch(i, { image })} />
            </section>
          ))}
          <button
            type="button"
            className="btn"
            disabled={draft.steps.length >= 40}
            onClick={() => change({ steps: [...draft.steps, { ...emptyStep }] })}
          >
            + {f.unit}
          </button>
        </section>
        <section className={styles.card}>
          <h2>{de ? 'Abstimmung' : 'Poll'}</h2>
          {locked && (
            <small>
              {de
                ? 'Nach der ersten Stimme bleiben Frage und Antworten fest.'
                : 'Question and answers lock after the first vote.'}
            </small>
          )}
          {draft.choices.length ? (
            <>
              <label>
                {de ? 'Frage' : 'Question'}
                <input
                  required
                  maxLength={180}
                  disabled={locked}
                  value={draft.question}
                  placeholder={f.question}
                  onChange={(e) => change({ question: e.target.value })}
                />
              </label>
              {draft.choices.map((answer, i) => (
                <div className={styles.row} key={i}>
                  <input
                    aria-label={(de ? 'Antwort ' : 'Choice ') + (i + 1)}
                    required
                    maxLength={100}
                    disabled={locked}
                    value={answer}
                    onChange={(e) =>
                      change({ choices: draft.choices.map((v, n) => (n === i ? e.target.value : v)) })
                    }
                  />
                  {!locked && draft.choices.length > 2 && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => change({ choices: draft.choices.filter((_, n) => n !== i) })}
                    >
                      {de ? 'Entfernen' : 'Remove'}
                    </button>
                  )}
                </div>
              ))}
              {!locked && (
                <div className={styles.row}>
                  <button
                    type="button"
                    className="btn"
                    disabled={draft.choices.length >= 6}
                    onClick={() => change({ choices: [...draft.choices, ''] })}
                  >
                    + {de ? 'Antwort' : 'Choice'}
                  </button>
                  <button
                    type="button"
                    className="btn quiet"
                    onClick={() => change({ question: '', choices: [], closed: false })}
                  >
                    {de ? 'Abstimmung entfernen' : 'Remove poll'}
                  </button>
                </div>
              )}
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={draft.closed}
                  onChange={(e) => change({ closed: e.target.checked })}
                />
                {de ? 'Abstimmung beenden' : 'Close voting'}
              </label>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => change({ question: '', choices: ['', ''] })}>
              {de ? 'Frage hinzufügen' : 'Ask a question'}
            </button>
          )}
        </section>
        <section className={styles.card}>
          <h2>{de ? 'Produkte und Mitgliedschaften' : 'Products and memberships'}</h2>
          <p>
            {de
              ? 'Diese Auswahl erscheint auf der Folge und steht in der Live-Regie bereit.'
              : 'Select what to show on this page and in your live controls.'}
          </p>
          {desk.offers.map((o) => (
            <label key={o.id} className={styles.check}>
              <input
                type="checkbox"
                checked={draft.offers.includes(o.id)}
                onChange={(e) =>
                  change({
                    offers: e.target.checked
                      ? [...draft.offers, o.id]
                      : draft.offers.filter((id) => id !== o.id),
                  })
                }
              />
              {o.name}
              <Price offer={o} />
            </label>
          ))}
          {!!missing.length && (
            <button
              type="button"
              className="btn"
              onClick={() => change({ offers: draft.offers.filter((id) => !missing.includes(id)) })}
            >
              {de ? 'Nicht mehr verfügbare Angebote entfernen' : 'Remove unavailable offers'}
            </button>
          )}
          <a href="/studio/angebote" target="_blank" rel="noreferrer">
            {de ? 'Angebote verwalten' : 'Manage offers'} ↗
          </a>
          {!desk.paid && (
            <p>
              {de
                ? 'Die Angebote werden nach Freigabe der Auszahlung sichtbar.'
                : 'Offers appear once payouts are enabled.'}
            </p>
          )}
        </section>
        <section className={styles.card}>
          <label className={styles.check}>
            <input
              type="checkbox"
              disabled={!desk.online && !publish}
              checked={publish}
              onChange={(e) => setPublish(e.target.checked)}
            />
            {de ? 'Auf meiner öffentlichen Seite zeigen' : 'Show on my public page'}
          </label>
          <p>
            {!desk.online
              ? de
                ? 'Veröffentliche zuerst deine Creator-Seite.'
                : 'Publish your creator page first.'
              : de
                ? 'Die Folge selbst ist öffentlich. Exklusive Inhalte gehören in den verknüpften Beitrag.'
                : 'The episode itself is public. Keep exclusive content in the linked post.'}
          </p>
          {problem && <p role="alert">{problem}</p>}
          <button className="btn primary">
            {publish ? (de ? 'Veröffentlichen' : 'Publish') : de ? 'Als Entwurf speichern' : 'Save draft'}
          </button>
        </section>
      </fieldset>
    </form>
  );
}
