-- =============================================================================
-- Migration: Website Schema Consolidation & RLS Hardening
-- Run in Supabase Dashboard -> SQL Editor for project qdtxawmubszzrsgxlslt
-- Safe & idempotent: tightens RLS on `website.*` without touching `public.*`.
-- =============================================================================

-- 1. Ensure website.user_anatomy_profiles exists and is properly indexed/triggered
CREATE TABLE IF NOT EXISTS website.user_anatomy_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'doctor', 'admin')),
  gender_identity TEXT,
  anatomy_profile TEXT CHECK (anatomy_profile IN ('male', 'female')),
  age_group TEXT NOT NULL DEFAULT 'young' CHECK (age_group IN ('child', 'young', 'adult', 'senior')),
  anatomy_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

GRANT ALL ON website.user_anatomy_profiles TO postgres, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON website.user_anatomy_profiles TO authenticated;

ALTER TABLE website.user_anatomy_profiles ENABLE ROW LEVEL SECURITY;

-- 2. Prevent double-booking active appointment slots at the Postgres level
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_appointments_unique_active_slot
  ON website.appointments (doctor_id, appointment_date)
  WHERE status <> 'cancelled';

-- 3. Tighten website.users so authenticated clients cannot self-escalate role
DROP POLICY IF EXISTS "Users insert own website user row" ON website.users;
CREATE POLICY "Users insert own website user row"
  ON website.users FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id AND role IN ('user', 'patient', 'doctor'));

DROP POLICY IF EXISTS "Users update own website user row" ON website.users;
CREATE POLICY "Users update own website user row"
  ON website.users FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT u.role FROM website.users u WHERE u.id = auth.uid())
  );

-- 4. Restrict doctor SELECT on patient PHI strictly to VERIFIED doctors with an active/past consultation
DROP POLICY IF EXISTS "Doctors read patient cohort profiles" ON website.user_profiles;
CREATE POLICY "Doctors read patient cohort profiles"
  ON website.user_profiles FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM website.doctor_profiles dp
      JOIN website.appointments a
        ON (a.doctor_id = dp.id OR a.doctor_id = dp.user_id)
      WHERE dp.user_id = auth.uid()
        AND dp.verification_status = 'verified'
        AND a.patient_id = website.user_profiles.user_id
        AND a.status <> 'cancelled'
    )
  );

DROP POLICY IF EXISTS "Doctors read patient health details" ON website.health_details;
CREATE POLICY "Doctors read patient health details"
  ON website.health_details FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM website.doctor_profiles dp
      JOIN website.appointments a
        ON (a.doctor_id = dp.id OR a.doctor_id = dp.user_id)
      WHERE dp.user_id = auth.uid()
        AND dp.verification_status = 'verified'
        AND a.patient_id = website.health_details.user_id
        AND a.status <> 'cancelled'
    )
  );

DROP POLICY IF EXISTS "Doctors read patient records" ON website.patients;
CREATE POLICY "Doctors read patient records"
  ON website.patients FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM website.doctor_profiles dp
      JOIN website.appointments a
        ON (a.doctor_id = dp.id OR a.doctor_id = dp.user_id)
      WHERE dp.user_id = auth.uid()
        AND dp.verification_status = 'verified'
        AND a.patient_id = website.patients.user_id
        AND a.status <> 'cancelled'
    )
  );

DROP POLICY IF EXISTS "Doctors can view authorized patient anatomy profiles" ON website.user_anatomy_profiles;
CREATE POLICY "Doctors can view authorized patient anatomy profiles"
  ON website.user_anatomy_profiles FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM website.doctor_profiles dp
      JOIN website.appointments a
        ON (a.doctor_id = dp.id OR a.doctor_id = dp.user_id)
      WHERE dp.user_id = auth.uid()
        AND dp.verification_status = 'verified'
        AND a.patient_id = website.user_anatomy_profiles.user_id
        AND a.status <> 'cancelled'
    )
  );

-- 5. Enforce verified-doctor constraint on appointment booking & updates via RLS
DROP POLICY IF EXISTS "Patients book appointments" ON website.appointments;
CREATE POLICY "Patients book appointments"
  ON website.appointments FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = patient_id
    AND EXISTS (
      SELECT 1 FROM website.doctor_profiles dp
      WHERE (dp.id = appointments.doctor_id OR dp.user_id = appointments.doctor_id)
        AND dp.verification_status = 'verified'
    )
  );

DROP POLICY IF EXISTS "Participants update own appointments" ON website.appointments;
CREATE POLICY "Participants update own appointments"
  ON website.appointments FOR UPDATE TO authenticated
  USING (
    auth.uid() = patient_id
    OR auth.uid() = doctor_id
    OR EXISTS (
      SELECT 1 FROM website.doctor_profiles dp
      WHERE dp.user_id = auth.uid()
        AND dp.verification_status = 'verified'
        AND dp.id = appointments.doctor_id
    )
  );
