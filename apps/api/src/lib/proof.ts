import { checkProof, PROOF_HEADER, PROOF_SECONDS } from '@aera/core/proof';
import type { FastifyRequest } from 'fastify';
import { Problem } from './problem';

/** Bot-Schutz: Wer kein Konto hat, muss zuerst eine kleine Rechenaufgabe lösen. Jede Lösung zählt einmal. */
export async function requireProof(request: FastifyRequest, path: string) {
  const { redis } = request.server.ctx;
  const proof = request.headers[PROOF_HEADER];
  const fresh =
    typeof proof === 'string' &&
    checkProof(path, proof) &&
    (await redis.set(`proof:${path}:${proof}`, 1, 'EX', 2 * PROOF_SECONDS, 'NX')) === 'OK';
  if (!fresh)
    throw new Problem(403, 'proof_missing', 'Die Prüfung gegen Programme fehlt oder ist abgelaufen');
}
