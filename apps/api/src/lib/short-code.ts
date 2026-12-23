import { randomInt } from 'node:crypto';

/** Ohne Zeichen, die sich beim Abschreiben verwechseln lassen. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newCode = () => Array.from({ length: 7 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
