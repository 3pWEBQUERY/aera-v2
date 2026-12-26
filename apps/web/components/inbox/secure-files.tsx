'use client';
import { openFile, sealFile, type SecretFile } from '@aera/core/group-seal';
import { ATTACHMENTS_MAX, FAN_FILE_MAX_BYTES } from '@aera/core/inbox';
import { FILE_ENDINGS } from '@aera/core/uploads';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { api } from '@/lib/api';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import type { Money } from '@/lib/types';
import { AttachmentPrice, salePrice, type AttachOptions } from './attachments';
import { Composer } from './thread';

const allowed = (name: string) =>
  !/[\u202a-\u202e\u2066-\u2069/\\]/.test(name) &&
  FILE_ENDINGS.includes(/\.([^.]+)$/.exec(name.toLowerCase())?.[1] ?? '');
const filesPath = (group: string) =>
  group.startsWith('dm:')
    ? '/conversations/' + group.slice(3) + '/files'
    : '/inbox/groups/' + group + '/files';

export function SecureWriter({
  group,
  send,
  attach,
  ...props
}: Omit<ComponentProps<typeof Composer>, 'files' | 'send'> & {
  group: string;
  attach?: AttachOptions;
  send: (text: string, files: SecretFile[], price?: Money) => Promise<boolean>;
}) {
  const t = useMessages().inbox;
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [paid, setPaid] = useState(false);
  const [price, setPrice] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [uploading, setUploading] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const disabled = props.busy || uploading;
  const cancel = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => cancel.current?.abort(), []);
  const submit = async (body: object) => {
    if (cancel.current) return false;
    const sale =
      attach && salePrice(files.length > 0 && paid && attach.sale === 'open', price, attach.currency);
    if (attach && sale === undefined) {
      setInvalid(true);
      document.getElementById('unlock-price')?.focus();
      return false;
    }
    const controller = new AbortController();
    cancel.current = controller;
    setUploading(true);
    setError('');
    try {
      const attached: SecretFile[] = [];
      for (const file of files) {
        const { id, url } = await api<{ id: string; url: string }>('POST', filesPath(group), {
          bytes: file.size + 16,
        });
        const { secret, bytes } = await sealFile(group, id, file);
        const res = await fetch(url, {
          method: 'PUT',
          headers: { 'content-type': 'application/octet-stream' },
          body: bytes,
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (!res.ok) throw Error('upload');
        attached.push(secret);
      }
      controller.signal.throwIfAborted();
      const ok = await send('body' in body ? String(body.body) : '', attached, sale ?? undefined);
      if (ok) {
        setFiles([]);
        setPaid(false);
        setPrice('');
        setInvalid(false);
      }
      return ok;
    } catch {
      if (!controller.signal.aborted) setError(t.groups.fileError);
      return false;
    } finally {
      setUploading(false);
      cancel.current = undefined;
    }
  };
  return (
    <Composer
      {...props}
      send={submit}
      error={error || props.error}
      files={
        props.pay
          ? undefined
          : {
              busy: uploading,
              some: files.length > 0,
              row: (
                <>
                  <input
                    ref={field}
                    type="file"
                    hidden
                    multiple
                    data-testid="message-file"
                    accept={FILE_ENDINGS.map((ext) => '.' + ext).join(',')}
                    onChange={(e) => {
                      const added = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      if (added.some((f) => f.size > FAN_FILE_MAX_BYTES)) return setError(t.attachTooLarge);
                      if (
                        files.length + added.length > ATTACHMENTS_MAX ||
                        added.some((f) => !allowed(f.name) || !f.size || f.name.length > 200)
                      )
                        return setError(t.groups.fileError);
                      setError('');
                      setFiles([...files, ...added]);
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.attach}
                    disabled={disabled || files.length >= ATTACHMENTS_MAX}
                    onClick={() => (attach?.wait ? setError(attach.wait) : field.current?.click())}
                  >
                    <Icon name="plus" />
                  </button>
                </>
              ),
              list: files.length > 0 && (
                <>
                  <ul className="chosen-files" aria-label={t.attached}>
                    {files.map((file, i) => (
                      <li key={i}>
                        <Icon name="lock" size={16} />
                        <span className="clip">{file.name}</span>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={disabled}
                          aria-label={t.detach(file.name)}
                          onClick={() => setFiles(files.filter((_, index) => index !== i))}
                        >
                          <Icon name="close" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  {attach && (
                    <AttachmentPrice
                      sale={attach.sale}
                      currency={attach.currency}
                      paid={paid}
                      price={price}
                      invalid={invalid}
                      onPaid={setPaid}
                      onPrice={(v) => {
                        setInvalid(false);
                        setPrice(v);
                      }}
                    />
                  )}
                  {uploading && (
                    <button type="button" className="btn small" onClick={() => cancel.current?.abort()}>
                      {t.uploadStop}
                    </button>
                  )}
                </>
              ),
            }
      }
    />
  );
}

export function SecureFile({ group, file }: { group: string; file: SecretFile }) {
  const t = useMessages().inbox;
  const image = /^image\/(png|jpeg|gif|webp|avif)$/.test(file.type);
  const video = /^video\/(mp4|webm|quicktime)$/.test(file.type);
  const audio = /^audio\/(mpeg|mp4|ogg|wav|flac|aac)$/.test(file.type);
  const [load, setLoad] = useState((image || video || audio) && file.bytes < 8 * 1024 * 1024);
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!load) return;
    let active = true,
      object = '';
    const controller = new AbortController();
    async function get() {
      if (!allowed(file.name)) throw Error('filename');
      const link = await api<{ url: string }>('GET', filesPath(group) + '/' + file.id);
      const res = await fetch(link.url, {
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) throw Error('file');
      const data = await openFile(group, file, await res.arrayBuffer());
      if (!active) return;
      object = URL.createObjectURL(
        new Blob([data], { type: image || video || audio ? file.type : 'application/octet-stream' }),
      );
      setUrl(object);
    }
    get().catch(() => {
      if (active) {
        setFailed(true);
        setLoad(false);
      }
    });
    return () => {
      active = false;
      controller.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [file, group, load, image, video, audio]);
  return (
    <div className="private-file">
      {url ? (
        <>
          {image && <img src={url} alt={t.sentImage(file.name)} />}
          {video && <video controls src={url} playsInline aria-label={file.name} />}
          {audio && <audio controls src={url} aria-label={file.name} />}
          <a download={file.name} href={url}>
            <Icon name="lock" size={14} />
            {file.name}
          </a>
        </>
      ) : (
        <button
          className="btn small"
          type="button"
          disabled={load}
          onClick={() => {
            setFailed(false);
            setLoad(true);
          }}
        >
          <Icon name="lock" size={14} />
          {failed ? t.retry : file.name}
        </button>
      )}
      {failed && <small role="alert">{t.groups.fileError}</small>}
    </div>
  );
}
