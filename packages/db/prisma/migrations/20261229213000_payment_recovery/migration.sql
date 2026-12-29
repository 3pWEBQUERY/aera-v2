BEGIN;
-- Eine Erstattung kann vor der ursprünglichen Zahlung eintreffen.
ALTER TABLE webhook_events ADD COLUMN waiting_charge_id text;
CREATE INDEX webhook_events_waiting_charge_id_idx ON webhook_events (waiting_charge_id)
  WHERE waiting_charge_id IS NOT NULL;
-- Aufträge überleben einen Neustart zwischen Zahlungsbuchung und Übergabe an Redis.
CREATE TABLE payment_notifications (
  id uuid PRIMARY KEY DEFAULT uuid_v7(),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX payment_notifications_next_attempt_at_idx ON payment_notifications (next_attempt_at);
COMMIT;
