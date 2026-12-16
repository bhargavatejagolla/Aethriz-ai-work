-- ============================================================================
-- AETHRIZ SUPABASE BACKEND ARCHITECTURE MIGRATION
-- Tables, Triggers, Atomic Credit/Rate-Limit RPCs, Storage & Strict RLS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. USER PROFILES (references auth.users)
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Aethriz User',
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  role TEXT NOT NULL DEFAULT 'patient',
  diet TEXT,
  goals JSONB NOT NULL DEFAULT '[]'::jsonb,
  health_profile JSONB,
  health_consent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. USER CREDITS
CREATE TABLE IF NOT EXISTS public.user_credits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  total_credits INTEGER NOT NULL DEFAULT 0 CHECK (total_credits >= 0),
  used_credits INTEGER NOT NULL DEFAULT 0 CHECK (used_credits >= 0),
  remaining_credits INTEGER NOT NULL DEFAULT 0 CHECK (remaining_credits >= 0),
  account_type TEXT NOT NULL DEFAULT 'free' CHECK (account_type IN ('free', 'paid')),
  last_credit_grant_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. TRIAL ENTITLEMENTS (One-Time Free AI Trial)
CREATE TABLE IF NOT EXISTS public.trial_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  trial_status TEXT NOT NULL DEFAULT 'pending' CHECK (trial_status IN ('pending', 'granted', 'flagged_review', 'exhausted')),
  trial_started_at TIMESTAMPTZ,
  trial_ended_at TIMESTAMPTZ,
  phone_hmac TEXT,
  abuse_signal_hash TEXT,
  review_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trial_phone_hmac ON public.trial_entitlements(phone_hmac);
CREATE INDEX IF NOT EXISTS idx_trial_abuse_hash ON public.trial_entitlements(abuse_signal_hash);

-- 4. AI USAGE LOGS
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  feature_type TEXT NOT NULL,
  credits_used INTEGER NOT NULL DEFAULT 1,
  request_status TEXT NOT NULL CHECK (request_status IN ('reserved', 'succeeded', 'failed_refunded')),
  request_id TEXT NOT NULL UNIQUE,
  summary TEXT,
  response_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_created ON public.ai_usage_logs(user_id, created_at DESC);

-- 5. SUBSCRIPTION PLANS
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY,
  plan_name TEXT NOT NULL,
  duration_months INTEGER NOT NULL CHECK (duration_months >= 0),
  price INTEGER NOT NULL CHECK (price >= 0),
  credits_per_billing_period INTEGER NOT NULL CHECK (credits_per_billing_period >= 0),
  description TEXT NOT NULL DEFAULT '',
  benefits JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.subscription_plans (id, plan_name, duration_months, price, credits_per_billing_period, description, benefits, is_active)
VALUES
  ('free', 'Free', 0, 0, 3, 'One-time 3 lifetime free AI credits for new verified users.', '["3 lifetime AI credits","Health & lifestyle analysis","Food & product scanning","24+ multilingual AI"]'::jsonb, TRUE),
  ('monthly', 'Monthly', 1, 49, 100, 'Flexible monthly access to Aethriz AI intelligence.', '["100 AI credits per billing month","Health & lifestyle analysis","Food & product scanning","24+ multilingual AI","Priority rate limits (10 req/min)"]'::jsonb, TRUE),
  ('six_months', '6 Months', 6, 249, 100, 'Save 15% with 6 months of continuous AI health tracking.', '["100 AI credits every month for 6 months","Health & lifestyle analysis","Food & product scanning","24+ multilingual AI","Priority rate limits (10 req/min)"]'::jsonb, TRUE),
  ('yearly', 'Yearly', 12, 449, 100, 'Best value annual plan for year-round AI health insights.', '["100 AI credits every month for 12 months","Health & lifestyle analysis","Food & product scanning","24+ multilingual AI","Priority rate limits (10 req/min)"]'::jsonb, TRUE)
ON CONFLICT (id) DO UPDATE SET
  plan_name = EXCLUDED.plan_name,
  duration_months = EXCLUDED.duration_months,
  price = EXCLUDED.price,
  credits_per_billing_period = EXCLUDED.credits_per_billing_period,
  description = EXCLUDED.description,
  benefits = EXCLUDED.benefits,
  is_active = EXCLUDED.is_active;

-- 6. USER SUBSCRIPTIONS
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id),
  subscription_status TEXT NOT NULL CHECK (subscription_status IN ('active', 'cancelled', 'expired', 'superseded')),
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  next_billing_date TIMESTAMPTZ,
  last_credit_allocation_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_subs_user_status ON public.user_subscriptions(user_id, subscription_status);

-- 7. PAYMENT TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.user_subscriptions(id),
  plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id),
  payment_gateway TEXT NOT NULL DEFAULT 'razorpay',
  gateway_order_id TEXT UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  amount INTEGER NOT NULL,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('created', 'captured', 'failed', 'refunded')),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_user_created ON public.payment_transactions(user_id, created_at DESC);

-- 8. AI RATE LIMITS
CREATE TABLE IF NOT EXISTS public.ai_rate_limits (
  rate_key TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  request_count INTEGER NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  violations INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. HEALTH ANALYSES & FOOD SCANS HISTORY
CREATE TABLE IF NOT EXISTS public.health_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  input_json JSONB NOT NULL,
  result_json JSONB NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.food_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scan_type TEXT NOT NULL,
  item_name TEXT NOT NULL,
  result_json JSONB NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- TRIGGER: Auto-create user_profiles & empty user_credits on auth.users signup
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, full_name, email, phone, preferred_language, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    LOWER(NEW.email),
    NEW.phone,
    COALESCE(NEW.raw_user_meta_data->>'preferred_language', 'en'),
    COALESCE(NEW.raw_user_meta_data->>'role', 'patient')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_credits (user_id, total_credits, used_credits, remaining_credits, account_type)
  VALUES (NEW.id, 0, 0, 0, 'free')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- RPC 1: One-Time Free Trial Eligibility & 5 Credit Grant
-- ============================================================================
CREATE OR REPLACE FUNCTION public.claim_one_time_trial(
  p_user_id UUID,
  p_phone_hmac TEXT DEFAULT NULL,
  p_abuse_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email_confirmed TIMESTAMPTZ;
  v_existing public.trial_entitlements%ROWTYPE;
  v_phone_matches INTEGER := 0;
  v_abuse_matches INTEGER := 0;
BEGIN
  SELECT email_confirmed_at INTO v_email_confirmed
  FROM auth.users WHERE id = p_user_id;

  IF v_email_confirmed IS NULL THEN
    RETURN jsonb_build_object('granted', FALSE, 'status', 'unverified', 'reason', 'Email verification required.');
  END IF;

  SELECT * INTO v_existing
  FROM public.trial_entitlements
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF FOUND THEN
    RETURN jsonb_build_object('granted', FALSE, 'status', v_existing.trial_status, 'reason', 'Trial already processed.');
  END IF;

  IF p_phone_hmac IS NOT NULL THEN
    SELECT COUNT(*) INTO v_phone_matches
    FROM public.trial_entitlements
    WHERE phone_hmac = p_phone_hmac AND trial_status IN ('granted', 'exhausted');
  END IF;

  IF p_abuse_hash IS NOT NULL THEN
    SELECT COUNT(*) INTO v_abuse_matches
    FROM public.trial_entitlements
    WHERE abuse_signal_hash = p_abuse_hash
      AND trial_status IN ('granted', 'exhausted')
      AND created_at >= NOW() - INTERVAL '30 days';
  END IF;

  IF v_phone_matches >= 1 OR v_abuse_matches >= 2 THEN
    INSERT INTO public.trial_entitlements (user_id, trial_status, phone_hmac, abuse_signal_hash, review_reason)
    VALUES (p_user_id, 'flagged_review', p_phone_hmac, p_abuse_hash, 'Duplicate phone or device/network cluster detected.');

    RETURN jsonb_build_object('granted', FALSE, 'status', 'flagged_review', 'reason', 'Account flagged for trial verification.');
  END IF;

  INSERT INTO public.trial_entitlements (user_id, trial_status, trial_started_at, phone_hmac, abuse_signal_hash)
  VALUES (p_user_id, 'granted', NOW(), p_phone_hmac, p_abuse_hash);

  INSERT INTO public.user_credits (user_id, total_credits, used_credits, remaining_credits, account_type, last_credit_grant_at)
  VALUES (p_user_id, 3, 0, 3, 'free', NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    total_credits = public.user_credits.total_credits + 3,
    remaining_credits = public.user_credits.remaining_credits + 3,
    last_credit_grant_at = NOW(),
    updated_at = NOW();

  RETURN jsonb_build_object('granted', TRUE, 'status', 'granted', 'credits_granted', 3);
END;
$$;

-- ============================================================================
-- RPC 2: Atomic Rate Limiter
-- ============================================================================
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_rate_key TEXT,
  p_user_id UUID,
  p_limit INTEGER,
  p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.ai_rate_limits%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  INSERT INTO public.ai_rate_limits (rate_key, user_id, request_count, window_start, violations)
  VALUES (p_rate_key, p_user_id, 0, v_now, 0)
  ON CONFLICT (rate_key) DO NOTHING;

  SELECT * INTO v_row
  FROM public.ai_rate_limits
  WHERE rate_key = p_rate_key
  FOR UPDATE;

  IF v_row.window_start + make_interval(secs => p_window_seconds) <= v_now THEN
    UPDATE public.ai_rate_limits
    SET request_count = 1, window_start = v_now, updated_at = v_now
    WHERE rate_key = p_rate_key;

    RETURN jsonb_build_object('allowed', TRUE, 'remaining', GREATEST(0, p_limit - 1));
  END IF;

  IF v_row.request_count >= p_limit THEN
    UPDATE public.ai_rate_limits
    SET violations = violations + 1, updated_at = v_now
    WHERE rate_key = p_rate_key;

    RETURN jsonb_build_object(
      'allowed', FALSE,
      'remaining', 0,
      'retry_after_seconds', CEIL(EXTRACT(EPOCH FROM (v_row.window_start + make_interval(secs => p_window_seconds) - v_now)))
    );
  END IF;

  UPDATE public.ai_rate_limits
  SET request_count = request_count + 1, updated_at = v_now
  WHERE rate_key = p_rate_key;

  RETURN jsonb_build_object('allowed', TRUE, 'remaining', GREATEST(0, p_limit - (v_row.request_count + 1)));
END;
$$;

-- ============================================================================
-- RPC 3: Sync Subscription & Atomic Credit Reservation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reserve_ai_credit(
  p_user_id UUID,
  p_feature_type TEXT,
  p_request_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_credits public.user_credits%ROWTYPE;
  v_sub RECORD;
  v_usage public.ai_usage_logs%ROWTYPE;
BEGIN
  -- 1. Check idempotency key
  SELECT * INTO v_usage
  FROM public.ai_usage_logs
  WHERE request_id = p_request_id;

  IF FOUND THEN
    SELECT remaining_credits INTO v_credits.remaining_credits
    FROM public.user_credits WHERE user_id = p_user_id;

    IF v_usage.request_status = 'succeeded' THEN
      RETURN jsonb_build_object(
        'status', 'idempotent_replay',
        'response_json', v_usage.response_json,
        'remaining_credits', COALESCE(v_credits.remaining_credits, 0)
      );
    ELSIF v_usage.request_status = 'reserved' THEN
      RETURN jsonb_build_object('status', 'in_progress');
    END IF;
  END IF;

  -- 2. Lock user_credits row
  SELECT * INTO v_credits
  FROM public.user_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'exhausted', 'remaining_credits', 0, 'account_type', 'free');
  END IF;

  -- 3. Expire overdue subscriptions & allocate monthly credits if a new billing month began
  UPDATE public.user_subscriptions
  SET subscription_status = 'expired'
  WHERE user_id = p_user_id AND subscription_status = 'active' AND end_date < NOW();

  SELECT s.*, p.credits_per_billing_period INTO v_sub
  FROM public.user_subscriptions s
  JOIN public.subscription_plans p ON p.id = s.plan_id
  WHERE s.user_id = p_user_id AND s.subscription_status = 'active'
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    IF COALESCE(v_sub.last_credit_allocation_at, v_sub.start_date) + INTERVAL '1 month' <= NOW() THEN
      UPDATE public.user_credits
      SET total_credits = v_sub.credits_per_billing_period,
          remaining_credits = v_sub.credits_per_billing_period,
          account_type = 'paid',
          last_credit_grant_at = NOW(),
          updated_at = NOW()
      WHERE user_id = p_user_id
      RETURNING * INTO v_credits;

      UPDATE public.user_subscriptions
      SET last_credit_allocation_at = NOW(),
          next_billing_date = CASE WHEN NOW() + INTERVAL '1 month' <= end_date THEN NOW() + INTERVAL '1 month' ELSE NULL END
      WHERE id = v_sub.id;
    END IF;
  ELSIF v_credits.account_type = 'paid' THEN
    UPDATE public.user_credits
    SET account_type = 'free', updated_at = NOW()
    WHERE user_id = p_user_id
    RETURNING * INTO v_credits;
  END IF;

  -- 4. Check balance
  IF v_credits.remaining_credits <= 0 THEN
    RETURN jsonb_build_object(
      'status', 'exhausted',
      'remaining_credits', 0,
      'account_type', v_credits.account_type
    );
  END IF;

  -- 5. Atomic deduction
  UPDATE public.user_credits
  SET remaining_credits = remaining_credits - 1,
      used_credits = used_credits + 1,
      updated_at = NOW()
  WHERE user_id = p_user_id AND remaining_credits >= 1;

  INSERT INTO public.ai_usage_logs (user_id, feature_type, credits_used, request_status, request_id)
  VALUES (p_user_id, p_feature_type, 1, 'reserved', p_request_id)
  ON CONFLICT (request_id) DO UPDATE SET request_status = 'reserved', credits_used = 1;

  RETURN jsonb_build_object(
    'status', 'reserved',
    'credits_before', v_credits.remaining_credits,
    'credits_after', v_credits.remaining_credits - 1,
    'account_type', v_credits.account_type
  );
END;
$$;

-- ============================================================================
-- RPC 4: Settle or Refund Credit Reservation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.settle_ai_credit(
  p_user_id UUID,
  p_request_id TEXT,
  p_success BOOLEAN,
  p_summary TEXT,
  p_response_json JSONB DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining INTEGER;
BEGIN
  IF p_success THEN
    UPDATE public.ai_usage_logs
    SET request_status = 'succeeded',
        summary = p_summary,
        response_json = p_response_json
    WHERE user_id = p_user_id AND request_id = p_request_id;
  ELSE
    UPDATE public.user_credits
    SET remaining_credits = remaining_credits + 1,
        used_credits = GREATEST(0, used_credits - 1),
        updated_at = NOW()
    WHERE user_id = p_user_id;

    UPDATE public.ai_usage_logs
    SET request_status = 'failed_refunded',
        credits_used = 0,
        summary = p_summary
    WHERE user_id = p_user_id AND request_id = p_request_id;
  END IF;

  SELECT remaining_credits INTO v_remaining
  FROM public.user_credits WHERE user_id = p_user_id;

  IF COALESCE(v_remaining, 0) = 0 THEN
    UPDATE public.trial_entitlements
    SET trial_status = 'exhausted', trial_ended_at = NOW()
    WHERE user_id = p_user_id AND trial_status = 'granted';
  END IF;

  RETURN COALESCE(v_remaining, 0);
END;
$$;

-- ============================================================================
-- RPC 5: Activate Verified Subscription Payment
-- ============================================================================
CREATE OR REPLACE FUNCTION public.activate_subscription_payment(
  p_user_id UUID,
  p_order_id TEXT,
  p_payment_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.payment_transactions%ROWTYPE;
  v_plan public.subscription_plans%ROWTYPE;
  v_sub_id UUID;
  v_end_date TIMESTAMPTZ;
  v_next_billing TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_tx
  FROM public.payment_transactions
  WHERE gateway_order_id = p_order_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment order not found';
  END IF;

  IF v_tx.payment_status = 'captured' AND v_tx.subscription_id IS NOT NULL THEN
    RETURN jsonb_build_object('already_activated', TRUE);
  END IF;

  SELECT * INTO v_plan FROM public.subscription_plans WHERE id = v_tx.plan_id;

  UPDATE public.user_subscriptions
  SET subscription_status = 'superseded', cancelled_at = NOW()
  WHERE user_id = p_user_id AND subscription_status = 'active';

  v_end_date := NOW() + make_interval(months => v_plan.duration_months);
  v_next_billing := CASE WHEN NOW() + INTERVAL '1 month' <= v_end_date THEN NOW() + INTERVAL '1 month' ELSE NULL END;

  INSERT INTO public.user_subscriptions (
    user_id, plan_id, subscription_status, start_date, end_date, next_billing_date, last_credit_allocation_at
  )
  VALUES (
    p_user_id, v_plan.id, 'active', NOW(), v_end_date, v_next_billing, NOW()
  )
  RETURNING id INTO v_sub_id;

  INSERT INTO public.user_credits (user_id, total_credits, remaining_credits, account_type, last_credit_grant_at)
  VALUES (p_user_id, v_plan.credits_per_billing_period, v_plan.credits_per_billing_period, 'paid', NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    total_credits = EXCLUDED.total_credits,
    remaining_credits = EXCLUDED.remaining_credits,
    account_type = 'paid',
    last_credit_grant_at = NOW(),
    updated_at = NOW();

  UPDATE public.payment_transactions
  SET payment_status = 'captured',
      gateway_payment_id = p_payment_id,
      subscription_id = v_sub_id,
      verified_at = NOW()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object('already_activated', FALSE, 'subscription_id', v_sub_id);
END;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trial_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

-- user_profiles: Users can read and update their own profile only
CREATE POLICY "Users read own profile" ON public.user_profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users update own profile" ON public.user_profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- user_credits: Read-only for user; mutations restricted to SECURITY DEFINER RPC / Edge Functions
CREATE POLICY "Users read own credits" ON public.user_credits FOR SELECT USING (auth.uid() = user_id);

-- trial_entitlements: Read-only for user
CREATE POLICY "Users read own trial" ON public.trial_entitlements FOR SELECT USING (auth.uid() = user_id);

-- ai_usage_logs: Read-only for user
CREATE POLICY "Users read own usage logs" ON public.ai_usage_logs FOR SELECT USING (auth.uid() = user_id);

-- subscription_plans: Public read for active plans
CREATE POLICY "Anyone can read active plans" ON public.subscription_plans FOR SELECT USING (is_active = TRUE);

-- user_subscriptions: Read-only for user
CREATE POLICY "Users read own subscriptions" ON public.user_subscriptions FOR SELECT USING (auth.uid() = user_id);

-- payment_transactions: Read-only for user
CREATE POLICY "Users read own payments" ON public.payment_transactions FOR SELECT USING (auth.uid() = user_id);

-- health_analyses & food_scans: Users read/delete their own records
CREATE POLICY "Users read own health analyses" ON public.health_analyses FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users delete own health analyses" ON public.health_analyses FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Users read own food scans" ON public.food_scans FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users delete own food scans" ON public.food_scans FOR DELETE USING (auth.uid() = user_id);

-- ============================================================================
-- SUPABASE STORAGE BUCKET & USER-SCOPED POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('ai-uploads', 'ai-uploads', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Users upload own AI images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'ai-uploads' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users read own AI images" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'ai-uploads' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users delete own AI images" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'ai-uploads' AND auth.uid()::text = (storage.foldername(name))[1]);

-- ============================================================================
-- EXPLICIT ROLE GRANTS (Required for PostgREST anon & authenticated access)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT SELECT ON public.subscription_plans TO anon, authenticated;
GRANT SELECT, UPDATE ON public.user_profiles TO authenticated;
GRANT SELECT ON public.user_credits, public.trial_entitlements, public.ai_usage_logs, public.user_subscriptions, public.payment_transactions TO authenticated;
GRANT SELECT, DELETE ON public.health_analyses, public.food_scans TO authenticated;
