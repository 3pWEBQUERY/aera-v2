import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { PRODUCT_TEXT_MAX } from '@aera/core/page';
import { goodsSchema, type Goods } from '@aera/core/shop';
import { formatPrice } from './money';

export type ProductErrors = Record<string, string>;
type Text = (de: string, en: string) => string;

export function priceHint(currency: string, t: Text) {
  const from = formatPrice(PRICE_MIN, currency),
    to = formatPrice(PRICE_MAX, currency);
  return t(`Gib einen Betrag zwischen ${from} und ${to} ein.`, `Enter an amount between ${from} and ${to}.`);
}

function editorField(path: string) {
  const [key, , part] = path.split('.');
  switch (key) {
    case 'cover_media_id':
      return 'cover';
    case 'file_media_ids':
      return 'files';
    case 'license_keys':
    case 'keys':
      return 'keys';
    case 'prices':
      return part === 'suggested_minor' ? 'suggested' : 'price';
    case 'posts':
    case 'gallery':
      return 'goods.' + key;
    default:
      return path.replace(/^(goods\.(gallery|posts))\..+$/, '$1');
  }
}

/** Lokale Prüfung und API verwenden dieselben Feldpfade, auch für Varianten und Optionen. */
export function productFieldErrors(
  fields: Record<string, string>,
  goods: Goods | undefined,
  currency: string,
  t: Text,
): ProductErrors {
  const errors: ProductErrors = {};
  const price = priceHint(currency, t);
  const image = t(
    'Das Bild ist nicht verfügbar. Entferne es oder lade es erneut hoch.',
    'Image unavailable. Remove it or upload it again.',
  );
  const count = (min: number, max: number) =>
    t(`Gib eine ganze Zahl von ${min} bis ${max} ein.`, `Enter a whole number from ${min} to ${max}.`);
  const length = (max: number) => t(`Verwende höchstens ${max} Zeichen.`, `Use up to ${max} characters.`);
  const messages: ProductErrors = {
    name: t(
      'Gib einen Produktnamen mit höchstens 60 Zeichen ein.',
      'Enter a product name of up to 60 characters.',
    ),
    description: length(PRODUCT_TEXT_MAX),
    cover: image,
    price,
    suggested: t(
      'Der Vorschlag muss mindestens dem Mindestpreis entsprechen.',
      'The suggested price must be at least the minimum price.',
    ),
    files: t(
      'Eine Datei ist nicht verfügbar. Entferne sie und lade sie erneut hoch.',
      'A file is unavailable. Remove it and upload it again.',
    ),
    keys: t('Gib pro Zeile einen gültigen Lizenzschlüssel ein.', 'Enter one valid license key per line.'),
    kind: t(
      'Die Produktart ist bereits festgelegt. Lege für diese Art ein neues Produkt an.',
      'The product type is locked. Create a new product for this type.',
    ),
    'goods.grams': t(
      'Gib das Gewicht in ganzen Gramm von 1 bis 100 000 an.',
      'Enter the weight in whole grams from 1 to 100,000.',
    ),
    'goods.days': count(0, 365),
    'goods.mode': t(
      'Ein Einzelstück darf nur eine Variante haben.',
      'A one-of-a-kind item can only have one variant.',
    ),
    'goods.video': t(
      'Gib nur die 11 Zeichen der YouTube-Video-ID ein oder lasse das Feld leer.',
      'Enter only the 11-character YouTube video ID or leave this field blank.',
    ),
    'goods.gallery': image,
    'goods.sale': price,
    'goods.discount': count(0, 90),
    'goods.early_hours': count(0, 720),
    'goods.release': t('Wähle ein gültiges Datum mit Uhrzeit.', 'Choose a valid date and time.'),
    'goods.collection': length(60),
    'goods.dimensions': length(120),
    'goods.care': length(800),
    'goods.materials': length(800),
    'goods.posts': t('Wähle höchstens 50 Beiträge aus.', 'Select up to 50 posts.'),
    goods: t('Prüfe die Produktart und die Angebotsart.', 'Check the product type and availability.'),
    'goods.box_tier':
      goods?.mode === 'unique' || goods?.options.length
        ? t(
            'Ein Monatspaket ist nur ohne Personalisierung und für mehrere Stücke möglich. Wähle «Keine Stufe» oder passe das Produkt an.',
            'Monthly boxes exclude personalised and one-of-a-kind items. Choose “No tier” or edit the product.',
          )
        : t('Wähle eine veröffentlichte Stufe oder «Keine Stufe».', 'Select a published tier or “No tier”.'),
  };
  for (const [path, code] of Object.entries(fields)) {
    const field = editorField(path);
    if (field === 'goods') {
      errors[goods ? 'goods.mode' : 'kind'] = messages.goods!;
      continue;
    }
    if (field === 'files' && code === 'missing') {
      errors.files = t('Füge mindestens eine Datei hinzu.', 'Add at least one file.');
      continue;
    }
    if (field === 'keys' && code === 'missing') {
      errors.keys = t('Trag mindestens einen Schlüssel ein.', 'Enter at least one key.');
      continue;
    }
    if (field === 'goods.posts' && code === 'not_found') {
      errors[field] = t(
        'Ein ausgewählter Beitrag ist nicht mehr verfügbar. Hebe die Auswahl auf und wähle die Beiträge erneut aus.',
        'A selected post is no longer available. Clear your selection and select the posts again.',
      );
      continue;
    }
    const gallery = /^goods\.gallery\.(\d+)$/.exec(path);
    if (gallery) {
      const n = Number(gallery[1]) + 1;
      errors[field] = t(
        `Bild ${n} ist nicht verfügbar. Entferne es oder lade es erneut hoch.`,
        `Image ${n} is unavailable. Remove it or upload it again.`,
      );
      continue;
    }
    if (Object.hasOwn(messages, field)) {
      errors[field] = messages[field]!;
      continue;
    }
    const match = /^goods\.(variants|options)\.(\d+)\.(\w+)/.exec(field);
    if (match) {
      const [, group, i, prop] = match;
      const details: ProductErrors =
        group === 'variants'
          ? {
              name: t(
                'Gib der Variante einen Namen, z. B. «Blau» oder «Standard».',
                'Name this variant, for example “Blue” or “Standard”.',
              ),
              capacity: count(0, goods?.mode === 'unique' ? 1 : 100000),
              price,
              image,
              sku: length(60),
              warehouse: length(60),
            }
          : {
              label: t(
                'Gib eine Frage für dieses Feld ein oder entferne es.',
                'Enter a question for this field or remove it.',
              ),
              choices: t(
                'Gib 1 bis 30 Optionen mit je 1 bis 80 Zeichen ein. Trenne sie durch Kommas und lasse keinen Eintrag leer.',
                'Enter 1–30 comma-separated options of 1–80 characters each, with no empty entries.',
              ),
              extra: t(
                `Gib einen Aufpreis von 0 bis ${formatPrice(PRICE_MAX, currency)} ein.`,
                `Enter an extra charge from 0 to ${formatPrice(PRICE_MAX, currency)}.`,
              ),
            };
      if (prop && Object.hasOwn(details, prop)) {
        errors[`goods.${group}.${i}.${prop}`] =
          code === 'too_big' && (prop === 'label' || prop === 'name') ? length(80) : details[prop]!;
        continue;
      }
    }
    errors.form = t(
      'Der Server hat kein passendes Feld gemeldet. Deine Eingaben bleiben im geöffneten Formular erhalten.',
      'The server did not identify a matching field. Your entries remain in the open form.',
    );
  }
  return errors;
}

export function goodsErrors(goods: Goods, currency: string, t: Text): ProductErrors {
  const result = goodsSchema.safeParse(goods);
  if (result.success) return {};
  const fields = Object.fromEntries(
    result.error.issues.map(({ path, code }) => [['goods', ...path].join('.'), code]),
  );
  return productFieldErrors(fields, goods, currency, t);
}
