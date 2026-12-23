/** Feld, das Menschen nicht sehen; wer es ausfüllt, ist ein Programm. */
export const Trap = () => (
  <input className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
);
