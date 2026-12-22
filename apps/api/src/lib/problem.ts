interface FieldError {
  field: string;
  code: string;
  message: string;
}

/** Fehler nach RFC 9457. `code` ist stabil; die Texte für Nutzer stehen im Web. */
export class Problem extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    title: string,
    readonly errors?: FieldError[],
    readonly headers: Record<string, string> = {},
  ) {
    super(title);
  }
  toJSON() {
    return {
      type: `urn:problem:${this.code}`,
      title: this.message,
      status: this.statusCode,
      code: this.code,
      ...(this.errors && { errors: this.errors }),
    };
  }
}

export const notFound = () => new Problem(404, 'not_found', 'Nicht gefunden');
export const unauthorized = () => new Problem(401, 'unauthorized', 'Nicht angemeldet');
export const mfaRequired = () => new Problem(403, 'mfa_required', 'Zweiter Faktor ist nötig');
export const invalidField = (field: string, code: string, message: string) =>
  new Problem(422, 'invalid_input', 'Eingaben sind ungültig', [{ field, code, message }]);
