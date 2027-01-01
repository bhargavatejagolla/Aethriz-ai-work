-- =============================================================================
-- AETHRIZ Website Backend — Isolated PostgreSQL Schema (`website`)
-- Purpose: Completely isolates Website DB tables from Mobile App `public` schema
--          inside the shared Supabase PostgreSQL project.
--
-- IMPORTANT SETUP STEP IN SUPABASE DASHBOARD:
--   1. Run this entire script in Supabase Dashboard -> SQL Editor.
--   2. Go to Project Settings -> Data API -> Exposed schemas
--      and add `website` alongside `public`.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS website;

-- Ensure Supabase API roles can access the `website` schema
GRANT USAGE ON SCHEMA website TO postgres, anon, authenticated, service_role;

-- Helper trigger function scoped to `website` schema (never touches `public`)
CREATE OR REPLACE FUNCTION website.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- 1. website.users (Central Website Account Registry — BOTH patients & doctors)
--    Enforces "One Email One User" on the website.
-- =============================================================================
CREATE TABLE IF NOT EXISTS website.users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'patient', 'doctor', 'admin', 'nurse')),
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_users_email ON website.users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_website_users_role ON website.users (role);

DROP TRIGGER IF EXISTS trg_website_users_updated_at ON website.users;
CREATE TRIGGER trg_website_users_updated_at
  BEFORE UPDATE ON website.users
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

-- =============================================================================
-- 2. website.user_profiles (Patients / Users ONLY)
-- =============================================================================
CREATE TABLE IF NOT EXISTS website.user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES website.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  dob DATE,
  gender TEXT DEFAULT '',
  address TEXT DEFAULT '',
  profile_image TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_user_profiles_user_id ON website.user_profiles (user_id);

DROP TRIGGER IF EXISTS trg_website_user_profiles_updated_at ON website.user_profiles;
CREATE TRIGGER trg_website_user_profiles_updated_at
  BEFORE UPDATE ON website.user_profiles
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

-- =============================================================================
-- 3. website.doctor_profiles (Doctors ONLY — starts `pending` / Unverified)
-- =============================================================================
CREATE TABLE IF NOT EXISTS website.doctor_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES website.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  specialization TEXT NOT NULL DEFAULT 'General Medicine',
  qualification TEXT DEFAULT '',
  experience INT NOT NULL DEFAULT 0,
  registration_no TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  availability JSONB NOT NULL DEFAULT '{}'::jsonb,
  profile_image TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_doctor_profiles_user_id ON website.doctor_profiles (user_id);
CREATE INDEX IF NOT EXISTS idx_website_doctor_profiles_status ON website.doctor_profiles (verification_status);

DROP TRIGGER IF EXISTS trg_website_doctor_profiles_updated_at ON website.doctor_profiles;
CREATE TRIGGER trg_website_doctor_profiles_updated_at
  BEFORE UPDATE ON website.doctor_profiles
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

-- =============================================================================
-- 4. website.health_details (Patient Vitals, Clinical & Lifestyle Metrics)
-- =============================================================================
CREATE TABLE IF NOT EXISTS website.health_details (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES website.users(id) ON DELETE CASCADE,
  height NUMERIC,
  weight NUMERIC,
  bp TEXT,
  medical_history TEXT,
  allergies TEXT,
  other_details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_health_details_user_id ON website.health_details (user_id);

DROP TRIGGER IF EXISTS trg_website_health_details_updated_at ON website.health_details;
CREATE TRIGGER trg_website_health_details_updated_at
  BEFORE UPDATE ON website.health_details
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

-- =============================================================================
-- 4b. website.patients (Dedicated Patient Table — All Patient Details in `website`)
-- =============================================================================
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

-- =============================================================================
-- 4c. website.user_anatomy_profiles (3D Anatomy Explorer & Visualization Prefs)
-- =============================================================================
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

DROP TRIGGER IF EXISTS trg_website_user_anatomy_profiles_updated_at ON website.user_anatomy_profiles;
CREATE TRIGGER trg_website_user_anatomy_profiles_updated_at
  BEFORE UPDATE ON website.user_anatomy_profiles
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

-- =============================================================================
-- 5. website.appointments (Patient <-> Doctor Consultations)
-- =============================================================================
CREATE TABLE IF NOT EXISTS website.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL,
  doctor_id UUID NOT NULL,
  appointment_date TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed'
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
    )),
  type TEXT NOT NULL DEFAULT 'online'
    CHECK (type IN ('online', 'offline')),
  notes TEXT DEFAULT '',
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_appointments_patient_id ON website.appointments (patient_id);
CREATE INDEX IF NOT EXISTS idx_website_appointments_doctor_id ON website.appointments (doctor_id);
CREATE INDEX IF NOT EXISTS idx_website_appointments_date ON website.appointments (appointment_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_appointments_unique_active_slot
  ON website.appointments (doctor_id, appointment_date)
  WHERE status <> 'cancelled';

DROP TRIGGER IF EXISTS trg_website_appointments_updated_at ON website.appointments;
CREATE TRIGGER trg_website_appointments_updated_at
  BEFORE UPDATE ON website.appointments
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

-- =============================================================================
-- 6. website.articles & website.article_reviews
-- =============================================================================
CREATE TABLE IF NOT EXISTS website.articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General health',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'published', 'rejected')),
  cover_image TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_articles_status ON website.articles (status);
CREATE INDEX IF NOT EXISTS idx_website_articles_doctor_id ON website.articles (doctor_id);

DROP TRIGGER IF EXISTS trg_website_articles_updated_at ON website.articles;
CREATE TRIGGER trg_website_articles_updated_at
  BEFORE UPDATE ON website.articles
  FOR EACH ROW EXECUTE FUNCTION website.set_updated_at();

CREATE TABLE IF NOT EXISTS website.article_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES website.articles(id) ON DELETE CASCADE,
  reviewer_id UUID,
  decision TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 7. website.audit_logs & website.dev_sms_logs
-- =============================================================================
CREATE TABLE IF NOT EXISTS website.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  target_table TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_audit_logs_created_at ON website.audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS website.dev_sms_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,
  otp TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_dev_sms_logs_created_at ON website.dev_sms_logs (created_at DESC);

-- =============================================================================
-- 8. Privileges & Row-Level Security (RLS)
-- =============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA website TO postgres, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA website TO postgres, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA website TO authenticated;
-- Visit notes are read only by the website API; browsers get the other appointment columns.
REVOKE SELECT ON website.appointments FROM authenticated;
GRANT SELECT (id, patient_id, doctor_id, appointment_date, status, type, cancel_reason, cancelled_at, cancelled_by, created_at, updated_at)
  ON website.appointments TO authenticated;
GRANT SELECT ON website.doctor_profiles, website.articles TO anon;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA website TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA website
  GRANT ALL ON TABLES TO postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA website
  GRANT ALL ON SEQUENCES TO postgres, service_role;

ALTER TABLE website.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.doctor_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.health_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.user_anatomy_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.article_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE website.dev_sms_logs ENABLE ROW LEVEL SECURITY;

-- website.users policies (prevent self-escalation of role via client UPDATE)
DROP POLICY IF EXISTS "Users read own website user row" ON website.users;
CREATE POLICY "Users read own website user row"
  ON website.users FOR SELECT TO authenticated
  USING (auth.uid() = id);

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

-- website.user_profiles policies (patients own row; verified doctors ONLY for booked patients)
DROP POLICY IF EXISTS "Patients manage own profile" ON website.user_profiles;
CREATE POLICY "Patients manage own profile"
  ON website.user_profiles FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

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

-- website.doctor_profiles policies
DROP POLICY IF EXISTS "Public views verified doctors" ON website.doctor_profiles;
CREATE POLICY "Public views verified doctors"
  ON website.doctor_profiles FOR SELECT TO anon, authenticated
  USING (verification_status = 'verified' OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Doctors insert own unverified profile" ON website.doctor_profiles;
CREATE POLICY "Doctors insert own unverified profile"
  ON website.doctor_profiles FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status = 'pending'
    AND EXISTS (SELECT 1 FROM website.users u WHERE u.id = auth.uid() AND u.role = 'doctor')
  );

DROP POLICY IF EXISTS "Doctors update own profile without self-verifying" ON website.doctor_profiles;
CREATE POLICY "Doctors update own profile without self-verifying"
  ON website.doctor_profiles FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status IN ('pending', 'verified', 'rejected')
    AND verification_status = (
      SELECT dp.verification_status
      FROM website.doctor_profiles dp
      WHERE dp.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Doctors delete own unverified profile" ON website.doctor_profiles;
CREATE POLICY "Doctors delete own unverified profile"
  ON website.doctor_profiles FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND verification_status = 'pending');

-- website.health_details policies (strictly own row or verified doctor with care relationship)
DROP POLICY IF EXISTS "Patients manage own health details" ON website.health_details;
CREATE POLICY "Patients manage own health details"
  ON website.health_details FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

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

-- website.patients policies (strictly own row or verified doctor with care relationship)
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

-- website.user_anatomy_profiles policies
DROP POLICY IF EXISTS "Users can view own anatomy profile" ON website.user_anatomy_profiles;
CREATE POLICY "Users can view own anatomy profile"
  ON website.user_anatomy_profiles FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own anatomy profile" ON website.user_anatomy_profiles;
CREATE POLICY "Users can insert own anatomy profile"
  ON website.user_anatomy_profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own anatomy profile" ON website.user_anatomy_profiles;
CREATE POLICY "Users can update own anatomy profile"
  ON website.user_anatomy_profiles FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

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

-- website.appointments policies
DROP POLICY IF EXISTS "Participants read own appointments" ON website.appointments;
CREATE POLICY "Participants read own appointments"
  ON website.appointments FOR SELECT TO authenticated
  USING (
    auth.uid() = patient_id
    OR auth.uid() = doctor_id
    OR EXISTS (
      SELECT 1 FROM website.doctor_profiles dp
      WHERE dp.user_id = auth.uid() AND dp.id = appointments.doctor_id
    )
  );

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

-- website.articles & website.article_reviews policies
DROP POLICY IF EXISTS "Public reads published articles" ON website.articles;
CREATE POLICY "Public reads published articles"
  ON website.articles FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    OR auth.uid() = doctor_id
    OR EXISTS (
      SELECT 1 FROM website.doctor_profiles dp
      WHERE dp.user_id = auth.uid() AND dp.id = articles.doctor_id
    )
  );

DROP POLICY IF EXISTS "Doctors submit articles" ON website.articles;
CREATE POLICY "Doctors submit articles"
  ON website.articles FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pending'
    AND EXISTS (
      SELECT 1 FROM website.doctor_profiles dp
      WHERE dp.user_id = auth.uid()
        AND dp.verification_status = 'verified'
        AND (dp.id = articles.doctor_id OR dp.user_id = articles.doctor_id)
    )
  );

DROP POLICY IF EXISTS "Doctors read reviews for own articles" ON website.article_reviews;
CREATE POLICY "Doctors read reviews for own articles"
  ON website.article_reviews FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM website.articles a
      JOIN website.doctor_profiles dp ON (dp.id = a.doctor_id OR dp.user_id = a.doctor_id)
      WHERE a.id = article_reviews.article_id AND dp.user_id = auth.uid()
    )
  );

-- =============================================================================
-- 9. Storage Buckets & Strict Folder Ownership Policies
-- =============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'doctor-documents',
  'doctor-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'article-images',
  'article-images',
  true,
  10485760,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Doctors upload own verification docs" ON storage.objects;
CREATE POLICY "Doctors upload own verification docs"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'doctor-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Doctors read own verification docs" ON storage.objects;
CREATE POLICY "Doctors read own verification docs"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'doctor-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Public reads article images" ON storage.objects;
CREATE POLICY "Public reads article images"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'article-images');

DROP POLICY IF EXISTS "Authenticated doctors upload article images" ON storage.objects;
CREATE POLICY "Authenticated doctors upload article images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'article-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
