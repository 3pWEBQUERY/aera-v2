import { goalState, type GoalCounts } from '@aera/core/goals';
import type { DbLike, funding_goals } from '@aera/db';
import { goalProgress, openGoal } from '@aera/db/goals';

/** Schema `FundingGoal`. */
export async function goalView(db: DbLike, goal: funding_goals) {
  return {
    ...(await publicGoal(db, goal)),
    starts_at: goal.starts_at,
    closed_at: goal.closed_at,
  };
}

/** Schema `PublicFundingGoal`, was Fans auf der Seite sehen. */
async function publicGoal(db: DbLike, goal: funding_goals) {
  return {
    id: goal.id,
    title: goal.title,
    text: goal.text,
    currency: goal.currency,
    target_minor: Number(goal.target_minor),
    counts: goal.counts as GoalCounts,
    ends_at: goal.ends_at,
    state: goalState(goal),
    ...(await goalProgress(db, goal)),
  };
}

export async function publicOpenGoal(db: DbLike, creatorId: string) {
  const goal = await openGoal(db, creatorId);
  return goal && publicGoal(db, goal);
}
