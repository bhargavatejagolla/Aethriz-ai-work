-- Align website.appointments status CHECK constraint with all consultation workflow
-- statuses and persist doctor cancellation reasons in dedicated columns.

DO $$
DECLARE
  con record;
BEGIN
  FOR con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'website'
      AND t.relname = 'appointments'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ~* '\mstatus\M'
  LOOP
    EXECUTE format('ALTER TABLE website.appointments DROP CONSTRAINT IF EXISTS %I', con.conname);
  END LOOP;
END $$;

ALTER TABLE website.appointments
  ADD CONSTRAINT appointments_status_check
  CHECK (status IN (
    'pending',
    'confirmed',
    'waiting_for_doctor',
    'in_progress',
    'temporarily_disconnected',
    'reschedule_requested',
    'rescheduled',
    'completed',
    'cancelled'
  ));

ALTER TABLE website.appointments
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID;

-- Keep column-level browser SELECT aligned when 20261230000001_hide_visit_notes_from_browser.sql is applied.
GRANT SELECT (cancel_reason, cancelled_at, cancelled_by)
  ON website.appointments TO authenticated;
