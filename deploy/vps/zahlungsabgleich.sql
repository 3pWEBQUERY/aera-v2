-- Nur prüfen. Keine Stripe-Aufrufe, Statusänderungen oder erneuten Überweisungen.
-- Ältere Worker konnten eine frühe Gegenbuchung bereits als verarbeitet markieren.
BEGIN READ ONLY;
WITH events AS (
  SELECT event_id, type, processed_at,
    payload #>> '{data,object,id}' AS object_id,
    payload #>> '{data,object,charge}' AS charge_id,
    payload #>> '{data,object,status}' AS remote_status
  FROM webhook_events
  WHERE provider = 'stripe' AND status = 'processed'
    AND type IN ('refund.created', 'refund.updated', 'refund.failed',
      'charge.dispute.created', 'charge.dispute.updated', 'charge.dispute.closed',
      'charge.dispute.funds_withdrawn', 'charge.dispute.funds_reinstated')
)
SELECT e.event_id, e.type, e.processed_at, e.object_id, e.charge_id,
  CASE WHEN p.id IS NOT NULL THEN 'fan' ELSE 'plan' END AS purchase
FROM events e
LEFT JOIN payments p ON p.stripe_charge_id = e.charge_id
LEFT JOIN ledger_transactions t ON t.source_key = 'plan/' || e.charge_id
WHERE e.object_id IS NOT NULL AND (
  (p.id IS NOT NULL AND (
    (e.type LIKE 'refund.%' AND NOT EXISTS (
      SELECT 1 FROM refunds WHERE payment_id = p.id AND stripe_refund_id = e.object_id
    ))
    OR (e.type LIKE 'charge.dispute.%' AND NOT EXISTS (
      SELECT 1 FROM disputes WHERE payment_id = p.id AND stripe_dispute_id = e.object_id
    ))
  ))
  OR (t.id IS NOT NULL AND (
    (e.type LIKE 'refund.%' AND e.remote_status = 'succeeded' AND NOT EXISTS (
      SELECT 1 FROM ledger_transactions WHERE source_key = 'plan/refund/' || e.object_id
    ))
    OR (e.type = 'charge.dispute.funds_withdrawn' AND NOT EXISTS (
      SELECT 1 FROM ledger_transactions WHERE source_key = 'plan/dispute/' || e.object_id
    ))
  ))
)
ORDER BY e.processed_at, e.event_id;
COMMIT;
