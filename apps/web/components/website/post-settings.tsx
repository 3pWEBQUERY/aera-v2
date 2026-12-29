import { useState } from 'react';
import { GIFT_MONTHS } from '@aera/core/gifts';
import {
  entriesFor,
  selectableEntries,
  type Block,
  type Destination,
  type Website,
} from '@aera/core/website';
import { mediaPath } from '@/lib/images';
import type { Tier } from '@/lib/types';
import { Icon } from '../icons';
import { Choice, Field, Media, Move, Panel, Range, Toggle, type Images } from './fields';
import { canGift } from './gift-spotlight';

type Settings = { b: Block; update: (patch: Partial<Block>) => void };

type Gift = NonNullable<NonNullable<Website['article']>['gift']>;

export function GiftSettings({
  gift = {},
  tiers,
  images,
  on,
}: {
  gift?: Gift;
  tiers: Tier[];
  images: Images;
  on: (value: Gift) => void;
}) {
  const choices = tiers.filter(canGift);
  const missing = gift.tier && !choices.some((tier) => tier.id === gift.tier);
  const set = (patch: Gift) => on({ ...gift, ...patch });
  return (
    <Panel title="Mitgliedschaft verschenken" icon="gift">
      <Toggle
        label="Geschenkkarte anzeigen"
        value={gift.visible !== false}
        on={(visible) => set({ visible })}
      />
      {gift.visible !== false && (
        <>
          <small>Die Karte erscheint unter der Suche in der Beitragsübersicht.</small>
          {choices.length ? (
            <Choice
              label="Stufe zum Verschenken"
              value={gift.tier ?? ''}
              options={{
                '': 'Automatisch · ' + choices[0]!.name,
                ...(gift.tier && missing && { [gift.tier]: 'Nicht mehr verfügbar' }),
                ...Object.fromEntries(choices.map((tier) => [tier.id, tier.name])),
              }}
              on={(tier) => set({ tier: tier || undefined })}
            />
          ) : (
            <small>
              Die Karte bleibt verborgen, bis du bei einer veröffentlichten Stufe mit Monatspreis ohne
              Platzlimit das Verschenken erlaubst.{' '}
              <a href="/studio/angebote#offers-tiers" target="_blank" rel="noopener noreferrer">
                Stufen verwalten ↗
              </a>
            </small>
          )}
          {missing && choices.length > 0 && (
            <small>Wähle eine verfügbare Stufe, um die Karte wieder anzuzeigen.</small>
          )}
          <Choice
            label="Vorausgewählte Dauer"
            value={String(gift.months ?? 3)}
            options={Object.fromEntries(GIFT_MONTHS.map((m) => [m, m === 1 ? '1 Monat' : m + ' Monate']))}
            on={(value) => set({ months: GIFT_MONTHS.find((m) => String(m) === value) })}
          />
          <small>Fans können die Dauer an der Kasse ändern.</small>
          <Field
            label="Text auf der Karte"
            value={gift.text}
            max={120}
            placeholder="Mitgliedschaft verschenken"
            on={(text) => set({ text })}
          />
          <Toggle
            label="Geschenkbild anzeigen"
            value={gift.showImage !== false}
            on={(showImage) => set({ showImage })}
          />
          {gift.showImage !== false && (
            <>
              <Media label="Geschenkbild" id={gift.image} images={images} on={(image) => set({ image })} />
              <small>
                Ideal ist ein Querformat von 3 zu 1. Ohne eigenes Bild wird das Standardmotiv verwendet.
              </small>
            </>
          )}
        </>
      )}
    </Panel>
  );
}

export function PostSource({ b, targets, update }: Settings & { targets: Destination[] }) {
  const single = b.kind === 'post';
  const [query, search] = useState('');
  const rows = selectableEntries(b, targets);
  const selected = b.chosen ?? [];
  const collections = targets.filter((d) => d.key.startsWith('collection:'));
  const manual = b.order === 'manual';
  const current = entriesFor(b, targets)[0];
  const available = rows.filter(
    (d) =>
      !selected.includes(d.key) && d.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  return (
    <Panel title="Inhalte auswählen" icon="posts" open>
      <Choice
        label={single ? 'Beitrag anzeigen' : 'Reihenfolge'}
        value={b.order ?? 'new'}
        options={{
          new: single ? 'Neuester Beitrag' : 'Neueste zuerst',
          popular: single ? 'Beliebtester Beitrag' : 'Beliebteste zuerst',
          discussed: single ? 'Meistkommentierter Beitrag' : 'Meistkommentierte zuerst',
          reverse: single ? 'Ältester Beitrag' : 'Älteste zuerst',
          manual: single ? 'Beitrag fest auswählen' : 'Eigene Auswahl',
        }}
        on={(order) => {
          search('');
          update({ order });
        }}
      />
      {b.order === 'popular' && <small>Nach Reaktionen, bei Gleichstand nach Kommentaren.</small>}
      {b.order === 'discussed' && <small>Nach Kommentaren, bei Gleichstand nach Reaktionen.</small>}
      {(collections.length > 0 || b.filter) && (
        <Choice
          label="Sammlung"
          value={b.filter ?? ''}
          options={{
            '': 'Alle Beiträge',
            ...(b.filter &&
              !collections.some((c) => c.key === b.filter) && { [b.filter]: 'Nicht verfügbar' }),
            ...Object.fromEntries(collections.map((d) => [d.key, d.title])),
          }}
          on={(filter) => {
            search('');
            update({ filter: filter || undefined, chosen: [] });
          }}
        />
      )}
      {manual && single && (
        <Choice
          label="Fester Beitrag"
          value={selected[0] ?? ''}
          options={{
            '': 'Beitrag auswählen …',
            ...(selected[0] && !current && { [selected[0]]: 'Nicht verfügbar' }),
            ...Object.fromEntries(rows.map((d) => [d.key, d.title])),
          }}
          on={(key) => update({ chosen: key ? [key] : [] })}
        />
      )}
      {single && current && (
        <div className="we-row we-current-post">
          {current.img && <img src={mediaPath(current.img, 'thumbnail')} alt="" />}
          <div className="we-fill">
            <small>{manual ? 'Fest ausgewählt' : 'Aktuell ausgewählt'}</small>
            <strong>{current.title}</strong>
          </div>
        </div>
      )}
      {manual && !single && (
        <>
          {selected.map((key, i) => (
            <div className="we-row" key={key}>
              <span className="we-fill">{rows.find((d) => d.key === key)?.title ?? 'Nicht verfügbar'}</span>
              <Move list={selected} i={i} on={(chosen) => update({ chosen })} />
            </div>
          ))}
          {rows.length > 5 && <Field type="search" label="Beiträge suchen" value={query} on={search} />}
          <div className="we-stack we-post-options">
            {available.map((d) => (
              <button
                key={d.key}
                className="we-pick"
                disabled={selected.length >= 24}
                onClick={() => update({ chosen: [...selected, d.key] })}
              >
                <Icon name="plus" size={16} />
                {d.title}
              </button>
            ))}
            {query && !available.length && <small>Keine weiteren Treffer.</small>}
          </div>
        </>
      )}
      {!manual && !single && (
        <Range
          label={b.view === 'slider' ? 'Einträge insgesamt' : 'Anzahl'}
          n={b.limit ?? 4}
          min={1}
          max={24}
          on={(limit) => update({ limit })}
        />
      )}
      {!rows.length && <small>Für diese Auswahl gibt es noch keine veröffentlichten Beiträge.</small>}
    </Panel>
  );
}

export function PostAppearance({ b, update }: Settings) {
  const single = b.kind === 'post';
  const magazine = single || b.postStyle !== 'classic';
  const showImage = b.showImage !== false;
  const date = b.dateStyle ?? (single || b.postStyle ? 'written' : 'numeric');
  return (
    <>
      {!single && (
        <Choice
          label="Kartenstil"
          value={b.postStyle ?? 'magazine'}
          options={{ magazine: 'Magazin', classic: 'Klassisch' }}
          on={(postStyle) => update({ postStyle, dateStyle: date })}
        />
      )}
      {magazine && (
        <Toggle label="Beitragsbild anzeigen" value={showImage} on={(showImage) => update({ showImage })} />
      )}
      {(showImage || !magazine) && (
        <>
          {single && (
            <Choice
              label="Bildposition"
              value={b.side === 'right' ? 'right' : 'left'}
              options={{ left: 'Links', right: 'Rechts' }}
              on={(side) => update({ side })}
            />
          )}
          <Choice
            label="Bildformat"
            value={b.ratio ?? 'wideimg'}
            options={{ wideimg: 'Querformat', portrait: 'Hochformat', square: 'Quadratisch' }}
            on={(ratio) => update({ ratio })}
          />
          {magazine && (
            <Range
              label="Bildradius in px"
              min={0}
              max={48}
              n={b.imageRadius ?? 9}
              on={(imageRadius) => update({ imageRadius })}
            />
          )}
        </>
      )}
      <Toggle
        label="Kartenhintergrund anzeigen"
        value={b.cardBackground ?? !magazine}
        on={(cardBackground) => update({ cardBackground })}
      />
      {magazine ? (
        <>
          <Range
            label="Beitragstitel in px"
            min={12}
            max={64}
            n={b.postTitleSize ?? (single ? 25 : 18)}
            on={(postTitleSize) => update({ postTitleSize })}
          />
          <Toggle
            label="Textauszug anzeigen"
            value={b.showExcerpt !== false}
            on={(showExcerpt) => update({ showExcerpt })}
          />
          {b.showExcerpt !== false && (
            <Range
              label="Zeilen im Textauszug"
              min={1}
              max={6}
              n={b.excerptLines ?? 2}
              on={(excerptLines) => update({ excerptLines })}
            />
          )}
          <Choice
            label="Datum"
            value={b.meta === false ? 'off' : date}
            options={{ written: '2. November', numeric: '02.11.2026', off: 'Ausblenden' }}
            on={(value) => update(value === 'off' ? { meta: false } : { meta: true, dateStyle: value })}
          />
          <Toggle
            label="Reaktionen anzeigen"
            value={b.showLikes !== false}
            on={(showLikes) => update({ showLikes })}
          />
          <Toggle
            label="Kommentarlink anzeigen"
            value={b.showComments !== false}
            on={(showComments) => update({ showComments })}
          />
        </>
      ) : (
        <Toggle label="Zusatzinformationen" value={b.meta !== false} on={(meta) => update({ meta })} />
      )}
    </>
  );
}
