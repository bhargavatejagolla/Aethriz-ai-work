-- Safe, backward-compatible migration for full video consultation & notifications workflow
-- Does not drop or mutate any existing appointment, user, or payment records.

ALTER TABLE website.appointments
  ADD COLUMN IF NOT EXISTS scheduled_end_time timestamptz,
  ADD COLUMN IF NOT EXISTS meeting_session_id text,
  ADD COLUMN IF NOT EXISTS waiting_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS waiting_notification_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS consultation_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS consultation_ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS actual_duration_sec integer,
  ADD COLUMN IF NOT EXISTS reschedule_reason_category text,
  ADD COLUMN IF NOT EXISTS reschedule_reason text,
  ADD COLUMN IF NOT EXISTS reschedule_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS reschedule_requested_by uuid,
  ADD COLUMN IF NOT EXISTS original_appointment_id uuid REFERENCES website.appointments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS replacement_appointment_id uuid REFERENCES website.appointments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_reference text;

CREATE INDEX IF NOT EXISTS idx_appointments_waiting_alert
  ON website.appointments (status, waiting_started_at)
  WHERE status = 'waiting_for_doctor';

CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date
  ON website.appointments (doctor_id, appointment_date);

CREATE TABLE IF NOT EXISTS website.consultation_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid REFERENCES website.appointments(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL,
  recipient_role text NOT NULL CHECK (recipient_role IN ('patient', 'doctor', 'admin')),
  type text NOT NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('high', 'normal', 'low')),
  title text NOT NULL,
  message text NOT NULL,
  dedupe_key text UNIQUE,
  action_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  is_dismissed boolean NOT NULL DEFAULT false,
  is_resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  dismissed_at timestamptz,
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_consult_notif_recipient
  ON website.consultation_notifications (recipient_user_id, is_dismissed, is_resolved, created_at DESC);

ALTER TABLE website.consultation_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own consultation notifications" ON website.consultation_notifications;
CREATE POLICY "Users can view own consultation notifications"
  ON website.consultation_notifications
  FOR SELECT
  USING (auth.uid() = recipient_user_id);

DROP POLICY IF EXISTS "Users can update own consultation notifications" ON website.consultation_notifications;
CREATE POLICY "Users can update own consultation notifications"
  ON website.consultation_notifications
  FOR UPDATE
  USING (auth.uid() = recipient_user_id);
