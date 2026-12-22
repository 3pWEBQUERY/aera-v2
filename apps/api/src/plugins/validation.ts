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

export function zodValidation(app: FastifyInstance) {
  app.setValidatorCompiler<z.ZodType>(({ schema, httpPart }) => (data) => {
    const result = schema.safeParse(data);
    if (result.success) return { value: result.data };
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      code: issue.code ?? 'invalid',
      message: issue.message,
    }));
    return {
      error:
        httpPart === 'body'
          ? new Problem(422, 'invalid_input', 'Eingaben sind ungültig', errors)
          : new Problem(400, 'bad_request', 'Anfrage ist formal ungültig', errors),
    };
  });
}
