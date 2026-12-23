# Threat model: AETHRIZ Backend
<!-- threat-model-format: 1 -->

## System
AETHRIZ is a multi-role bio-health web platform built on Next.js 16 (App Router) and Supabase (Auth, PostgreSQL `website` schema with RLS, Storage, and Deno Edge Functions).
The `backend/` directory contains Next.js API route handlers (`backend/api/**`), server-side auth/data helpers (`backend/lib/**`), Supabase Deno Edge Functions (`backend/supabase/functions/**`), and PostgreSQL schema/migrations (`backend/supabase/**`).
It is operated by Aethriz AI Healthcare And Advanced Research Private Limited as an internet-facing multi-tenant web application (assumed), deployed on Vercel (Next.js) and Supabase Cloud (assumed).

## Principals
- P1 Unauthenticated internet user: Anyone reaching public API routes, auth hooks, or payment webhook endpoints. Controls HTTP method, headers, query params, and JSON/multipart bodies. Trusted for: nothing.
- P2 Authenticated patient: A signed-in user with a Supabase Auth JWT or SSR cookie. Controls their own profile, vitals, AI prompts, and appointment bookings. Trusted for: reading and updating only their own records and initiating their own AI/payment flows.
- P3 Authenticated doctor (unverified or verified): A user with a `website.doctor_profiles` row. Controls clinician registration documents, articles, availability, and workspace queries. Trusted for: managing their own profile/articles and, only when `verification_status === 'verified'`, viewing PHI for patients with a non-cancelled appointment relationship.
- P4 Administrator: An operator authenticated via `aethriz_admin_session` HMAC-signed cookie (`ADMIN_EMAIL` / `ADMIN_PASSWORD`). Controls clinician verification, article approval, and admin data queries. Trusted for: platform-wide clinical governance and user/doctor administration.
- P5 External webhook / auth hook callers: Razorpay payment webhooks (`x-razorpay-signature`) and Supabase Auth SMS hooks (`SUPABASE_AUTH_HOOK_SECRET`). Controls signed webhook payloads. Trusted for: triggering payment activation or OTP dispatch only after cryptographic/secret verification.

## Assets
- A1 Patient PHI & medical records: Health details, vitals, blood pressure, medical history, allergies, and appointments in `website.patients`, `website.user_profiles`, `website.health_details`, and `website.appointments`.
- A2 Clinician verification & credentials: Doctor registration documents, verification status (`pending`/`verified`/`rejected`), and clinical privileges.
- A3 Admin & service-role authority: `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` (bypasses RLS) and `ADMIN_SESSION_SECRET` / `aethriz_admin_session` tokens.
- A4 Payment & subscription state: `payment_transactions`, `webhook_events`, subscription activation RPCs, and AI usage credits.
- A5 User credentials & OTPs: Supabase Auth sessions, OAuth sync, and SMS OTPs.

## Wanted
- W1 Cross-tenant or unauthorized PHI access (IDOR / broken authorization) where a patient, unauthenticated caller, or unverified/unrelated doctor reads or modifies another patient's medical data (assumed). Where: S1, S2, S5. Why: Direct compromise of A1.
- W2 Authentication or privilege escalation (forging admin session, bypassing `requireDoctor`/`requireAuthUser`, or self-escalating `role` in `website.users`) (assumed). Where: S1, S3, S5. Why: Grants A2 or A3.
- W3 Payment, subscription, or AI credit bypass (forging Razorpay webhooks, replaying events, or bypassing credit checks) (assumed). Where: S4. Why: Compromises A4.
- W4 Webhook / Auth-hook spoofing or OTP leakage in production (assumed). Where: S3, S4. Why: Compromises A5.
- W5 Injection, SSRF, or unsafe file upload (malicious clinician document upload, SQL/prompt/header injection) (assumed). Where: S1, S2, S4. Why: Compromises A1, A3, or host integrity.

## Not wanted
<!-- Empty for initial draft. Add entries for accepted risks or classes closed as non-actionable by owners. -->

## Validation
- V1 Every finding must name the lower-trust principal (P1–P5), the entry point/request, the missing or bypassed control in source, and the concrete affected resource or security outcome.
- V2 Static source-first verification only in Unit Review mode; findings depending on unverified deployment settings or external Supabase/Vercel config must be marked as conditional / needing owner confirmation.

## Surfaces
### S1 Patient & Clinical API Routes
- paths: `backend/api/patient/**`, `backend/api/appointments/**`, `backend/api/anatomy-profile/**`, `backend/api/health-analysis/**`, `backend/api/ai-chat/**`, `backend/api/translate/**`, `backend/api/edge/**`
- reached by: P1, P2, P3
- input: JSON bodies, query parameters (`userId`), `Authorization: Bearer` JWT or SSR cookies.
- invariants:
  - I1 Protected routes verify caller identity via `requireAuthUser` before accessing user data. Enforced: `backend/lib/authGuard.ts` `requireAuthUser`.
  - I2 Cross-user patient data access (`userId !== auth.userId`) is permitted only to verified doctors with a non-cancelled appointment relationship. Enforced: `backend/api/patient/data/route.ts` `GET`, `backend/lib/authGuard.ts` `doctorHasPatientRelationship`.
- sinks: Service-role Supabase queries (`supabaseAdmin`), Gemini AI API calls, video session creation.

### S2 Doctor, Admin & Public Content APIs
- paths: `backend/api/doctor/**`, `backend/api/doctors/**`, `backend/api/admin/**`, `backend/api/articles/**`, `backend/api/contact/**`, `backend/api/join-team/**`, `backend/api/health/**`
- reached by: P1, P3, P4
- input: JSON bodies, multipart/form-data (clinician document uploads), `aethriz_admin_session` cookie, Bearer JWT.
- invariants:
  - I3 Admin endpoints verify the HMAC-signed `aethriz_admin_session` cookie and `ADMIN_EMAIL` before returning or mutating data. Enforced: `backend/lib/adminAuth.ts` `verifyAdminRequest`.
  - I4 Doctor workspace endpoints require an authenticated `doctor_profiles` record (and `verifiedOnly: true` for patient data). Enforced: `backend/lib/authGuard.ts` `requireDoctor`.
- sinks: Service-role DB writes, Supabase Storage document uploads/reads, clinician/article status updates.

### S3 Auth & SMS Hook Routes
- paths: `backend/api/auth/**`
- reached by: P1, P2, P5
- input: Login credentials, OAuth sync payloads, dev-OTP requests, Supabase Auth SMS hook JSON payloads.
- invariants:
  - I5 Admin login compares email and password using SHA-256 + `crypto.timingSafeEqual` and issues a 24-hour HMAC-SHA256 cookie. Enforced: `backend/lib/adminAuth.ts` `isValidAdminCredentials`, `createAdminToken`.
  - I6 Production SMS hook requests check for hook signature headers when `SUPABASE_AUTH_HOOK_SECRET` is set. Enforced: `backend/api/auth/send-sms-hook/route.ts` `POST`.
- sinks: Admin cookie issuance, OTP logging/SMS dispatch, Supabase Auth user/credential sync.

### S4 Supabase Edge Functions (AI, Credits & Payments)
- paths: `backend/supabase/functions/**`
- reached by: P1, P2, P5
- input: HTTP JSON requests, `Authorization` headers, Razorpay webhook payloads (`x-razorpay-signature`).
- invariants:
  - I7 Payment webhook verifies `x-razorpay-signature` via HMAC-SHA256 + `timingSafeEqualHex` and deduplicates `event_id` in `webhook_events` before activating subscriptions. Enforced: `backend/supabase/functions/payment-webhook/index.ts`.
  - I8 Authenticated Edge Functions validate the caller's JWT via `getUserClient` / `requireAuthenticatedUser`. Enforced: `backend/supabase/functions/_shared/supabase.ts` `requireAuthenticatedUser`.
- sinks: `getAdminClient()` service-role DB RPCs (`activate_subscription_payment`), Gemini API calls, payment state updates.

### S5 Database Schema & RLS Policies
- paths: `backend/supabase/migrations/**`, `backend/supabase/schema.sql`, `backend/supabase/website_schema.sql`, `backend/supabase/config.toml`, `backend/lib/**`
- reached by: P2, P3, P4 (via Supabase PostgREST or server helpers)
- input: Authenticated PostgREST queries and server-side Supabase client calls.
- invariants:
  - I9 `website.users` RLS prevents authenticated users from inserting `admin` role or updating their own `role` column. Enforced: `backend/supabase/migrations/20261212000001_website_rls_hardening.sql`.
  - I10 `website.user_profiles`, `website.health_details`, and `website.patients` RLS restricts doctor `SELECT` access to verified doctors with a non-cancelled appointment for that patient. Enforced: `backend/supabase/migrations/20261212000001_website_rls_hardening.sql`.
- sinks: PostgreSQL tables in `website` schema, RLS policy evaluation, unique slot indexes.

## Global invariants
- G1 Admin session tokens are signed with HMAC-SHA256 (`ADMIN_SESSION_SECRET` or `SUPABASE_SECRET_KEY`) and verified with `crypto.timingSafeEqual`. Enforced: `backend/lib/adminAuth.ts` `verifyAdminToken`.
- G2 Routes using `supabaseAdmin` (service role, bypassing RLS) must enforce caller authentication and authorization in application code before querying or mutating records. Enforced: `backend/lib/authGuard.ts`, `backend/lib/adminAuth.ts`.
