import type { PackageResult } from '@aera/core/ecosystem';

// Read only public packages without cookies. Briefing text never leaves the tab.
export async function findMatches(
  field: string,
  currency: string,
  max: number,
  page: number,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ currency, page: String(page) });
  if (field) query.set('field', field);
  if (max) query.set('max_minor', String(max));
  const response = await fetch('/v1/sponsoring/packages?' + query, { credentials: 'omit', signal });
  if (!response.ok) throw new Error('package_search_failed');
  return response.json() as Promise<PackageResult>;
}
