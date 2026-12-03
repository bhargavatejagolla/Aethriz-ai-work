# AETHRIZ Backend PRD — Independent Principal Architect Review Report

| Audit Metadata | Audit Details |
| :--- | :--- |
| **Document Under Review** | `docs/BACKEND_ARCHITECTURE_PRD.md` (v1.0.0) |
| **Reviewer Role** | Independent Principal Software Architect & Healthcare Systems Auditor |
| **Review Date** | 15 November 2026 |
| **Target Codebase** | AETHRIZ Platform (`main` @ `e602466`) |
| **Audit Mandates** | (1) Domain Work Guide Ref: AAHAAR/NTC/2026-27/02<br>(2) Backend PRD Proposal v0.1<br>(3) Live Repository & Forensic Code Audit |
| **Audit Verdict & Status** | **`REVIEWED – Business decisions pending`** |
| **Approval Blockers** | 12 Unresolved Executive Business Decisions requiring CEO sign-off; 5 schema omissions; Prisma exclusion constraint migration caveat. |

---

## 1. Executive Critique & Architectural Verdict

The `BACKEND_ARCHITECTURE_PRD.md` is a highly detailed, technically sophisticated engineering document. It correctly recognizes that the existing repository is a static visual prototype, rejects client-side identity and hardcoded data, and designs an enterprise-grade modular monolith backed by PostgreSQL 16 on AWS RDS Multi-AZ.

However, an independent Principal Architect review must be uncompromising: **the document cannot be marked "Approved for Developer Handoff"**. Doing so risks engineering teams building critical workflows based on unvalidated business assumptions.

### Top Critical Audit Findings:
1. **Premature Approval Status**: The PRD was marked as "Approved for Developer Handoff". In a regulated healthcare platform, an engineering blueprint cannot be approved when 12 core business decisions (including the mobile app system of record, cancellation penalties, GST liability, and legal video recording policies) remain unresolved. The status is hereby corrected to **`REVIEWED – Business decisions pending`**.
2. **Prisma ORM vs. PostgreSQL Exclusion Constraints Incompatibility**: The PRD correctly mandates `EXCLUDE USING gist` on `(doctor_id, slot_range)` to mathematically prevent double bookings. However, it fails to warn developers that Prisma schema definitions (`schema.prisma`) **cannot natively express or manage PostgreSQL exclusion constraints**. A developer running `prisma db push` or naive migrations would wipe or fail to create this critical constraint. Explicit raw SQL migration guardrails must be documented.
3. **Database Schema Omissions**: While the PRD lists 23 core tables, several supporting entities referenced in the architectural narratives were omitted from the formal entity catalog in Section 15.2:
   * `calendar_overrides` (doctor vacation and ad-hoc blockouts).
   * `languages` (master language catalog with capability flags).
   * `notification_preferences` (channel opt-ins and health alert toggles).
   * `push_subscriptions` (VAPID endpoint and browser keys).
   * `article_likes` (user engagement join table).
4. **Invented Requirements Masked as Specifications**: The PRD presents specific numerical formulas (e.g., a 25/25/25/25 weighted health score, a 98% OCR accuracy target, and a 2-hour cancellation penalty) as established requirements. These must be clearly categorized as `[PROPOSAL]` and `[OPEN]`, not presented as authoritative directives from the client.
5. **Transactional Outbox vs. Direct Redis Enqueuing**: Section 10.4 depicts `RecordsModule` and `AIModule` enqueuing jobs directly into Redis. If a database transaction fails after the Redis job is enqueued, workers will process orphan jobs against non-existent database rows. All worker jobs must be mediated by the Transactional Outbox or enqueued strictly post-commit.

---

## 2. Factual Verification of Codebase Claims

Every claim made in the PRD regarding the existing repository was audited line-by-line against `main` @ `e602466`:

| Claim in PRD | Verified Location in Repo | Audit Result | Forensic Observation |
| :--- | :--- | :--- | :--- |
| **Next.js Version** | `package.json` L12 | **VERIFIED [FACT]** | `next: 16.3.8`, `react: 19.2.8`, `three: ^0.186.1`. Within critical CVE range. |
| **Prerendered Routes** | Build Output / Server Headers | **VERIFIED [FACT]** | 21 routes prerendered (`x-nextjs-prerender: 1`). Zero API routes under `src/app/api`. |
| **Mock Identity in Storage** | `src/lib/auth.ts` L71–89 | **VERIFIED [FACT]** | `getSession()` and `saveSession()` read/write `localStorage.getItem("aethriz_session")`. |
| **Plaintext Credentials** | `src/lib/auth.ts` L16–69 | **VERIFIED [FACT]** | `MOCK_USERS` exposes `patient123`, `doctor123`, `admin123`, `nurse123` in plaintext. |
| **Client-Side Role Forgery** | `src/app/login/page.tsx` L63 | **VERIFIED [FACT]** | Fallback sets `role: email.includes("doctor") ? "doctor" : "patient"`. |
| **Mock Phone OTP** | `src/app/login/page.tsx` L344 | **VERIFIED [FACT]** | Button triggers `alert("Mock OTP generated: 123456")`; OTP input state is unread. |
| **Deleted Admin & Nurse Portals** | Git Log PR #2 (`4a061f7`) | **VERIFIED [FACT]** | `src/app/admin/page.tsx` and `nurse-queue/page.tsx` deleted. Login redirect produces 404. |
| **Hardcoded Doctor Directory** | `src/app/doctors/page.tsx` L28 | **VERIFIED [FACT]** | `DOCTORS_DATA` is a hardcoded array of 8 doctors. L640 claims "all 8 verified doctors". |
| **Fixed Booking Calendar** | `src/app/booking/page.tsx` L168 | **VERIFIED [FACT]** | `CALENDAR_DAYS` hardcodes `Fri, 30 Oct` as `Today`. Platform fee hardcoded at ₹49 (L235). |
| **Simulated Doctor Application** | `src/app/doctor/join/page.tsx` L78 | **VERIFIED [FACT]** | `handleSubmit` waits 1200 ms and opens modal. L130 displays static "NMC registration verified". |
| **Simulated Story Moderation** | `src/app/stories/page.tsx` L244 | **VERIFIED [FACT]** | `handleShareStorySubmit` clears input and triggers toast; submitted text is discarded. |
| **Hardcoded Health Score 81** | `src/app/health-check-in/page.tsx` L412 | **VERIFIED [FACT]** | Vitality Index permanently renders `81 / 100` and `81%`. BMI calculation (L26–32) is real. |
| **Food Scanner Preset Bypass** | `src/app/food-scanner/page.tsx` L166 | **VERIFIED [FACT]** | `handleFileChange` forces `setSelectedPreset(PRESET_FOODS[0])`, setting 220 kcal for all images. |
| **3D Anatomy Demographic Gap** | `src/components/anatomy/anatomy.ts` L156 | **VERIFIED [FACT]** | `Atlas` type declares `sex?: 'male'`. Only adult male binary chunks exist (`body-0` to `body-14`). |
| **Language Support Gap** | `src/lib/language.ts` L5 | **VERIFIED [FACT]** | Supports `"en" \| "hi"` only, despite landing page claiming "22+ languages" and Work Guide asking for 24+. |
| **Simulated DPDP Deletion** | `src/app/profile/page.tsx` L869–886 | **VERIFIED [FACT]** | Delete modal claims to purge ABHA and clinical records, but merely executes `handleSignOut()`. |

---

## 3. Audit of Invented Requirements vs. Official Directives

A rigorous classification was performed across all business rules, numerical thresholds, and service choices:

| Requirement Area | Classification | Evidentiary Basis & Assessment | Corrective Action Required |
| :--- | :--- | :--- | :--- |
| **Health Score Formula** | **`[PROPOSAL]`** | Work Guide Step 2A mandates analyzing health parameters, but does NOT define a 25/25/25/25 weighting. | Must be reviewed and certified by a clinical advisor before implementation. |
| **Free Trial Definition** | **`[OPEN]`** | Work Guide Step 2D mandates "one free trial" but does not define units (analysis vs. food vs. bundle). | CEO Amrita Saini must formally confirm if trial = 1 bundle (1 health + 1 food scan). |
| **Platform Fee & Taxes** | **`[FACT]`** (Fee) / **`[PROPOSAL]`** (GST) | ₹49 platform fee is hardcoded in `booking/page.tsx` L235. 18% GST was added by architecture. | Tax counsel must confirm GST liability model (AETHRIZ as Merchant of Record vs. platform agent). |
| **Doctor Consultation Fees** | **`[FACT]`** (Mock) / **`[OPEN]`** (Policy) | Hardcoded fees (₹800/₹1000) exist in code. Who controls pricing (doctor vs. platform) is undefined. | Executive decision required on fee governance and specialty pricing brackets. |
| **Cancellation & Refunds** | **`[OPEN]`** | No cancellation logic exists in the repo. The 2-hour window and penalties were proposed. | Executive sign-off required on patient refund terms and no-show penalties. |
| **Mobile System of Record** | **`[OPEN]`** | Work Guide Step 7 requires cross-platform sync. App codebase does not exist in this repository. | Confirm whether mobile app has an independent backend or will consume this web backend. |
| **AI Provider (Bedrock/Claude)** | **`[PROPOSAL]`** | Anthropic Claude 3.5 Sonnet on AWS Bedrock was selected based on clinical reasoning and data privacy. | Legal review of AWS Bedrock Business Associate Agreement (BAA) and Zero Data Retention terms. |
| **OCR Accuracy (98%)** | **`[PROPOSAL]`** | Engineering benchmark for Textract + LLM pipeline; not an official client SLA. | Establish internal testing dataset to measure baseline extraction accuracy against Indian lab formats. |
| **WebRTC Provider (100ms)** | **`[PROPOSAL]`** | 100ms.live proposed due to domestic Indian infrastructure and WebRTC compliance. | Commercial agreement and video recording legal policy must be confirmed. |
| **Language Rollout** | **`[OPEN]`** | Work Guide mandates 24+ languages; repo has 2. 6-language staged roadmap was proposed. | Marketing and Operations must approve Phase 1 (`en`, `hi`) and Phase 3 expansion languages. |
| **Doctor Verification Rule** | **`[PROPOSAL]`** | Two-person rule (Reviewer clinical check + Admin NMC portal verification) proposed for safety. | Clinical Operations must ratify the two-person verification protocol and assign review personnel. |

---

## 4. Architecture & Consistency Audit

### 4.1 Prisma ORM and PostgreSQL Exclusion Constraints
* **The Conflict**: PostgreSQL's `EXCLUDE USING gist (doctor_id WITH =, slot_range WITH &&)` is the single best mechanism to prevent double bookings. However, Prisma's schema definition language does not support `EXCLUDE` constraints.
* **The Risk**: If an engineer runs `prisma db push`, Prisma will either fail or attempt to alter the table, potentially dropping the raw constraint.
* **Architectural Remedy**:
  1. The exclusion constraint must be managed strictly via raw SQL migration files created using `prisma migrate dev --create-only`.
  2. The production CI/CD pipeline must enforce `prisma migrate deploy` and prohibit `prisma db push`.
  3. Developers must enable the `btree_gist` extension in the initial migration script:
     ```sql
     CREATE EXTENSION IF NOT EXISTS btree_gist;
     ```

### 4.2 Asynchronous Worker & Outbox Architecture
* **The Defect**: Section 10.4 depicted `RecordsModule` directly enqueuing jobs to BullMQ. If the database transaction rolling into `medical_records` aborts, an orphan job is left in Redis.
* **Architectural Remedy**: All background processing (OCR extraction, AI narrative generation, PDF rendering) must follow the **Transactional Outbox Pattern**. The domain module writes entity changes and an `outbox_events` record within a single database transaction. A dedicated outbox poller or Debezium CDC relay enqueues the BullMQ job only after commit.

### 4.3 Identifier Ambiguity in Booking Flow
* **The Defect**: Section 18.3 designated the output of `POST /v1/appointments/holds` as `holdId`, while Section 18.4 referred to `appointmentId`.
* **Architectural Remedy**: Clarify that a held slot creates a row in `appointments` with `status = 'HELD'`. The identifier returned is the `appointmentId`. The terminology has been standardized across all documentation to eliminate developer confusion.

---

## 5. Database Architecture Audit

### 5.1 Missing Supporting Tables Identified
The database review revealed 5 missing entity specifications required by the business logic:

1. **`calendar_overrides`**: Required to allow doctors to block out vacations, sick days, or emergency leaves without deleting their recurring `availability_rules`.
2. **`languages`**: Required to support Section 29's 3-tier localization model with explicit capability flags (`ui_ready`, `ai_ready`, `safety_text_ready`).
3. **`notification_preferences`**: Required to persist patient opt-ins/opt-outs for SMS, email, and web push, and to honor health alert toggles present on the `/profile` page.
4. **`push_subscriptions`**: Required to store browser VAPID push endpoints and cryptographic keys (`p256dh`, `auth`).
5. **`article_likes`**: Required to prevent duplicate likes and track user engagement on community stories.

*All 5 tables have been fully specified with columns, constraints, and indexes in the updated PRD.*

---

## 6. Healthcare, Security & Regulatory Audit

| Compliance Regime | Mandatory Statutory Requirement | PRD Architectural Compliance Status | Action Required Prior to Launch |
| :--- | :--- | :--- | :--- |
| **DPDP Act 2023** | Section 5: Unambiguous, itemized notice and consent. No pre-ticked boxes. | **COMPLIANT**: Versioned `consent_records` table with IP, timestamp, and purpose logging. | Legal review of consent text and Privacy Policy copy. |
| **DPDP Act 2023** | Section 12: Right to erasure. | **COMPLIANT**: Soft-delete with 30-day grace period, followed by complete PII cryptographic purge. | Confirmation of 3-year medical record retention override with legal counsel. |
| **Telemedicine 2020** | Regulation 3.1: Registered Medical Practitioner (RMP) verification. | **COMPLIANT**: Two-person verification rule before profile publishing; NMC registration encrypted. | Manual NMC lookup operational procedure documented. |
| **Telemedicine 2020** | Regulation 3.7: Digital consultation record retention for 3 years. | **COMPLIANT**: Consultation notes and prescriptions stored immutably in S3 and RDS. | Formally verify clinical note template meets NMC prescription guidelines. |
| **CERT-In 2022** | Mandatory 6-hour cybersecurity incident reporting window. | **COMPLIANT**: Documented in incident management runbook. | Appoint 24/7 on-call security officer and CERT-In contact liaison. |
| **CERT-In 2022** | Mandatory 180-day log retention within Indian jurisdiction. | **COMPLIANT**: Hot audit partition in RDS; S3 Object Lock archive in `ap-south-1`. | Quarterly restore drill scheduled in DevOps runbook. |
| **AI Safety / CDSCO** | Prevention of unauthorized autonomous medical diagnosis. | **COMPLIANT**: AI Gateway intercepts red-flag symptoms; injects non-diagnostic disclaimers. | Clinical review of emergency symptom keyword dictionary. |

---

## 7. Audit Conclusion & Deliverable Roadmap

The AETHRIZ Backend Architecture PRD is structurally sound, highly comprehensive, and technically viable. By resolving the 5 database omissions, clarifying the Prisma migration constraints, standardizing API identifiers, and classifying open business decisions honestly, the blueprint provides a safe foundation for development.

The accompanying deliverables provide full transparency for leadership and engineering:
1. [`docs/PRD_REVIEW_REPORT.md`](file:///d:/Github/aethriz-website/docs/PRD_REVIEW_REPORT.md): This architectural review and critique.
2. [`docs/PRD_ISSUES_AND_OPEN_DECISIONS.md`](file:///d:/Github/aethriz-website/docs/PRD_ISSUES_AND_OPEN_DECISIONS.md): The exhaustive register of issues, technical risks, and business decisions requiring executive sign-off.
3. [`docs/PRD_TRACEABILITY_MATRIX.md`](file:///d:/Github/aethriz-website/docs/PRD_TRACEABILITY_MATRIX.md): Complete traceability mapping every official requirement to modules, APIs, database entities, and acceptance tests.
4. [`docs/BACKEND_ARCHITECTURE_PRD.md`](file:///d:/Github/aethriz-website/docs/BACKEND_ARCHITECTURE_PRD.md): The updated, hardened architecture PRD.

