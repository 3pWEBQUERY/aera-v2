-- Beim Aufheben einer Massnahme gilt wieder der Stand von vorher. Jede Massnahme wird höchstens einmal aufgehoben. [A-4]
alter table moderation_actions add column previous_status text;
create unique index on moderation_actions (lifts_action_id);
