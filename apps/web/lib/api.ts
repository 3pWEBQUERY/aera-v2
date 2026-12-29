import { PROOF_HEADER, solveProof } from '@aera/core/proof';

/** Fehler der API mit stabilem Code; `offline` steht für eine Anfrage ohne Antwort. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Beanstandete Felder mit ihrem Fehlercode. */
    readonly fields: Record<string, string> = {},
  ) {
    super(code);
  }
}

const cookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/**
 * Creator-Seite, die gerade offen ist. Die API lehnt eine Änderung ab, wenn die Sitzung inzwischen für eine andere
 * handelt, etwa nach einem Wechsel in einem zweiten Fenster (ST-9).
 */
let workspace: string | null = null;
export const setWorkspace = (creatorId: string | null) => {
  workspace = creatorId;
};

/** Anfrage aus dem Browser. Schickt das Sicherheitsmerkmal der Sitzung mit. */
export async function api<T = void>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
  headers?: Record<string, string>,
  /** Läuft weiter, wenn die Seite dabei verlassen wird. */
  keepalive = false,
  signal?: AbortSignal,
): Promise<T> {
  const csrf = cookie('csrf');
  let response: Response;
  try {
    response = await fetch(`/v1${path}`, {
      method,
      keepalive,
      signal,
      headers: {
        ...(workspace && { 'x-workspace': workspace }),
        ...headers,
        ...(body && { 'content-type': 'application/json' }),
        ...(csrf && { 'x-csrf-token': decodeURIComponent(csrf) }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const text = await response.text();
  let data: { code?: string; errors?: { field: string; code: string }[] } | undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    throw new ApiError(response.status, 'internal_error');
  }
  if (!response.ok) {
    const fields = Object.fromEntries((data?.errors ?? []).map((e) => [e.field, e.code]));
    throw new ApiError(response.status, data?.code ?? 'internal_error', fields);
  }
  return data as T;
}

/** Wie `api`, dazu die Rechenaufgabe gegen Programme. Für Anmeldung und Kasse, die auch ohne Konto gehen. */
export async function apiAsVisitor<T = void>(path: string, body: object, headers?: Record<string, string>) {
  return api<T>('POST', path, body, { ...headers, [PROOF_HEADER]: await solveProof(path) });
}
