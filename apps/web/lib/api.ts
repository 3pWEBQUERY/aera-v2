/** Fehler der API mit stabilem Code; `offline` steht für eine Anfrage ohne Antwort. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

const cookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Anfrage aus dem Browser. Schickt das Sicherheitsmerkmal der Sitzung mit. */
export async function api<T = void>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
): Promise<T> {
  const csrf = cookie('csrf');
  let response: Response;
  try {
    response = await fetch(`/v1${path}`, {
      method,
      headers: {
        ...(body && { 'content-type': 'application/json' }),
        ...(csrf && { 'x-csrf-token': decodeURIComponent(csrf) }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const text = await response.text();
  let data: { code?: string } | undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    throw new ApiError(response.status, 'internal_error');
  }
  if (!response.ok) throw new ApiError(response.status, data?.code ?? 'internal_error');
  return data as T;
}
