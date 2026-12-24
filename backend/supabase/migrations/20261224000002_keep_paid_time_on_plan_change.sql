-- NOT YET APPLIED. Requires 20261127000001 (subscription tables) to be applied first.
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

  -- Time already paid for is carried onto the new plan.
  SELECT GREATEST(NOW(), COALESCE(MAX(end_date), NOW())) INTO v_end_date
  FROM public.user_subscriptions
  WHERE user_id = p_user_id AND subscription_status = 'active';

  UPDATE public.user_subscriptions
  SET subscription_status = 'superseded', cancelled_at = NOW()
  WHERE user_id = p_user_id AND subscription_status = 'active';

  v_end_date := v_end_date + make_interval(months => v_plan.duration_months);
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
