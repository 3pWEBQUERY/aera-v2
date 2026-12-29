// Never serialize the whole form, the workspace, an account ID or the browser handoff token.
const keys = ['brand', 'goal', 'audience', 'deliverables', 'timing', 'budget', 'rights', 'field'] as const;
type Brief = Partial<Record<(typeof keys)[number], string>>;
export const sponsorSizeLimit = 64_000;

function pack(format: string, data: unknown) {
  const json = JSON.stringify({ format, data });
  if (new TextEncoder().encode(json).length > sponsorSizeLimit) throw Error('size');
  return json;
}

export function briefFile(source: Brief) {
  const data = Object.fromEntries(keys.map((key) => [key, source[key] ?? '']));
  if (
    Object.values(data).every((value) => !value.trim()) ||
    Object.values(data).some(
      (value) => value.length > 1200 || value.includes('\0') || /[\uD800-\uDFFF]/u.test(value),
    )
  )
    throw Error('brief');
  return pack('ovateo-brief/1', data);
}

export function openBriefFile(text: string, categories: readonly string[]): Brief {
  if (new TextEncoder().encode(text).length > sponsorSizeLimit) throw Error('size');
  const input = JSON.parse(text);
  if (
    !input ||
    input.format !== 'ovateo-brief/1' ||
    Object.keys(input).length !== 2 ||
    !input.data ||
    Object.keys(input.data).length !== keys.length ||
    keys.some((key) => typeof input.data[key] !== 'string') ||
    (input.data.field && !categories.includes(input.data.field))
  )
    throw Error('brief');
  briefFile(input.data);
  return input.data;
}

export function campaignFile(form: FormData, minor: (value: string) => number | null | undefined) {
  const value = (name: string) => String(form.get(name) ?? '');
  const budget = value('budget').trim();
  const amount = budget ? minor(budget) : 0;
  const months = Number(value('months'));
  const destination = value('destination').trim();
  if (
    (budget && !amount) ||
    !Number.isInteger(months) ||
    months < 1 ||
    months > 12 ||
    (destination &&
      (!destination.startsWith('https://') ||
        /[\\\s]/.test(destination) ||
        new URL(destination).username ||
        new URL(destination).password))
  )
    throw Error('campaign');
  const data = {
    brand: value('brand'),
    title: value('title'),
    field: value('field'),
    brief: value('brief'),
    deliverables: value('deliverables'),
    rights: value('rights'),
    budget: amount,
    currency: value('currency'),
    deadline: value('deadline'),
    months,
    exclusive: form.has('exclusive'),
    destination: destination || null,
  };
  if (![data.brand, data.title, data.brief, data.deliverables, data.rights].some((value) => value.trim())) {
    throw Error('empty');
  }
  return pack('ovateo-campaign/1', data);
}

/** Produces only editable values for a *new* campaign. Never hydrate database IDs or user actions. */
export function openCampaignFile(text: string, categories: readonly string[], currencies: readonly string[]) {
  if (new TextEncoder().encode(text).length > sponsorSizeLimit) throw Error('size');
  const input = JSON.parse(text);
  const item = input?.data;
  const fields = {
    brand: 80,
    title: 100,
    field: 40,
    brief: 1600,
    deliverables: 650,
    rights: 450,
    deadline: 10,
    currency: 3,
  };
  const keys = [...Object.keys(fields), 'months', 'exclusive', 'budget', 'destination'];
  if (
    !item ||
    input.format !== 'ovateo-campaign/1' ||
    Object.keys(input).length !== 2 ||
    Object.keys(item).some((key) => !keys.includes(key)) ||
    Object.entries(fields).some(
      ([key, max]) => typeof item[key] !== 'string' || item[key].length > max || item[key].includes('\0'),
    ) ||
    (item.field && !categories.includes(item.field)) ||
    !currencies.includes(item.currency) ||
    !Number.isInteger(item.budget) ||
    item.budget < 0 ||
    item.budget > 99_999_999 ||
    (item.months != null && (!Number.isInteger(item.months) || item.months < 1 || item.months > 12)) ||
    (item.exclusive != null && typeof item.exclusive !== 'boolean') ||
    (item.deadline &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(item.deadline) ||
        new Date(item.deadline).toISOString().slice(0, 10) !== item.deadline)) ||
    (item.destination != null &&
      (typeof item.destination !== 'string' ||
        item.destination.length > 500 ||
        !item.destination.startsWith('https://') ||
        /[\\\s]/.test(item.destination) ||
        new URL(item.destination).username ||
        new URL(item.destination).password))
  )
    throw Error('campaign');
  const values: Record<string, string> = Object.fromEntries(
    Object.keys(fields).map((key) => [key, item[key]]),
  );
  values.months = String(item.months ?? 1);
  values.destination = item.destination ?? '';
  values.budget = item.budget ? (item.budget / 100).toFixed(2) : '';
  return { values, exclusive: item.exclusive === true };
}
