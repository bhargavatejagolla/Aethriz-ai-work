-- =============================================================================
-- Migration: Create dedicated `website.patients` table in `website` schema
-- Consolidates all patient identity, lifestyle, vitals, and clinical profile
-- fields strictly inside the isolated `website` schema.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS website;

CREATE TABLE IF NOT EXISTS website.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES website.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  dob DATE,
  gender TEXT DEFAULT '',
  address TEXT DEFAULT '',
  age_group TEXT DEFAULT '',
  age_cohort TEXT DEFAULT '',
  diet TEXT DEFAULT '',
  goals TEXT[] NOT NULL DEFAULT '{}'::text[],
  activity TEXT DEFAULT '',
  sleep_hours NUMERIC DEFAULT 7,
  preferred_language TEXT DEFAULT 'English',
  height NUMERIC,
  weight NUMERIC,
  bp TEXT,
  medical_history TEXT,
  allergies TEXT,
  profile_image TEXT,
  other_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_patients_user_id ON website.patients (user_id);
CREATE INDEX IF NOT EXISTS idx_website_patients_email ON website.patients (LOWER(email));

DROP TRIGGER IF EXISTS trg_website_patients_updated_at ON website.patients;
CREATE TRIGGER trg_website_patients_updated_at
  BEFORE UPDATE ON website.patients
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

GRANT ALL ON website.patients TO postgres, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON website.patients TO authenticated;

ALTER TABLE website.patients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Patients manage own patient record" ON website.patients;
CREATE POLICY "Patients manage own patient record"
  ON website.patients FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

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

-- Backfill existing website patients from website.users + user_profiles + health_details
INSERT INTO website.patients (
  user_id,
  full_name,
  email,
  phone,
  dob,
  gender,
  address,
  height,
  weight,
  bp,
  medical_history,
  allergies,
  profile_image,
  created_at,
  updated_at
)
SELECT
  u.id,
  COALESCE(up.name, ''),
  u.email,
  COALESCE(up.phone, ''),
  up.dob,
  COALESCE(up.gender, ''),
  COALESCE(up.address, ''),
  hd.height,
  hd.weight,
  hd.bp,
  hd.medical_history,
  hd.allergies,
  up.profile_image,
  u.created_at,
  COALESCE(hd.updated_at, up.updated_at, u.updated_at)
FROM website.users u
LEFT JOIN website.user_profiles up ON up.user_id = u.id
LEFT JOIN website.health_details hd ON hd.user_id = u.id
WHERE u.role IN ('user', 'patient')
ON CONFLICT (user_id) DO NOTHING;
