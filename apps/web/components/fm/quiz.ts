import type { Frame, Rule, Section } from '@aera/core/fm';
import type { football } from '../../messages/fm';

export type Prompt = { question: string; choices: string[]; answer: number; match?: string; player?: string };
export function questions(
  f: Pick<Frame, 'data' | 'day' | 'season' | 'episode' | 'editorial'>,
  t: ReturnType<typeof football>,
  rules: Rule[] = [],
) {
  const available = (section: Section) =>
    f.editorial.sections.includes(section) &&
    !rules.some(
      (r) =>
        (r.section === 'book' || r.section === section) &&
        (!r.season || r.season === f.season) &&
        (!r.episode || r.episode === f.episode) &&
        r.audience !== 'public',
    );
  const matches = available('matches')
    ? f.data.matches.filter((m) => m.homeGoals != null && m.awayGoals != null)
    : [];
  const players = available('squad') || available('profiles') ? f.data.players : [];
  const result: Prompt[] = [];
  function add(question: string, values: string[], match?: string, player?: string) {
    if (question.length > 140 || result.some((x) => x.question === question)) return;
    const answer = (f.episode + result.length) % values.length;
    const choices = values.slice();
    choices.splice(answer, 0, choices.shift()!);
    result.push({ question, choices, answer, match, player });
  }
  function values(n: number) {
    return [n, n + 1, n > 0 ? n - 1 : 2].map(String);
  }
  const games = matches.toSorted((a, b) => b.day.localeCompare(a.day));
  for (const g of games.slice(0, 8)) {
    const label = g.home + ' – ' + g.away + ' · ' + g.day;
    add(
      t.labelWhatWasTheScoreOf + ' ' + label + '?',
      [
        g.homeGoals + ' : ' + g.awayGoals,
        g.homeGoals! + 1 + ' : ' + g.awayGoals,
        g.homeGoals + ' : ' + (g.awayGoals! + 1),
      ],
      g.id,
    );
    const goal = g.events.find((e) => e.type === 'goal' && e.minute != null);
    const p = players.find((p) => p.id === goal?.player);
    if (goal && p && g.events.filter((e) => e.type === 'goal' && e.player === p.id).length === 1)
      add(label + ' · ' + p.name + ' #' + p.id + ' · ' + t.quizMinute, values(goal.minute!), g.id);
  }
  if (games.length > 1) {
    const record = games.reduce((a, b) =>
      a.homeGoals! + a.awayGoals! >= b.homeGoals! + b.awayGoals! ? a : b,
    );
    add(t.quizRecord, values(record.homeGoals! + record.awayGoals!), record.id);
  }
  for (const p of players) {
    if (result.length >= 32) break;
    const rows = f.data.stats.filter(
      (x) => x.player === p.id && x.kind === 'league' && x.team === f.data.team,
    );
    const goals = rows[0]?.goals;
    if (rows.length === 1 && goals != null)
      add(p.name + ' #' + p.id + ' · ' + f.day + ' · ' + t.quizGoals, values(goals), undefined, p.id);
  }
  return result;
}
