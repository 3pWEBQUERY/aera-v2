import { foldName } from './fm-analysis';

export const departments = ['coachingFM', 'scoutingFM', 'medicineFM', 'officeFM', 'othersFM'] as const;
export function staffRows(body: string) {
  // Older imports were comma-separated and stopped at 1,000 characters, even inside a name.
  const legacy = body.length === 1000 && !body.includes('\n') && body.includes(' · ') && body.includes(', ');
  const lines = body
    .split(/\r?\n|;\s*/)
    .flatMap((line) =>
      line.includes(' · ') && (legacy || line.split(' · ').length > 2)
        ? line.split(/,\s+(?=[^,]+(?: · |$))/)
        : [line],
    );
  const people = lines.flatMap((s, index) => {
    const [name, ...parts] = s.trim().split(/\s*·\s*/);
    if (!name || (legacy && index === lines.length - 1 && !parts.length)) return [];
    const role = parts.join(' · ');
    const job = foldName(role);
    const category = /physio|sport(s)? (science|scientist)|doctor|arzt|medizin|medic|therap/.test(job)
      ? 'medicineFM'
      : /scout|analys|recruit/.test(job)
        ? 'scoutingFM'
        : /chair|director|board|managing|leitung|direktor|loan|geschaftsfuhr|prasident/.test(job)
          ? 'officeFM'
          : /coach|trainer|manager|youth development|nachwuchs/.test(job)
            ? 'coachingFM'
            : 'othersFM';
    const words = name.split(/\s+/);
    const initials = [words[0], words.length > 1 ? words.at(-1) : '']
      .map((w) => Array.from(w ?? '')[0] ?? '')
      .join('')
      .toUpperCase();
    return [{ name, role, category, initials, index }];
  });
  return { people, legacy };
}
