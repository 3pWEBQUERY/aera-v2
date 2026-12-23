import { expect, it } from 'vitest';
import { checkProof, PROOF_SECONDS, solveProof } from './proof';

it('nimmt nur eine frische Lösung für denselben Pfad an', async () => {
  const now = Date.now();
  const proof = await solveProof('/checkout', now);
  expect(checkProof('/checkout', proof, now)).toBe(true);
  expect(checkProof('/checkout', proof, now + PROOF_SECONDS * 1000 - 1)).toBe(true);
  expect(checkProof('/checkout', proof, now + PROOF_SECONDS * 1000)).toBe(false);
  // Zufällig passt eine Lösung nur in einem von 32'000 Fällen auch anderswo.
  const others = ['/auth/email-link', '/a', '/b'].filter((path) => checkProof(path, proof, now));
  expect(others.length).toBeLessThan(3);
  for (const wrong of ['', 'x', `${now}`, `${now}.1`, `${proof}.1`])
    expect(checkProof('/checkout', wrong, now)).toBe(false);
});
