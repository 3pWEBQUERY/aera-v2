import type { Messages } from '@/messages';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { PRODUCT_TEXT_MAX } from '@aera/core/page';
import { goodsSchema, type Goods } from '@aera/core/shop';
import { formatPrice } from './money';

export type ProductErrors = Record<string, string>;
type Text = Messages['shop'];

export function priceHint(currency: string, t: Text) {
  const from = formatPrice(PRICE_MIN, currency),
    to = formatPrice(PRICE_MAX, currency);
  return t.priceRange(from, to);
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
  const image = t.imageUnavailable;
  const count = (min: number, max: number) => t.wholeNumber(min, max);
  const length = (max: number) => t.lengthLimit(max);
  const messages: ProductErrors = {
    name: t.nameLimit,
    description: length(PRODUCT_TEXT_MAX),
    cover: image,
    price,
    suggested: t.minimumPrice,
    files: t.fileUnavailable,
    keys: t.license,
    kind: t.typeLocked,
    'goods.grams': t.weightRange,
    'goods.days': count(0, 365),
    'goods.mode': t.uniqueVariant,
    'goods.video': t.youtube,
    'goods.gallery': image,
    'goods.sale': price,
    'goods.discount': count(0, 90),
    'goods.early_hours': count(0, 720),
    'goods.release': t.releaseDate,
    'goods.collection': length(60),
    'goods.dimensions': length(120),
    'goods.care': length(800),
    'goods.materials': length(800),
    'goods.posts': t.postLimit,
    goods: t.checkType,
    'goods.box_tier': goods?.mode === 'unique' || goods?.options.length ? t.boxMode : t.publishedTier,
  };
  for (const [path, code] of Object.entries(fields)) {
    const field = editorField(path);
    if (field === 'goods') {
      errors[goods ? 'goods.mode' : 'kind'] = messages.goods!;
      continue;
    }
    if (field === 'files' && code === 'missing') {
      errors.files = t.missingFile;
      continue;
    }
    if (field === 'keys' && code === 'missing') {
      errors.keys = t.missingKey;
      continue;
    }
    if (field === 'goods.posts' && code === 'not_found') {
      errors[field] = t.missingPost;
      continue;
    }
    const gallery = /^goods\.gallery\.(\d+)$/.exec(path);
    if (gallery) {
      const n = Number(gallery[1]) + 1;
      errors[field] = t.missingImage(n);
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
              name: t.variantName,
              capacity: count(0, goods?.mode === 'unique' ? 1 : 100000),
              price,
              image,
              sku: length(60),
              warehouse: length(60),
            }
          : {
              label: t.questionMissing,
              choices: t.choiceCount,
              extra: t.extraChargeRange(formatPrice(PRICE_MAX, currency)),
            };
      if (prop && Object.hasOwn(details, prop)) {
        errors[`goods.${group}.${i}.${prop}`] =
          code === 'too_big' && (prop === 'label' || prop === 'name') ? length(80) : details[prop]!;
        continue;
      }
    }
    errors.form = t.unmatchedField;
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
