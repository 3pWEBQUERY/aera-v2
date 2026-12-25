'use client';
import type { Goods } from '@aera/core/shop';
import { GoodsEditor, newGoods } from '../shop/goods-editor';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { LICENSE_KEY_MAX, LICENSE_KEYS_BATCH, PRODUCT_FILES_MAX, PRODUCT_TEXT_MAX } from '@aera/core/page';
import { FILE_ENDINGS } from '@aera/core/uploads';
import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { goodsErrors, priceHint, productFieldErrors, type ProductErrors } from '@/lib/product-errors';
import { useProductShipping, useText } from '../shop/fields';
import { fileSize } from '@/lib/files';
import { mediaPath } from '@/lib/images';
import { salesFields } from '@/lib/sales';
import type { MediaItem, Price, Product } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { NameField } from './offer-editors';
import { OtherPrices, otherPriceForm, readOtherPrices } from './other-prices';
import { OncePrice, useOncePrice, type PriceForm } from './sales-fields';
import { Confirm, Sheet } from './sheet';

const priceInput = ({ currency, model, amount_minor, suggested_minor, billing_interval }: Price) => ({
  currency,
  model,
  amount_minor,
  suggested_minor,
  billing_interval,
});

function fieldValue(values: unknown, path: string) {
  let current = values;
  for (const key of path.split('.')) {
    if (!current || typeof current !== 'object' || !Object.hasOwn(current, key)) return;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Editor für Dateien, Lizenzschlüssel und physische Produkte. */
export function ProductEditor({ id }: { id?: string }) {
  const messages = useMessages();
  const t = messages.area;
  const e = t.editor;
  const { data, close, say, refresh } = useArea();
  const { creator } = data;
  const product = data.products.find((x) => x.id === id);
  const [goods, setGoods] = useState<Goods | undefined>(product?.goods);
  const text = useText();
  const physicalTitle = text('Physisches Produkt', 'Physical product');
  const live = product?.status === 'published';
  const blocked = product?.status === 'blocked';
  const shipping = useProductShipping(!product || !!product.goods);
  const ready = shipping.value?.ready;
  const shippingHint = shipping.error
    ? text('Der Versandstatus konnte nicht geladen werden.', 'Could not load shipping settings.')
    : !shipping.value
      ? text('Versand wird geprüft …', 'Checking shipping settings…')
      : text(
          'Speichere zuerst ein Versandprofil oder eine Abholung. Danach kannst du physische Produkte anlegen und veröffentlichen.',
          'Save a shipping or pickup profile before creating and publishing physical products.',
        );

  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [cover, setCover] = useState(product?.cover?.media_id ?? null);
  const [licensed, setLicensed] = useState(product?.kind === 'license_key');
  const [files, setFiles] = useState<Pick<MediaItem, 'id' | 'file_name' | 'size_bytes'>[]>(
    product?.files ?? [],
  );
  const [keys, setKeys] = useState('');
  const [price, setPrice] = useState<PriceForm>(() =>
    salesFields({ prices: product?.prices }, [], creator.default_currency),
  );
  const once = useOncePrice(price);
  const [others, setOthers] = useState(() => otherPriceForm(product?.prices ?? [], creator.default_currency));
  const [attempt, setAttempt] = useState<'draft' | 'publish' | null>(null);
  const values = { name, description, cover, files, keys, goods, ...price };
  const [rejected, setRejected] = useState<{ values: typeof values; errors: ProductErrors }>();
  const feedback = useRef<HTMLDivElement>(null);
  const [focusRequest, requestErrorFocus] = useReducer((n: number) => n + 1, 0);
  const [dirty, setDirty] = useState(false);
  const [clearing, setClearing] = useState(false);
  const { run, pending, error, setError } = useAction();
  const picture = useUpload('public_image');
  const upload = useUpload('product');
  const busy = picture.busy || upload.busy;
  const saved = useRef(product?.id);
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setError('');
    };
  const newKeys = keys
    .split('\n')
    .map((key) => key.trim())
    .filter(Boolean);
  const stock = (product?.license_keys_left ?? 0) + (product?.license_keys_used ?? 0);

  const other = readOtherPrices(goods ? {} : others, price.free);
  // Beim Wechsel des Feldtyps bleiben Optionen im Editor erhalten. Nur sichtbare Optionen mitsenden.
  const payload = goods && {
    ...goods,
    options: goods.options.map((o) => (o.kind === 'choice' ? o : { ...o, choices: [] })),
  };
  function validate(finish: boolean): ProductErrors {
    const next: ProductErrors = { ...once.errors(finish) };
    if (next.price) next.price = priceHint(creator.default_currency, text);
    if (!name.trim()) next.name = e.productNameMissing;
    if (finish && !goods && !licensed && !files.length) next.files = e.productFilesMissing;
    if (licensed && finish && !stock && !newKeys.length) next.keys = e.keysMissing;
    if (licensed && newKeys.some((key) => key.length > LICENSE_KEY_MAX))
      next.keys = e.keysTooLong(LICENSE_KEY_MAX);
    if (payload) Object.assign(next, goodsErrors(payload, creator.default_currency, text));
    if (goods && !ready && (!product || (finish && !live))) next.shipping = shippingHint;
    return next;
  }
  const errors = attempt ? validate(attempt === 'publish') : {};
  // Eine Änderung an einem anderen Feld behebt keinen Fehler des Servers.
  if (rejected) {
    for (const [path, message] of Object.entries(rejected.errors)) {
      if (fieldValue(rejected.values, path) === fieldValue(values, path)) errors[path] ??= message;
    }
  }
  const wrong = attempt ? other.wrong : [];
  const count = Object.keys(errors).length + wrong.length;

  function focusFirst() {
    const field = feedback.current?.closest('form')?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!field) return;
    const panel = field.closest('details');
    if (panel) panel.open = true;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center', inline: 'nearest' });
  }

  // Nach einer Serverantwort kann der nächste Frame noch das alte Formular zeigen.
  // Erst nach dem Rendern fokussieren und nur einmal pro fehlgeschlagenem Versuch.
  useLayoutEffect(() => {
    if (focusRequest) focusFirst();
  }, [focusRequest]);

  function submit(finish: boolean) {
    if (busy || blocked || pending) return;
    setAttempt(finish ? 'publish' : 'draft');
    setRejected(undefined);
    setError('');
    if (Object.keys(validate(finish)).length || other.wrong.length) {
      requestErrorFocus();
      return;
    }
    void run('save', async () => {
      try {
        await save(finish);
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'invalid_input') throw err;
        if (err.fields.shipping) {
          shipping.refresh();
          requestErrorFocus();
          return;
        }
        setRejected({
          values,
          errors: productFieldErrors(
            Object.keys(err.fields).length ? err.fields : { form: err.code },
            goods,
            creator.default_currency,
            text,
          ),
        });
        requestErrorFocus();
      }
    });
  }

  async function save(finish: boolean) {
    const body = {
      goods: payload,
      kind: goods
        ? goods.mode === 'made'
          ? 'custom'
          : 'physical'
        : licensed
          ? 'license_key'
          : files.length > 1
            ? 'file_bundle'
            : 'file',
      name: name.trim(),
      description: description.trim() || null,
      cover_media_id: cover,
      file_media_ids: goods ? [] : files.map((file) => file.id),
      prices: once.price
        .flatMap((main) => [main, ...other.prices.map((p) => ({ ...main, ...p }))])
        .map(priceInput),
    };
    // Scheitert ein späterer Schritt, legt ein neuer Versuch kein zweites Produkt an.
    const { id } = await (saved.current
      ? api<Product>('PATCH', `/products/${saved.current}`, body)
      : api<Product>('POST', '/products', body));
    saved.current = id;
    let duplicates = 0;
    if (licensed) {
      for (let i = 0; i < newKeys.length; i += LICENSE_KEYS_BATCH) {
        const added = await api<{ duplicates: number }>('POST', `/products/${id}/license-keys`, {
          keys: newKeys.slice(i, i + LICENSE_KEYS_BATCH),
        });
        duplicates += added.duplicates;
      }
    }
    // Zuletzt, denn ohne Schlüssel gäbe es nichts zu liefern.
    if (finish && !live) await api('PATCH', `/products/${id}`, { status: 'published' });
    close();
    refresh();
    say(
      [
        live
          ? e.saved
          : !finish
            ? e.draftSaved
            : creator.status === 'published' && data.state.paid_offers_visible
              ? e.productLive
              : e.productReady,
        duplicates > 0 && e.keysDuplicate(duplicates),
      ]
        .filter(Boolean)
        .join(' '),
    );
  }

  const setStatus = (status: string) => api('PATCH', `/products/${product!.id}`, { status });
  const hide = () =>
    run('hide', async () => {
      await setStatus('draft');
      close();
      refresh();
      say(e.productHidden, () => void setStatus('published').then(refresh, () => {}));
    });
  const remove = () =>
    run('delete', async () => {
      await api('DELETE', `/products/${product!.id}`);
      close();
      refresh();
      say(e.productDeleted, () => void setStatus(product!.status).then(refresh, () => {}));
    });

  return (
    <Sheet
      title={product ? e.productTitle : e.newProduct}
      dirty={dirty}
      onSubmit={() => submit(true)}
      side={
        <>
          <fieldset>
            <legend>{e.price}</legend>
            <OncePrice
              required
              fixed={!!goods}
              id="product"
              value={price}
              errors={errors}
              onChange={(part) => change(setPrice)({ ...price, ...part })}
            />
            {live && <p className="sub">{e.productPriceNote}</p>}
          </fieldset>
          {!goods && (
            <OtherPrices
              value={others}
              main={price}
              free={price.free}
              wrong={wrong}
              onChange={change(setOthers)}
            />
          )}
          {!data.state.paid_offers_visible && <p className="sub">{e.productPayoutFirst}</p>}
        </>
      }
      footer={
        <>
          {product && !blocked && (
            <button type="button" className="btn quiet start" onClick={remove}>
              {e.deleteProduct}
            </button>
          )}
          <div ref={feedback} className="product-feedback err" role="alert">
            {!clearing &&
              (error ||
                errors.form ||
                (count > 0 && (
                  <button className="product-jump" type="button" onClick={focusFirst}>
                    {count === 1
                      ? text('1 Feld prüfen', 'Check 1 field')
                      : text(`${count} Felder prüfen`, `Check ${count} fields`)}
                  </button>
                )))}
          </div>
          {!blocked && (
            <>
              <button
                type="button"
                className="btn"
                aria-disabled={pending !== null || busy}
                onClick={() => (live ? hide() : submit(false))}
              >
                {live ? e.productHide : e.saveDraft}
              </button>
              <button className="btn primary" aria-disabled={pending !== null || busy}>
                {live ? t.save : e.publish}
              </button>
            </>
          )}
        </>
      }
    >
      {blocked && <p className="notice">{e.productBlocked}</p>}
      <p className="sub product-hint">
        <span aria-hidden="true">*</span> {text('Pflichtfelder zum Veröffentlichen.', 'Required to publish.')}
        {!live && ' '}
        {!live &&
          (goods
            ? text('Im Entwurf kannst du den Preis offenlassen.', 'You can leave the price blank in a draft.')
            : licensed
              ? text(
                  'Im Entwurf kannst du Preis und Schlüssel offenlassen.',
                  'You can omit the price and keys in a draft.',
                )
              : text(
                  'Im Entwurf kannst du Preis und Dateien weglassen.',
                  'You can omit the price and files in a draft.',
                ))}
      </p>
      <NameField
        required
        max={60}
        label={e.productName}
        value={name}
        error={errors.name}
        onChange={change(setName)}
      />
      <fieldset>
        <legend>{e.goods}</legend>
        {errors.kind && (
          <p className="err" tabIndex={-1} aria-invalid="true">
            {errors.kind}
          </p>
        )}
        {live || product?.sold || product?.goods ? (
          <p>
            {goods ? physicalTitle : licensed ? e.goodsKeys : e.goodsFiles}
            <span className="sub block">{e.goodsFixed}</span>
          </p>
        ) : (
          <div className="radios">
            {[false, true].map((kind) => (
              <label key={String(kind)}>
                <input
                  type="radio"
                  name="goods"
                  checked={!goods && licensed === kind}
                  onChange={() => {
                    setRejected(undefined);
                    change(setGoods)(undefined);
                    change(setLicensed)(kind);
                  }}
                />
                {kind ? e.goodsKeys : e.goodsFiles}
              </label>
            ))}
            {!product && (
              <label>
                <input
                  type="radio"
                  name="goods"
                  checked={!!goods}
                  disabled={!ready}
                  aria-describedby={!ready ? 'shipping-hint' : undefined}
                  onChange={() => {
                    setRejected(undefined);
                    change(setGoods)(newGoods());
                    setLicensed(false);
                    setPrice({ ...price, free: false });
                  }}
                />
                {physicalTitle}
              </label>
            )}
          </div>
        )}
        {(!product || goods) && !ready && (
          <div className="product-shipping">
            <p id="shipping-hint" role="status">
              {shippingHint}
            </p>
            <div className="add-row">
              <a
                className="btn small"
                href="/studio/versand"
                target="_blank"
                rel="noreferrer"
                aria-invalid={!!errors.shipping}
                aria-describedby="shipping-hint"
              >
                {text('Versand einrichten', 'Set up shipping')} ↗
              </a>
              {(shipping.value || shipping.error) && (
                <button type="button" className="btn small quiet" onClick={shipping.refresh}>
                  {text('Erneut prüfen', 'Check again')}
                </button>
              )}
            </div>
          </div>
        )}
        {goods && ready && (
          <a className="sub" href="/studio/versand" target="_blank" rel="noreferrer">
            {text('Versand bearbeiten', 'Edit shipping')} ↗
          </a>
        )}
      </fieldset>
      <div className="field">
        <label htmlFor="product-text">{e.description}</label>
        <textarea
          id="product-text"
          aria-invalid={!!errors.description}
          aria-describedby="product-text-error"
          rows={5}
          maxLength={PRODUCT_TEXT_MAX}
          value={description}
          onChange={({ target }) => change(setDescription)(target.value)}
        />
        <p className="err" id="product-text-error">
          {errors.description}
        </p>
      </div>
      <Cover error={errors.cover} value={cover} picture={picture} onChange={change(setCover)} />
      {licensed && (
        <div className="field">
          <label htmlFor="product-keys" className={!stock ? 'product-required' : undefined}>
            {e.keysNew}
          </label>
          <textarea
            id="product-keys"
            required={!stock}
            className="code"
            rows={5}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={keys}
            onChange={({ target }) => change(setKeys)(target.value)}
            aria-invalid={Boolean(errors.keys)}
            aria-describedby="product-keys-hint product-keys-error"
          />
          <p className="sub" id="product-keys-hint">
            {[
              newKeys.length ? e.keysCount(newKeys.length) : e.keysHint,
              stock > 0 && e.keysStock(product?.license_keys_left ?? 0, product?.license_keys_used ?? 0),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="err" id="product-keys-error">
            {errors.keys}
          </p>
          {/* Ist noch keiner verkauft, stünde ein Produkt im Shop danach ohne Schlüssel da. */}
          {Boolean(product?.license_keys_left) && (!live || Boolean(product?.license_keys_used)) && (
            <button type="button" className="btn small self-start" onClick={() => setClearing(true)}>
              {e.keysClear}
            </button>
          )}
        </div>
      )}
      {goods ? (
        <GoodsEditor
          g={goods}
          errors={errors}
          change={change(setGoods)}
          picture={picture}
          available={product?.available}
          warehouses={!!shipping.value?.warehouses}
        />
      ) : (
        <Files
          label={licensed ? e.productFilesExtra : e.productFiles}
          files={files}
          note={product?.sold ? e.productFilesNew : null}
          required={!licensed}
          error={errors.files}
          upload={upload}
          // Beim Hochladen mehrerer Dateien zählt der neuste Stand, nicht der beim Klick.
          onAdd={(file) => {
            setFiles((all) => [...all, file]);
            setDirty(true);
            setError('');
          }}
          onRemove={(id) => change(setFiles)(files.filter((file) => file.id !== id))}
        />
      )}
      {clearing && (
        <Confirm
          title={e.keysClearTitle}
          text={error || e.keysClearText}
          action={e.keysClear}
          pending={pending !== null}
          onClose={() => setClearing(false)}
          onConfirm={() =>
            run('clear', async () => {
              await api('DELETE', `/products/${product!.id}/license-keys`);
              setClearing(false);
              refresh();
              say(e.keysCleared);
            })
          }
        />
      )}
    </Sheet>
  );
}

export function Cover({
  error,
  value,
  picture,
  onChange,
}: {
  value: string | null;
  error?: string;
  picture: ReturnType<typeof useUpload>;
  onChange: (id: string | null) => void;
}) {
  const t = useMessages().area;
  const e = t.editor;
  const input = useRef<HTMLInputElement>(null);
  return (
    <fieldset>
      <legend>{e.productCover}</legend>
      {value && <img className="pic" src={mediaPath(value)} alt="" />}
      <div className="add-row">
        <button
          type="button"
          className="btn small"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'product-cover-error' : undefined}
          aria-disabled={picture.busy}
          onClick={() => !picture.busy && input.current?.click()}
        >
          <Icon name="art" size={16} />
          {picture.busy ? t.uploading : value ? e.productCoverChange : e.productCoverAdd}
        </button>
        {value && !picture.busy && (
          <button type="button" className="btn small" onClick={() => onChange(null)}>
            {e.productCoverRemove}
          </button>
        )}
      </div>
      <p className="err" role="alert" id={error ? 'product-cover-error' : undefined}>
        {error || picture.error}
      </p>
      <input
        ref={input}
        type="file"
        hidden
        accept={IMAGE_TYPES.join(',')}
        data-testid="product-cover"
        onChange={async ({ target }) => {
          const file = target.files?.[0];
          target.value = '';
          if (!file || !picture.valid(file)) return;
          const media = await picture.upload(file);
          if (media) onChange(media.id);
        }}
      />
    </fieldset>
  );
}

function Files({
  required,
  label,
  files,
  note,
  error,
  upload,
  onAdd,
  onRemove,
}: {
  required: boolean;
  label: string;
  files: Pick<MediaItem, 'id' | 'file_name' | 'size_bytes'>[];
  note: string | null;
  error?: string;
  upload: ReturnType<typeof useUpload>;
  onAdd: (file: Pick<MediaItem, 'id' | 'file_name' | 'size_bytes'>) => void;
  onRemove: (id: string) => void;
}) {
  const e = useMessages().area.editor;
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState('');
  const full = files.length >= PRODUCT_FILES_MAX;
  /** Alles angekommen, der Worker prüft die Datei noch. */
  const checking = upload.busy && upload.progress === 1;
  const status =
    upload.error || (checking ? e.checkingNamed(loading) : upload.busy ? e.loadingNamed(loading) : '');
  return (
    <fieldset aria-describedby="product-files-hint product-files-error">
      <legend className={required ? 'product-required' : undefined}>{label}</legend>
      <p className="sub" id="product-files-hint">
        {e.productFilesHint}
        {note && ` ${note}`}
      </p>
      {files.length > 0 && (
        <ul className="attachments">
          {files.map((file) => (
            <li key={file.id}>
              <span className="file-mark">
                <Icon name="file" />
              </span>
              <span className="field">
                <strong>{file.file_name}</strong>
                <small className="sub">{fileSize(file.size_bytes, locale)}</small>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={e.removeFile(file.file_name)}
                onClick={() => {
                  onRemove(file.id);
                  document.getElementById('product-add-file')?.focus();
                }}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {upload.busy && (
        <div className="loading">
          <progress aria-label={status} value={checking ? undefined : upload.progress} />
          {!checking && <span className="sub">{Math.round(upload.progress * 100)} %</span>}
          <button type="button" className="btn small" onClick={upload.cancel}>
            {e.stopUpload}
          </button>
        </div>
      )}
      <button
        type="button"
        id="product-add-file"
        aria-invalid={error ? true : undefined}
        aria-describedby="product-files-hint product-files-error"
        className="btn small self-start"
        aria-disabled={upload.busy || full}
        onClick={() => !upload.busy && !full && input.current?.click()}
      >
        <Icon name="plus" size={16} />
        {e.addFiles}
      </button>
      <p className="err" id="product-files-error">
        {error}
      </p>
      <p role="status" className={upload.error ? 'err' : 'sub'}>
        {status || (full ? e.filesFull(PRODUCT_FILES_MAX) : '')}
      </p>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={FILE_ENDINGS.map((ending) => `.${ending}`).join(',')}
        data-testid="product-files"
        onChange={async ({ target }) => {
          const chosen = [...(target.files ?? [])].slice(0, PRODUCT_FILES_MAX - files.length);
          target.value = '';
          // Zuerst alle prüfen, damit nicht mitten in der Reihe eine Datei scheitert.
          if (!chosen.every((file) => upload.valid(file, 'file'))) return;
          for (const file of chosen) {
            setLoading(file.name);
            const media = await upload.upload(file, 'file');
            if (!media) return;
            onAdd({ id: media.id, file_name: file.name, size_bytes: file.size });
          }
        }}
      />
    </fieldset>
  );
}
