import type {
  FastifyBaseLogger,
  FastifyInstance,
  FastifyTypeProvider,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import { z } from 'zod';
import { Problem } from '../lib/problem';

export interface ZodTypeProvider extends FastifyTypeProvider {
  validator: this['schema'] extends z.ZodType ? z.output<this['schema']> : unknown;
}
export type App = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;

const invalidInput = (error: z.ZodError) =>
  new Problem(
    422,
    'invalid_input',
    'Eingaben sind ungültig',
    error.issues.map((issue) => ({
      field: issue.path.join('.'),
      code: issue.code ?? 'invalid',
      message: issue.message,
    })),
  );

/** Für Routen, deren Eingabe vom Pfad abhängt. */
export function parseBody<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw invalidInput(result.error);
  return result.data;
}

export function zodValidation(app: FastifyInstance) {
  app.setValidatorCompiler<z.ZodType>(({ schema, httpPart }) => (data) => {
    const result = schema.safeParse(data);
    if (result.success) return { value: result.data };
    const problem = invalidInput(result.error);
    return {
      error:
        httpPart === 'body'
          ? problem
          : new Problem(400, 'bad_request', 'Anfrage ist formal ungültig', problem.errors),
    };
  });
}
