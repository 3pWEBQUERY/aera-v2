'use server';
import { packageQuery, type PackageResult } from '@aera/core/ecosystem';
import { serverApi } from '@/lib/server';

// The text of the brief stays in the browser. Only explicit search criteria leave it.
export async function findMatches(field: string, currency: string, max: number) {
  const parsed = packageQuery.safeParse({ field: field || undefined, currency, max_minor: max || undefined });
  if (!parsed.success || 'plan' in parsed.data) return [];
  const query = new URLSearchParams({ currency: parsed.data.currency });
  if (parsed.data.field) query.set('field', parsed.data.field);
  if (parsed.data.max_minor) query.set('max_minor', String(parsed.data.max_minor));
  const result = await serverApi<PackageResult>('/sponsoring/packages?' + query, 'null', 'public');
  return result?.items ?? [];
}
