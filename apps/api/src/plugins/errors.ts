import type { FastifyError, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import { notFound, Problem } from '../lib/problem';

const send = (reply: FastifyReply, problem: Problem) =>
  reply
    .code(problem.statusCode)
    .headers(problem.headers)
    .type('application/problem+json')
    .send(JSON.stringify(problem));

export const errorHandling = fp(async (app) => {
  app.setNotFoundHandler((_request, reply) => send(reply, notFound()));
  app.setErrorHandler((error: FastifyError | Problem, request, reply) => {
    if (error instanceof Problem) return send(reply, error);
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return send(reply, new Problem(status, 'bad_request', 'Anfrage ist formal ungültig'));
    }
    request.log.error({ err: error }, 'Unerwarteter Fehler');
    return send(reply, new Problem(500, 'internal_error', 'Unerwarteter Fehler'));
  });
});
