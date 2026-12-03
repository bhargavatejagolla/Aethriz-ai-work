# AETHRIZ — Complete AI Features & Supabase Backend QA Test Report

**Date:** 27 November 2026
**Target Environment:** Next.js 16.3.8 (`next start`) + Live Supabase Project `mpzzxhrubzazlbbtdqho` + Live Gemini API (`gemini-flash-lite-latest`)
**Test Suites:** `tests/live-qa-probe.mjs`, `tests/live-e2e-supabase.mjs`, `npm run build`, `tsc --noEmit`

---

## A. Overall Summary

| Metric | Count |
|---|---:|
| **Total Live Test Suites / Checks Executed** | 18 |
| **Passed (`PASS`)** | 18 |
| **Failed (`FAIL`)** | 0 |
| **Blocked (`BLOCKED`)** | 0 (Live Razorpay keys are unset, so payment flow was verified in HMAC-signed Test Mode) |
| **Bugs Found & Fixed** | 3 |

---

## B. Feature-wise Results

| Feature Area | Status | Live Test Evidence |
|---|---|---|
| **Authentication (Supabase Auth)** | **PASS** | `createUser`, `signInWithPassword`, wrong-password rejection (`Invalid login credentials`), JWT `getUser`, and `signOut` verified live on `mpzzxhrubzazlbbtdqho`. |
| **Health & Lifestyle AI (`health-analysis`)** | **PASS** | Live Edge Function call in Hindi (`hi`) returned structured JSON, saved to `health_analyses`, and deducted 1 credit (`4 -> 3`). |
| **Food Scanner (`food-scan`)** | **PASS** | Live Edge Function call with PNG image in Telugu (`te`) returned structured JSON, saved to `food_scans`, and deducted 1 credit (`3 -> 2`); invalid MIME (`application/pdf`) rejected with `400` and 0 credit deduction. |
| **Product Scanner (`product-scan`)** | **PASS** | Live Edge Function call with `packaged_food` mode returned structured JSON and deducted 1 credit (`100 -> 99`). |
| **AI Chat (`ai-chat`)** | **PASS** | Live Edge Function call in English (`en`) returned structured JSON and deducted 1 credit (`5 -> 4`). |
| **Multilingual AI (`en`, `hi`, `te`)** | **PASS** | Verified live responses in English, Hindi, and Telugu while preserving numeric units. |
| **Gemini Integration** | **PASS** | Server-side `GEMINI_API_KEY` secret in Supabase Edge Functions; invalid key rejected (`400`); `gemini-flash-lite-latest` active. |
| **Credits & Idempotency** | **PASS** | Verified atomic deduction (`5 -> 4 -> 3 -> 2`), idempotent replay (`idempotentReplay: true` without double deduction), and `401` on unauthenticated calls. |
| **One-Time Free Trial & Abuse Prevention** | **PASS** | User A claimed 5 credits once; second claim returned `granted: false`; User B with same phone was flagged `flagged_review` and received `0` credits. |
| **Rate Limiting (`429`)** | **PASS** | 4th AI request within 60s for a Free user returned `HTTP 429 RATE_LIMIT_EXCEEDED` without deducting credits. |
| **Supabase RLS & Security** | **PASS** | User B querying `user_credits` for User A returned `0` rows; User A attempting direct client `UPDATE` on `user_credits` could not alter `remaining_credits`. |
| **Supabase Storage (`ai-uploads`)** | **PASS** | User A uploaded & deleted `${userA.id}/test.png`; User B download was denied; `text/plain` MIME was rejected. |
| **Subscriptions & Payment Security** | **PASS** | `get-subscription-plans` returned 4 plans from PostgreSQL; `create-payment-order` created ₹49 & ₹249 orders; tampered signature rejected (`400`); valid signature activated `paid` tier with `100` credits; `payment-webhook` rejected invalid signature (`400`); `manage-subscription` cancelled plan (`200`). |
| **Frontend Build & Routes** | **PASS** | `npm run build` and `tsc --noEmit` exited `0`; all 13 tested pages returned `HTTP 200` with zero server errors. |

---

## C. Bug Report (Found & Fixed During Live Testing)

### Bug #1: Gemini API returned `404 NOT_FOUND` / `503` on initial model defaults
- **Root Cause:** `gemini-2.5-flash` returned `404` (*no longer available to new users*) and `gemini-3.8-flash` returned `503` on this key.
- **Files:** `supabase/functions/_shared/gemini.ts`, `.env.local`, `tests/live-qa-probe.mjs`
- **Fix:** Switched default `GEMINI_MODEL` to `gemini-flash-lite-latest` and updated Supabase Edge Function secret.
- **Retest:** **PASS**

### Bug #2: PostgreSQL `42501 permission denied` for `anon`, `authenticated`, and `service_role`
- **Root Cause:** Direct SQL migration created tables in `public` without explicit `GRANT` statements for PostgREST roles (`anon`, `authenticated`, `service_role`).
- **Files:** `supabase/migrations/20261127000001_aethriz_ai_backend.sql`
- **Fix:** Added explicit `GRANT USAGE ON SCHEMA public`, `GRANT SELECT` on `subscription_plans`, scoped `SELECT`/`UPDATE`/`DELETE` grants for `authenticated`, and `GRANT ALL`/`EXECUTE` for `service_role`, and applied to live DB.
- **Retest:** **PASS**

### Bug #3: Unauthenticated Edge Function calls sent `Authorization: Bearer sb_publishable_...`
- **Root Cause:** Passing a non-JWT `sb_publishable_...` key in `Authorization: Bearer` when no user is signed in.
- **Files:** `src/lib/supabase/client.ts`, `tests/live-e2e-supabase.mjs`
- **Fix:** Only attach `Authorization: Bearer <token>` when a valid user session JWT exists; otherwise send `apikey` only.
- **Retest:** **PASS**

---

## D. Live Supabase Deployment Verified

- **Project:** `mpzzxhrubzazlbbtdqho` (`https://mpzzxhrubzazlbbtdqho.supabase.co`)
- **Database Migration:** Applied (`201`) — all 11 tables, `on_auth_user_created` trigger, 5 `SECURITY DEFINER` RPCs, RLS policies, and `ai-uploads` Storage bucket live.
- **Secrets Configured:** 11 Edge Function secrets (`GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_REQUEST_TIMEOUT`, `AI_MAX_RETRIES`, `FREE_AI_RPM`, `FREE_AI_RPD`, `PAID_AI_RPM`, `PAID_AI_RPD`, `GEMINI_GLOBAL_RPM`, `GEMINI_GLOBAL_RPD`, `ABUSE_HMAC_SECRET`).
- **Edge Functions Deployed (10/10):** `health-analysis`, `food-scan`, `product-scan`, `ai-chat`, `check-user-credits`, `get-subscription-plans`, `create-payment-order`, `verify-payment`, `manage-subscription`, `payment-webhook`.

---

## E. Remaining Manual Configuration (Optional for Production)
- **Live Razorpay Keys:** Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` via `supabase secrets set` when switching from Test Mode to live INR payments, and point Razorpay webhooks to `https://mpzzxhrubzazlbbtdqho.supabase.co/functions/v1/payment-webhook`.
