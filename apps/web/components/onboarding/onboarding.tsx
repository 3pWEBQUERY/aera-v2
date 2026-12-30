'use client';
import { PRICE_MAX, PRICE_MIN, isHandle } from '@aera/core/onboarding';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { brandColors } from '@/lib/color';
import { parsePrice } from '@/lib/money';
import type { Onboarding as Data } from '@/lib/types';
import { ImageEditor, type ImageDraft } from '../area/image-editor';
import { Brand } from '../brand';
import { CreatorPage } from '../creator-page';
import { Dialog } from '../dialog';
import { useMessages, useLocale } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { birthDate, picture, previewOf, stepBody, suggestOffer, toForm, type Form } from './form';
import { GuardianForm } from './guardian-form';
import { StepAddress, type AddressErrors } from './step-address';
import { StepFeatures, StepLook, StepOffer, StepTypes, useTypeList, type OfferErrors } from './steps';
import { useSaver } from './use-saver';

type View = number | 'einwilligung';
type Errors = AddressErrors & OfferErrors;

const STEPS = 5;
const GUARDIAN_FORM = 'guardian-form';

export function Onboarding({
  userId,
  initial,
  host,
  referral,
}: {
  userId: string;
  initial: Data;
  host: string;
  /** Code aus einem Werbelink (W-2). */
  referral?: string;
}) {
  const t = useMessages();
  const o = t.onboarding;
  const de = useLocale() === 'de';
  const router = useRouter();
  const asked = useSearchParams().get('schritt');
  const [data, setData] = useState(initial);
  const [form, setForm] = useState(() => toForm(initial, t));
  const latest = useRef(form);
  const offerTouched = useRef(initial.offer !== null);
  const [errors, setErrors] = useState<Errors>({});
  const [attempt, setAttempt] = useState(0);
  const [avatarDraft, setAvatarDraft] = useState<ImageDraft | null>(null);
  const [uploads, setUploads] = useState<string[]>([]);
  const [paused, setPaused] = useState(false);
  const [preview, setPreview] = useState(false);
  const { run, pending, error, setError } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const typeList = useTypeList(form);

  const minor = data.guardian_consent_status !== 'not_required';
  const reached = Math.min(data.step, STEPS);
  const view = currentView(asked, reached, data);
  const step = view === 'einwilligung' ? 1 : view;
  const saver = useSaver(userId, step, data, (saved, next) => {
    setData(next);
    // Die Tätigkeit bestimmt die Vorbelegung der Funktionen und des Angebots.
    if (saved === 2) adopt(next);
  });
  // Ohne Anfrage an die gesetzliche Vertretung geht es nicht über Schritt 1 hinaus.
  const open = data.guardian_consent_status === 'required' ? 1 : reached;

  // Nach jedem Wechsel beginnt das Vorlesen bei der Überschrift. Beim ersten Laden bleibt der Fokus, wo er ist.
  const shown = useRef<View | 'pause'>(view);
  useEffect(() => {
    const now = paused ? 'pause' : view;
    if (shown.current === now) return;
    shown.current = now;
    heading.current?.focus();
  }, [view, paused]);

  // Die Vorschau zeigt den Abschnitt, um den es gerade geht.
  useEffect(() => {
    const box = phone.current;
    if (!box) return;
    const target =
      step === 3 || step === 5
        ? box.querySelector<HTMLElement>('[data-section=offers], [data-section=shop]')
        : null;
    box.scrollTop = target ? target.offsetTop - 150 : 0;
  }, [step]);

  function set(change: Partial<Form>) {
    const next = { ...latest.current, ...change };
    latest.current = next;
    setForm(next);
    setError('');
    setErrors((old) => ({
      ...old,
      ...('name' in change && { name: undefined }),
      ...('handle' in change && { handle: undefined }),
      ...('birth' in change && { birth: undefined }),
      ...('offer' in change && { tierName: undefined, price: undefined }),
    }));
    if ('offer' in change) offerTouched.current = true;
    if (typeof view !== 'number' || view === 1) return;
    // Während ein Bild lädt, gibt es noch nichts zu sichern; unfertige Angebote nimmt die API nicht an.
    const picture = change.cover ?? change.avatar;
    if (picture?.url.startsWith('blob:') && !picture.id) return;
    if (view === STEPS && Object.keys(checkOffer(next)).length) return;
    saver.later(stepBody(view, next));
  }

  function adopt({ features }: Data) {
    const next = { ...latest.current, features };
    if (!offerTouched.current) next.offer = suggestOffer(next.tiles, features, t);
    latest.current = next;
    setForm(next);
  }

  function go(next: View) {
    setErrors({});
    setError('');
    window.history.pushState(null, '', `/start?schritt=${next}`);
  }

  function checkAddress({ name, handle, birth }: Form): AddressErrors {
    return {
      ...(!name.trim() && { name: o.nameMissing }),
      ...(!isHandle(handle) && { handle: handle ? o.handleInvalid : o.handleMissing }),
      ...(!birthDate(birth) && { birth: o.birthInvalid }),
    };
  }
  function checkOffer({ offer }: Form): OfferErrors {
    if (offer.kind === 'tips') return {};
    const price = parsePrice(offer.price);
    return {
      ...(!offer.tierName.trim() && { tierName: o.tierNameMissing }),
      ...((price === null || price < PRICE_MIN || price > PRICE_MAX) && { price: o.priceInvalid }),
    };
  }
  function showErrors(next: Errors) {
    setErrors(next);
    const field = next.name
      ? 'name'
      : next.handle
        ? 'handle'
        : next.birth
          ? 'bday-day'
          : next.tierName
            ? 'tier-name'
            : 'price';
    document.getElementById(field)?.focus();
  }

  /** Speichert den Schritt ganz und geht weiter, bei Bedarf über die Einwilligung. */
  async function complete(target: View, body = stepBody(step, latest.current)) {
    await saver.settle();
    let next: Data;
    try {
      next = await api<Data>('PUT', `/onboarding/steps/${step}`, {
        ...body,
        ...(step === 1 && referral && { referral_code: referral }),
      });
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (err.code === 'onboarding_completed') return router.replace('/seite');
      if (err.code === 'handle_taken') {
        setAttempt((n) => n + 1);
        return showErrors({ handle: o.handleTaken(latest.current.handle) });
      }
      if (err.fields.birth_date) {
        return showErrors({ birth: err.fields.birth_date === 'too_young' ? o.tooYoung : o.birthInvalid });
      }
      throw err;
    }
    if (next.completed) {
      router.refresh();
      router.push(next.blueprint ? '/studio/serien?start=1' : '/seite');
      // Bis die nächste Seite steht, bleibt die Schaltfläche gesperrt.
      return new Promise(() => {});
    }
    setData(next);
    adopt(next);
    go(step === 1 && next.guardian_consent_status === 'required' ? 'einwilligung' : target);
  }

  function submit(target: View = step + 1) {
    const found = step === 1 ? checkAddress(form) : step === STEPS ? checkOffer(form) : {};
    if (Object.keys(found).length) return showErrors(found);
    if (uploads.length) return setError(o.imageWait);
    void run('next', () => complete(target));
  }

  /** Sprung über die Fortschrittsanzeige. Was offen ist, wird vorher gesichert. */
  function jump(target: number) {
    if (target === view) return;
    if (view === 1) return submit(target);
    void run('jump', async () => {
      await saver.settle();
      go(target);
    });
  }

  const page = previewOf(form, step);
  const [title, lead] = {
    einwilligung: [o.consentTitle, o.consentLead],
    1: [o.addressTitle, o.addressLead],
    2: [o.typeTitle, o.typeLead],
    3: [o.featureTitle, o.featureLead(typeList)],
    4: [o.lookTitle, o.lookLead],
    5: [o.offerTitle, o.offerLead],
  }[view as 1 | 2 | 3 | 4 | 5 | 'einwilligung'];

  if (paused) {
    return (
      <div className="gate-in paused">
        <Brand />
        <main className="gate-box" id="inhalt">
          <h1 tabIndex={-1} ref={heading}>
            {o.pausedTitle}
          </h1>
          <p className="lead">{o.pausedLead}</p>
          <button type="button" className="btn primary" onClick={() => setPaused(false)}>
            {o.resume}
          </button>
          <button
            type="button"
            className="btn"
            aria-disabled={pending !== null}
            onClick={() =>
              run('out', async () => {
                await api('POST', '/auth/sign-out');
                location.assign('/anmelden');
              })
            }
          >
            {o.signOut}
          </button>
          <p className="err" role="alert">
            {error}
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="ob">
      <div className="ob-form">
        <header className="ob-head">
          <Brand />
          {saver.recovery}
          <span className="save-state" role="status">
            {data.step > 1 &&
              (saver.status === 'error' ? (
                o.unsaved
              ) : saver.status === 'saving' ? (
                o.saving
              ) : (
                <>
                  <Icon name="ok" size={15} />
                  {o.saved}
                </>
              ))}
          </span>
          <button type="button" className="btn small preview-btn" onClick={() => setPreview(true)}>
            {o.preview}
          </button>
          {data.step > 1 && (
            <button
              type="button"
              className="btn small"
              onClick={() =>
                run('pause', async () => {
                  await saver.settle();
                  setPaused(true);
                })
              }
            >
              {o.later}
            </button>
          )}
        </header>
        <main className="ob-body" id="inhalt">
          <div className="ob-in">
            <nav aria-label={o.progress}>
              <p className="sub">{view === 'einwilligung' ? o.stepConsent : o.stepOf(step)}</p>
              <ol className="steps">
                {o.steps.map((label, i) => (
                  <li key={label} className={i + 1 === step ? 'now' : i + 1 <= open ? 'was' : undefined}>
                    <button
                      type="button"
                      disabled={i + 1 > open}
                      aria-current={i + 1 === step ? 'step' : undefined}
                      aria-label={`${o.stepOf(i + 1)}: ${label}`}
                      onClick={() => jump(i + 1)}
                    >
                      <span>{label}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="ob-title">
              <h1 tabIndex={-1} ref={heading}>
                {title}
              </h1>
              <p>{lead}</p>
            </div>
            {view === 'einwilligung' ? (
              <GuardianForm
                id={GUARDIAN_FORM}
                status={data.guardian_consent_status}
                onSent={() => {
                  setData((old) => ({ ...old, guardian_consent_status: 'requested' }));
                  go(2);
                }}
              />
            ) : (
              <form
                id="step-form"
                className="stack wide"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  submit();
                }}
              >
                {view === 1 && (
                  <StepAddress form={form} set={set} errors={errors} attempt={attempt} host={host} />
                )}
                {view === 2 && <StepTypes form={form} set={set} />}
                {view === 3 && <StepFeatures form={form} set={set} minor={minor} />}
                {view === 4 && (
                  <StepLook
                    onAdjust={setAvatarDraft}
                    form={form}
                    set={set}
                    onBusy={(kind, busy) =>
                      setUploads((old) => (busy ? [...old, kind] : old.filter((k) => k !== kind)))
                    }
                  />
                )}
                {view === 5 && <StepOffer form={form} set={set} errors={errors} />}
              </form>
            )}
            <p className="err" role="alert">
              {error}
            </p>
          </div>
        </main>
        {view === 4 && avatarDraft && (
          <ImageEditor
            draft={avatarDraft}
            onClose={() => setAvatarDraft(null)}
            onSave={async (avatar_crop) => {
              await saver.settle();
              const saved = await api<Data>('PUT', '/onboarding/steps/4?complete=false', {
                avatar_media_id: avatarDraft.media_id,
                avatar_crop,
              });
              saver.adopt(saved);
              setData(saved);
              latest.current = { ...latest.current, avatar: picture(saved.avatar) };
              setForm(latest.current);
            }}
          />
        )}
        <footer className="ob-foot">
          {view !== 1 && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                run('back', async () => {
                  await saver.settle();
                  go(view === 'einwilligung' || view === 2 ? 1 : view - 1);
                })
              }
            >
              {o.back}
            </button>
          )}
          <span className="right">
            {view === 2 && form.blueprint && (
              <button
                type="button"
                className="btn"
                disabled={pending !== null}
                onClick={() =>
                  run('fast', () => complete(STEPS, { ...stepBody(2, latest.current), fast: true }))
                }
              >
                {de ? 'Direkt zum Angebot' : 'Skip to offer'}
              </button>
            )}
            {view === STEPS && (
              <button
                type="button"
                className="btn"
                aria-disabled={pending !== null}
                onClick={() => run('skip', () => complete(STEPS, { kind: 'skip' }))}
              >
                {o.skip}
              </button>
            )}
            {view === 'einwilligung' && data.guardian_consent_status !== 'required' && (
              <button type="submit" form={GUARDIAN_FORM} className="btn">
                {o.guardianAgain}
              </button>
            )}
            {view === 'einwilligung' && data.guardian_consent_status !== 'required' ? (
              <button type="button" className="btn primary" onClick={() => go(2)}>
                {o.next}
              </button>
            ) : (
              <button
                type="submit"
                form={view === 'einwilligung' ? GUARDIAN_FORM : 'step-form'}
                className="btn primary"
                aria-disabled={pending !== null}
              >
                {view === 'einwilligung' ? o.guardianSend : view === STEPS ? o.finish : o.next}
              </button>
            )}
          </span>
        </footer>
      </div>
      <aside className="ob-side" style={brandColors(form.color)}>
        <div className="phone" ref={phone} role="group" aria-label={o.previewLabel} tabIndex={0}>
          <CreatorPage page={page} t={t.page} shop={t.area.sections.shop} />
        </div>
      </aside>
      {preview && (
        <Dialog title={o.previewLabel} onClose={() => setPreview(false)}>
          <div className="phone" role="group" aria-label={o.previewLabel} tabIndex={0}>
            <CreatorPage page={page} t={t.page} shop={t.area.sections.shop} />
          </div>
          <button type="button" className="btn" onClick={() => setPreview(false)}>
            {o.close}
          </button>
        </Dialog>
      )}
    </div>
  );
}

/** Schritt aus der Adresse, soweit er schon erreichbar ist; sonst der, bei dem es weitergeht. */
function currentView(asked: string | null, reached: number, data: Data): View {
  const consent = data.guardian_consent_status;
  if (asked === '1') return 1;
  if (asked === 'einwilligung' && consent !== 'not_required') return 'einwilligung';
  if (consent === 'required' && reached > 1) return 'einwilligung';
  const wanted = Number(asked);
  return Number.isInteger(wanted) && wanted >= 1 && wanted <= reached ? wanted : reached;
}
