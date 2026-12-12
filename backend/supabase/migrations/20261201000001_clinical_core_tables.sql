-- =============================================================================
-- DEPRECATED LEGACY DRAFT (DO NOT RUN ON SHARED SUPABASE PROJECT)
-- Superseded by `backend/supabase/website_schema.sql` and
-- `backend/supabase/migrations/20261212000001_website_rls_hardening.sql`.
-- Kept only for historical reference; running this collides with the mobile
-- team's `public` schema and lacks `website` schema isolation + verified RLS.
-- =============================================================================
-- AETHRIZ Clinical Core Tables & Row-Level Security (RLS)
-- Run this in Supabase SQL Editor for project: qdtxawmubszzrsgxlslt
-- =============================================================================

-- 1. public.users (Identity & Role mapping, 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'user', 'doctor', 'admin', 'nurse')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. public.user_profiles (Patient profile details)
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT,
  phone TEXT,
  dob DATE,
  gender TEXT,
  address TEXT,
  profile_image TEXT,
  preferred_language TEXT DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. public.doctor_profiles (Clinicians; defaults to 'unverified')
CREATE TABLE IF NOT EXISTS public.doctor_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  specialization TEXT,
  qualification TEXT,
  experience INT DEFAULT 0,
  registration_no TEXT,
  bio TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'rejected')),
  availability JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. public.health_details (Patient vitals, BP, sugar, diet, activity)
CREATE TABLE IF NOT EXISTS public.health_details (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  height NUMERIC,
  weight NUMERIC,
  bp TEXT,
  sugar_level TEXT,
  diet_preference TEXT,
  activity_level TEXT,
  medical_history TEXT,
  allergies TEXT,
  other_details JSONB DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. public.appointments (Matches live appointments schema)
CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID,
  patient_id UUID,
  patient_name TEXT,
  doctor_name TEXT,
  doctor_specialty TEXT,
  time_slot TEXT,
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  meeting_link TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  appointment_end_time TIMESTAMPTZ
);

-- 6. public.articles (Medical articles authored by verified doctors)
CREATE TABLE IF NOT EXISTS public.articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID REFERENCES public.doctor_profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT,
  content TEXT,
  category TEXT,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. public.dev_sms_logs (Development OTP logging)
CREATE TABLE IF NOT EXISTS public.dev_sms_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,
  otp_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- Row-Level Security (RLS)
-- =============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

-- Users can read/update their own identity row
DROP POLICY IF EXISTS "users_self_select" ON public.users;
CREATE POLICY "users_self_select" ON public.users
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "users_self_update" ON public.users;
CREATE POLICY "users_self_update" ON public.users
  FOR UPDATE USING (auth.uid() = id);

-- Patient profiles: own read/write
DROP POLICY IF EXISTS "user_profiles_self_all" ON public.user_profiles;
CREATE POLICY "user_profiles_self_all" ON public.user_profiles
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Doctor profiles: verified doctors are public; doctors can manage own row
DROP POLICY IF EXISTS "doctor_profiles_public_verified" ON public.doctor_profiles;
CREATE POLICY "doctor_profiles_public_verified" ON public.doctor_profiles
  FOR SELECT USING (verification_status = 'verified' OR auth.uid() = user_id);

DROP POLICY IF EXISTS "doctor_profiles_self_write" ON public.doctor_profiles;
CREATE POLICY "doctor_profiles_self_write" ON public.doctor_profiles
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Health details: own read/write
DROP POLICY IF EXISTS "health_details_self_all" ON public.health_details;
CREATE POLICY "health_details_self_all" ON public.health_details
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Appointments: patients and doctors can see/manage their own appointments
DROP POLICY IF EXISTS "appointments_participant_select" ON public.appointments;
CREATE POLICY "appointments_participant_select" ON public.appointments
  FOR SELECT USING (auth.uid() = patient_id OR auth.uid() = doctor_id);

DROP POLICY IF EXISTS "appointments_patient_insert" ON public.appointments;
CREATE POLICY "appointments_patient_insert" ON public.appointments
  FOR INSERT WITH CHECK (auth.uid() = patient_id);

-- Articles: published articles are public
DROP POLICY IF EXISTS "articles_public_published" ON public.articles;
CREATE POLICY "articles_public_published" ON public.articles
  FOR SELECT USING (status = 'published');
