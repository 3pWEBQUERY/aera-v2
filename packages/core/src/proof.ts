import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * Rechenaufgabe gegen Programme, die Formulare massenhaft abschicken (Abschnitt 12 des PRD). Der Browser sucht eine
 * Zahl, deren Prüfsumme mit genügend Nullen beginnt. Einmal fällt das nicht auf, tausendfach wird es teuer. Es braucht
 * keinen fremden Dienst und keine Bilderrätsel.
 */
export const PROOF_HEADER = 'x-aera-proof';
/** Nullen am Anfang; im Schnitt braucht es 2^15 Versuche, auf einem Handy weniger als eine Sekunde. */
const BITS = 15;
/** So lange gilt eine Lösung. Danach erkennt der Server sie nicht mehr, vorher nimmt er sie nur einmal an. */
export const PROOF_SECONDS = 10 * 60;

function solves(path: string, proof: string) {
  const [a, b] = sha256(utf8ToBytes(`${path}.${proof}`));
  return ((a! << 8) | b!) >>> (16 - BITS) === 0;
}

const at = (from: number, random: string, count: number) => `${from}.${random}.${count}`;

/** Löst die Aufgabe für einen Pfad der API. Gibt zwischendurch den Browser frei, damit nichts stockt. */
export async function solveProof(path: string, now = Date.now()) {
  const random = crypto.getRandomValues(new Uint32Array(2)).join('');
  for (let count = 0; ; count++) {
    const proof = at(now, random, count);
    if (solves(path, proof)) return proof;
    if (count % 4096 === 4095) await new Promise((resolve) => setTimeout(resolve));
  }
}

/** Ob die Lösung stimmt und frisch ist. Dass jede nur einmal zählt, prüft der Aufrufer. */
export function checkProof(path: string, proof: string, now = Date.now()) {
  const [time] = proof.match(/^\d{13}(?=\.\d{1,20}\.\d{1,10}$)/) ?? [];
  // Uhren gehen verschieden, darum gilt die Frist in beide Richtungen.
  return time !== undefined && Math.abs(now - Number(time)) < PROOF_SECONDS * 1000 && solves(path, proof);
}
