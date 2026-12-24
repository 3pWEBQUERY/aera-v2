'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';

/** Hoch- und Runterwerten mit Punktestand (FO-4). Ein zweiter Klick nimmt die Stimme zurück. */
export function Votes({
  target,
  name,
  score: first,
  vote: mine,
  can,
  signIn,
}: {
  target: { thread_id: string } | { comment_id: string };
  /** Was gewertet wird, für Hilfsmittel. */
  name: string;
  score: number;
  vote: -1 | 0 | 1;
  /** Eigenes und Einträge ohne Schreibrecht zeigen nur den Stand. */
  can: boolean;
  signIn?: string | null;
}) {
  const f = useMessages().forum;
  const [score, setScore] = useState(first);
  const [vote, setVote] = useState(mine);
  const { run, error } = useAction();
  const cast = (value: -1 | 1) =>
    run('vote', async () => {
      const next = vote === value ? 0 : value;
      const before = { score, vote };
      setVote(next);
      setScore(score - vote + next);
      try {
        setScore((await api<{ score: number }>('PUT', '/votes', { ...target, value: next })).score);
      } catch (err) {
        setVote(before.vote);
        setScore(before.score);
        throw err;
      }
    });
  const arrow = (value: -1 | 1) => {
    const [icon, label] = value > 0 ? (['up', f.voteUp] as const) : (['down', f.voteDown] as const);
    return signIn ? (
      <a className="icon-btn" href={signIn} aria-label={`${label}: ${name}`}>
        <Icon name={icon} size={18} />
      </a>
    ) : (
      <button
        type="button"
        className="icon-btn"
        aria-label={`${label}: ${name}`}
        aria-pressed={vote === value}
        onClick={() => cast(value)}
      >
        <Icon name={icon} size={18} />
      </button>
    );
  };
  return (
    <div className="votes" role="group" aria-label={f.votes}>
      {(can || signIn) && arrow(1)}
      <b>
        {score}
        <span className="vh"> {f.points}</span>
      </b>
      {(can || signIn) && arrow(-1)}
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}
