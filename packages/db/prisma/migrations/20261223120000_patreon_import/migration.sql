-- Umzug von Patreon. [W-1]
-- Steht in der Warteschlange für den Versand. Leer, sobald der Versand endgültig gescheitert ist.
alter table import_members add column invite_queued_at timestamptz;
create index on import_members (creator_id, email);
