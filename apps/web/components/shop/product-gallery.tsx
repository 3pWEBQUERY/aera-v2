'use client';

import { useRef, useState } from 'react';
import { imagePath, mediaPath } from '@/lib/images';
import type { ProductView } from '@/lib/types';
import { DialogTitle } from '../brand';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useHydrated } from '../use-hydrated';

/** Das Variantenbild kommt zuerst. Auch das Titelbild lässt sich in voller Grösse öffnen. */
export function ProductGallery({
  product,
  variant,
  showBrand,
}: {
  product: ProductView;
  variant?: string | null;
  showBrand: boolean;
}) {
  const { area, shop } = useMessages();
  const ready = useHydrated();
  const modal = useRef<HTMLDialogElement>(null);
  const [index, select] = useState(0);
  const [zoomed, zoom] = useState(false);
  const { cover, goods, name } = product;
  const ids = [
    ...new Set([variant, cover?.media_id, ...(goods?.gallery ?? [])].filter((id): id is string => !!id)),
  ];
  const current = ids[index] ?? ids[0];
  const video = goods?.video && (
    <a href={'https://www.youtube.com/watch?v=' + goods.video} target="_blank" rel="noreferrer">
      <Icon name="play" size={16} /> {shop.watchVideo}
    </a>
  );
  if (!current) {
    return (
      <div className="product-media">
        <div className="product-placeholder">
          <Icon name={goods ? 'shop' : product.kind === 'license_key' ? 'key' : 'file'} size={54} />
        </div>
        {video}
      </div>
    );
  }

  const src = (id: string) => (cover?.media_id === id ? imagePath(cover) : mediaPath(id));
  const alt = (current === cover?.media_id && cover.alt) || name;
  const multiple = ids.length > 1;
  // Derselbe Rahmen für alle Bilder, damit die Vorschaubilder beim Wechsel nicht verrutschen.
  const ratio = cover?.width && cover.height ? cover.width / cover.height : 1;
  const move = (by: number) => {
    zoom(false);
    select((i) => (i + by + ids.length) % ids.length);
  };
  return (
    <div className="product-media">
      <button
        type="button"
        className="product-photo"
        disabled={!ready}
        style={{ aspectRatio: Math.min(1.6, Math.max(2 / 3, ratio)) }}
        aria-haspopup="dialog"
        aria-label={`${area.cover.larger} · ${alt}`}
        onClick={() => modal.current?.showModal()}
      >
        <img src={src(current)} alt={alt} fetchPriority="high" />
        <span>
          <Icon name="expand" size={18} />
        </span>
      </button>
      {multiple && (
        <div className="product-thumbs" role="group" aria-label={area.editor.images}>
          {ids.map((id, i) => (
            <button
              type="button"
              key={id}
              disabled={!ready}
              aria-pressed={id === current}
              aria-label={area.editor.image(i + 1)}
              onClick={() => select(i)}
            >
              <img src={src(id)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {video}
      <dialog
        ref={modal}
        className="product-viewer"
        aria-label={name}
        onClose={() => zoom(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) modal.current?.close();
        }}
        onKeyDown={(e) => {
          if (zoomed) return;
          if (e.key === 'ArrowLeft') move(-1);
          if (e.key === 'ArrowRight') move(1);
        }}
      >
        <header>
          <DialogTitle title={name} showBrand={showBrand} />
          <button type="button" aria-label={shop.close} onClick={() => modal.current?.close()}>
            <Icon name="close" />
          </button>
        </header>
        <button
          type="button"
          className="product-zoom"
          data-zoomed={zoomed || undefined}
          aria-label={zoomed ? area.cover.smaller : area.cover.larger}
          onClick={(e) => {
            const frame = e.currentTarget;
            const rect = frame.getBoundingClientRect();
            const x = e.detail ? (e.clientX - rect.left) / rect.width : 0.5;
            const y = e.detail ? (e.clientY - rect.top) / rect.height : 0.5;
            zoom(!zoomed);
            if (!zoomed)
              requestAnimationFrame(() => {
                frame.scrollTo(
                  x * frame.scrollWidth - frame.clientWidth / 2,
                  y * frame.scrollHeight - frame.clientHeight / 2,
                );
              });
          }}
        >
          <img src={src(current)} alt={alt} />
        </button>
        {multiple && (
          <div>
            <button type="button" aria-label={shop.back} onClick={() => move(-1)}>
              <Icon name="left" />
            </button>
            <span aria-live="polite">
              {index + 1} / {ids.length}
            </span>
            <button type="button" aria-label={shop.next} onClick={() => move(1)}>
              <Icon name="right" />
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}
