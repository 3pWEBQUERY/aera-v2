'use client';
import { DEFAULT_COVER_CROP, type CoverCrop } from '@aera/core/page';
import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { coverStyle, moveCover, type Point } from '@/lib/cover-crop';
import { mediaPath } from '@/lib/images';
import type { ApiImage } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Sheet } from './sheet';

export type ImageDraft = Pick<ApiImage, 'media_id' | 'crop'>;

const directions = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

function gesture(points: Map<number, Point>) {
  const [a, b] = [...points.values()];
  if (!a) return null;
  if (!b) return { center: a, span: 0 };
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    span: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

export function ImageEditor({
  draft,
  title,
  saveLabel,
  frame,
  onSave,
  onClose,
}: {
  draft: ImageDraft;
  title?: string;
  saveLabel?: string;
  /** Ohne Bildrahmen gilt die runde Profilbildvorschau. */
  frame?: RefObject<HTMLSpanElement | null>;
  onSave: (crop: CoverCrop) => Promise<void>;
  onClose: () => void;
}) {
  const area = useMessages().area;
  const t = area.cover;
  const { pending, error, run } = useAction();
  const [crop, setCrop] = useState(draft.crop ?? DEFAULT_COVER_CROP);
  const [ratio, setRatio] = useState(1);
  const [image, setImage] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const contacts = useRef(new Map<number, Point>());
  const start = useRef<{ crop: CoverCrop; center: Point; span: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Die Fläche auf der echten Seite bestimmt den Ausschnitt, auch nach einer Drehung des Geräts.
  useLayoutEffect(() => {
    const element = frame?.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width && height) setRatio(width / height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame]);

  function position(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function restart() {
    const next = gesture(contacts.current);
    start.current = next && { ...next, crop };
    setDragging(!!next);
  }
  function drag(event: PointerEvent<HTMLDivElement>) {
    const origin = start.current;
    if (!image || !origin || !contacts.current.has(event.pointerId)) return;
    contacts.current.set(event.pointerId, position(event));
    const now = gesture(contacts.current)!;
    const zoom = origin.span ? (origin.crop.zoom * now.span) / origin.span : origin.crop.zoom;
    setCrop(
      moveCover(
        origin.crop,
        event.currentTarget.getBoundingClientRect(),
        image,
        origin.center,
        now.center,
        zoom,
      ),
    );
  }
  function adjust(zoom: number, delta: Point = { x: 0, y: 0 }) {
    if (!image || !preview.current) return;
    const rect = preview.current.getBoundingClientRect();
    const center = { x: rect.width / 2, y: rect.height / 2 };
    const to = { x: center.x + delta.x * rect.width * 0.04, y: center.y + delta.y * rect.height * 0.04 };
    setCrop((current) => moveCover(current, rect, image, center, to, zoom));
  }
  const save = () => {
    if (!image) return;
    void run('save', async () => {
      await onSave(crop);
      onClose();
    });
  };

  return createPortal(
    <Sheet
      title={title ?? (frame ? t.adjust : area.avatar.adjust)}
      onClose={() => !pending && onClose()}
      onSubmit={save}
      footer={
        <>
          <button
            type="button"
            className="btn quiet start"
            aria-label={t.reset}
            title={t.reset}
            onClick={() => setCrop(DEFAULT_COVER_CROP)}
          >
            <Icon name="rewind" size={18} />
            <span>{t.reset}</span>
          </button>
          <button type="button" className="btn" disabled={!!pending} onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn primary" disabled={!image || !!pending}>
            {pending ? area.saving : (saveLabel ?? area.save)}
          </button>
        </>
      }
    >
      <div className="crop-stage">
        <div className="crop-space">
          <div
            ref={preview}
            className="crop-preview"
            data-round={!frame || undefined}
            data-dragging={dragging || undefined}
            style={{ aspectRatio: ratio, width: `min(100cqw, ${ratio * 100}cqh)` }}
            tabIndex={0}
            role="group"
            aria-label={t.move}
            aria-describedby="crop-hint"
            onKeyDown={(event) => {
              const direction = (Object.keys(directions) as (keyof typeof directions)[]).find(
                (key) => 'arrow' + key === event.key.toLowerCase(),
              );
              if (!direction) return;
              event.preventDefault();
              adjust(crop.zoom, directions[direction]);
            }}
            onPointerDown={(event) => {
              if (!image || event.button !== 0 || contacts.current.size >= 2) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              contacts.current.set(event.pointerId, position(event));
              restart();
            }}
            onPointerMove={drag}
            onLostPointerCapture={(event) => {
              if (contacts.current.delete(event.pointerId)) restart();
            }}
          >
            <img
              alt=""
              draggable={false}
              src={mediaPath(draft.media_id)}
              style={coverStyle(crop)}
              onLoad={({ currentTarget }) =>
                setImage({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })
              }
              onError={() => setFailed(true)}
            />
            {!image && <p role="status">{failed ? t.failed : area.uploading}</p>}
          </div>
        </div>
        <p id="crop-hint">{t.hint}</p>
      </div>
      <div className="crop-controls">
        <div className="crop-zoom">
          <button
            type="button"
            className="icon-btn"
            aria-label={t.smaller}
            title={t.smaller}
            disabled={crop.zoom === 100}
            onClick={() => adjust(crop.zoom - 10)}
          >
            <Icon name="minus" />
          </button>
          <input
            type="range"
            min={100}
            max={400}
            value={crop.zoom}
            aria-label={t.zoom}
            aria-valuetext={crop.zoom + '%'}
            onChange={(event) => adjust(event.target.valueAsNumber)}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={t.larger}
            title={t.larger}
            disabled={crop.zoom === 400}
            onClick={() => adjust(crop.zoom + 10)}
          >
            <Icon name="plus" />
          </button>
          <span>{crop.zoom}%</span>
        </div>
        <div className="crop-arrows" role="group" aria-label={t.move}>
          {(['left', 'up', 'down', 'right'] as const).map((key) => (
            <button
              type="button"
              key={key}
              className="icon-btn"
              aria-label={t[key]}
              title={t[key]}
              onClick={() => adjust(crop.zoom, directions[key])}
            >
              <Icon name={key} />
            </button>
          ))}
        </div>
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>,
    document.body,
  );
}
