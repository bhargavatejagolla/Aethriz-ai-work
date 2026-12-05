-- User Anatomy Profile & Visualization Preferences with Strict RLS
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

ALTER TABLE website.user_anatomy_profiles ENABLE ROW LEVEL SECURITY;

-- Patients & users can read/insert/update only their own anatomy profile
CREATE POLICY "Users can view own anatomy profile"
  ON website.user_anatomy_profiles
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own anatomy profile"
  ON website.user_anatomy_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own anatomy profile"
  ON website.user_anatomy_profiles
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Doctors can read anatomy profiles only for patients who have appointments with them
CREATE POLICY "Doctors can view authorized patient anatomy profiles"
  ON website.user_anatomy_profiles
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.appointments a
      WHERE a.patient_id = user_anatomy_profiles.user_id
        AND a.doctor_id = auth.uid()
    )
  );
