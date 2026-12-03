# AETHRIZ — Backend Architecture Product Requirements Document (PRD)

| Metadata Attribute | Specification Value |
| :--- | :--- |
| **Document Title** | AETHRIZ Healthcare Platform — Backend Architecture PRD |
| **Document ID** | AETHRIZ-ENG-PRD-2026-v1.1 |
| **Target Product** | AETHRIZ AI Healthcare Platform (Web Backend & Core APIs) |
| **Document Status** | **REVIEWED – Business decisions pending** |
| **Version** | 1.1.0 (Audited Architectural Baseline) |
| **Date of Execution** | 15 November 2026 |
| **Organizational Context** | Aethriz AI Healthcare And Advanced Research Private Limited (Cuttack, Odisha) |
| **Authoritative Inputs** | (1) Domain Work Guide Ref: AAHAAR/NTC/2026-27/02<br>(2) AETHRIZ Backend PRD Proposal v0.1<br>(3) Forensic Repository Audit (`main` @ `e602466`) |
| **Engineering Roles** | Principal Software Architect, Healthcare Technology Architect, Senior Backend Engineer, Database Architect, API Architect, Security Engineer, Technical Documentation Specialist |
| **Classification Rule** | **[FACT]** = Verified in code/repo; **[PROPOSAL]** = Recommended architectural decision; **[OPEN]** = Unresolved business decision requiring executive sign-off |

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Project Background](#2-project-background)
3. [Business Objectives](#3-business-objectives)
4. [Scope and Non-Scope](#4-scope-and-non-scope)
5. [Official Requirements Mapping](#5-official-requirements-mapping)
6. [Existing Repository Audit](#6-existing-repository-audit)
7. [Current Architecture and Gaps](#7-current-architecture-and-gaps)
8. [Functional Requirements](#8-functional-requirements)
9. [Non-Functional Requirements](#9-non-functional-requirements)
10. [Proposed System Architecture](#10-proposed-system-architecture)
11. [Technology Stack and Justification](#11-technology-stack-and-justification)
12. [Backend Module Architecture (21 Modules)](#12-backend-module-architecture)
13. [User Roles and Permissions (RBAC + ABAC)](#13-user-roles-and-permissions)
14. [Authentication and Authorization](#14-authentication-and-authorization)
15. [Database Architecture](#15-database-architecture)
16. [ER Diagrams](#16-er-diagrams)
17. [API Architecture](#17-api-architecture)
18. [Complete API Specifications](#18-complete-api-specifications)
19. [AI Gateway Architecture](#19-ai-gateway-architecture)
20. [Health Analysis Workflow](#20-health-analysis-workflow)
21. [Food Scanning Workflow](#21-food-scanning-workflow)
22. [One-Time Free Trial Architecture](#22-one-time-free-trial-architecture)
23. [Medical Records and OCR](#23-medical-records-and-ocr)
24. [Appointment and Consultation Architecture](#24-appointment-and-consultation-architecture)
25. [Payment Architecture](#25-payment-architecture)
26. [Doctor Application Workflow](#26-doctor-application-workflow)
27. [Article Moderation Workflow](#27-article-moderation-workflow)
28. [3D Anatomy Integration](#28-3d-anatomy-integration)
29. [Multilingual Architecture](#29-multilingual-architecture)
30. [Mobile Application Integration](#30-mobile-application-integration)
31. [Notification Architecture](#31-notification-architecture)
32. [Admin and Reviewer Architecture](#32-admin-and-reviewer-architecture)
33. [Security Architecture](#33-security-architecture)
34. [Healthcare Compliance Considerations](#34-healthcare-compliance-considerations)
35. [Background Processing](#35-background-processing)
36. [Audit Logging and Monitoring](#36-audit-logging-and-monitoring)
37. [Deployment and Infrastructure](#37-deployment-and-infrastructure)
38. [CI/CD Architecture](#38-cicd-architecture)
39. [Testing Strategy](#39-testing-strategy)
40. [Error Handling](#40-error-handling)
41. [Development Phases](#41-development-phases)
42. [Module Dependencies](#42-module-dependencies)
43. [Acceptance Criteria](#43-acceptance-criteria)
44. [Risks and Mitigation](#44-risks-and-mitigation)
45. [Open Business Decisions](#45-open-business-decisions)
46. [Glossary](#46-glossary)
47. [Appendix: Traceability Matrix](#47-appendix-traceability-matrix)

---

## 1. Executive Summary

> [!WARNING]
> **Audit Status: REVIEWED – Business decisions pending.**
> While the technical architecture, data schemas, and API contracts have been comprehensively audited and hardened, formal developer handoff and coding implementation are blocked pending executive sign-off on the **12 Open Business Decisions** documented in Section 45.

AETHRIZ is a next-generation AI-powered healthcare intelligence and teleconsultation platform founded by Aethriz AI Healthcare And Advanced Research Private Limited (Cuttack, Odisha). The platform bridges consumer-facing clinical artificial intelligence with registered medical practitioners (RMPs), offering personalized health assessments, computer-vision nutritional scanning, interactive 3D anatomical exploration, community health journals, and seamless teleconsultations.

This Backend Architecture Product Requirements Document (PRD) establishes the definitive, testable, and production-ready engineering blueprint for building the AETHRIZ server ecosystem.

### Critical Architectural Imperatives
1. **Transition from Prototype to Regulated System [FACT]**: The existing frontend repository (`main` @ `e602466`) is a purely static Next.js 16 prototype where all data (doctors, lab panels, appointments, AI responses) is mocked in browser bundles, and authentication relies on plaintext client `localStorage`. The proposed backend establishes a secure, modular monolith in Node.js 22 LTS / NestJS 11 paired with an asynchronous BullMQ worker process, backed by PostgreSQL 16 on AWS RDS Multi-AZ.
2. **Healthcare Compliance by Construction [PROPOSAL]**: The architecture strictly enforces India's **Digital Personal Data Protection (DPDP) Act 2023**, the **Telemedicine Practice Guidelines (2020)**, and the **CERT-In Cyber Security Directions (April 2022)**. All Protected Health Information (PHI) is encrypted at rest using AES-256 with AWS KMS envelope encryption, access is governed by strict Attribute-Based Access Control (ABAC) tied to active care relationships, and all data is physically resident in the AWS `ap-south-1` (Mumbai) region.
3. **Robust AI Guardrails and Anti-Abuse Controls [PROPOSAL]**: Clinical AI outputs are strictly non-diagnostic educational suggestions backed by a centralized AI Gateway with token tracking, red-flag emergency symptom interception, and automated regulatory disclaimers. The mandated **One-Time Free Trial** is enforced via cryptographic phone HMAC hashing and atomic PostgreSQL conditional updates to defeat multi-identity farming.
4. **Clean Boundary with External Systems [PROPOSAL]**: The website backend acts as the authoritative system of record for all web-initiated consultations, orders, and patient records. A narrow, versioned, mTLS-secured REST integration boundary connects the web backend with the AETHRIZ mobile application.

**THIS DOCUMENT IS AN ENGINEERING SPECIFICATION AND BLUEPRINT ONLY. NO BACKEND CODE IS TO BE IMPLEMENTED IN THE CLIENT REPOSITORY.**

---

## 2. Project Background

### Corporate Entity & Mandate
* **Company**: Aethriz AI Healthcare And Advanced Research Private Limited
* **Registered Address**: 1st Floor, Jagabandhu Lane, Darkhapatna, Cuttack, Odisha - 753013
* **Executive Leadership**: Amrita Saini, CEO and Co-Founder (`aethriz.ai@gmail.com`)
* **Reference Work Guide**: AAHAAR/NTC/2026-27/02 (Date: 14.10.2026)

### Evolutionary Context
The initial development phase produced a high-fidelity visual interface built in Next.js 16 and Three.js. While the interface successfully demonstrated product concepts (interactive 3D body atlas, food scanning animations, appointment calendars), it operated without an underlying server layer.

The objective of this engineering engagement is to design the complete backend architecture required to transform this visual shell into a secure, scalable, and clinically compliant healthcare platform ready for commercial operations in India.

---

## 3. Business Objectives

* **B-OBJ-1: Single Authoritative Health Record**: Create an immutable, versioned, and audited repository for patient profiles, medical documents, lifestyle biomarkers, and clinical consultation notes.
* **B-OBJ-2: Controlled Customer Acquisition via Free Trial**: Provide each unique Indian citizen exactly one free AI health and food scan experience on the web, subsequently routing high-intent users to install the native AETHRIZ mobile application for ongoing monitoring.
* **B-OBJ-3: Verified Clinical Marketplace**: Ensure 100% of public-facing doctor profiles have verified National Medical Commission (NMC) or State Medical Council registrations, preventing unvetted practitioners from accepting paid consultations.
* **B-OBJ-4: Safe AI Assistance with Zero Clinical Liability**: Provide high-speed, localized nutritional and health recommendations while guaranteeing that acute or emergency symptoms (e.g., myocardial infarction, stroke, suicidal ideation) bypass generative LLMs and immediately trigger emergency services.
* **B-OBJ-5: Regulatory Adherence**: Guarantee zero regulatory non-compliance with the DPDP Act 2023, Telemedicine Practice Guidelines, and CERT-In mandates from Day 1 of production.

---

## 4. Scope and Non-Scope

### In-Scope (Website Backend Platform)
* Versioned RESTful API (`/v1`) built in NestJS 11 and TypeScript.
* Standalone asynchronous background processing engine using BullMQ and Redis 7.
* Authoritative PostgreSQL 16 relational database schema with row-level constraints.
* AWS Cognito OIDC identity integration with MFA, phone OTP, and session cookie lifecycle.
* Hybrid RBAC and ABAC access control engine with emergency break-glass protocols.
* AI Gateway mediating all LLM and computer vision interactions with token cost accounting.
* OCR processing pipeline combining AWS Textract and schema-constrained LLM extraction.
* Razorpay payment orchestration with cryptographically verified webhooks and hourly reconciliation.
* Telemedicine appointment scheduling engine with mathematical double-booking prevention.
* Editorial review workflows for doctor applications and patient health journeys.
* Multilingual support architecture supporting English, Hindi, and a roadmap for 22+ Indic languages.
* Service-to-service integration contract for the AETHRIZ mobile application.
* Tamper-evident audit logging and OpenTelemetry observability infrastructure.

### Explicit Non-Scope (Strict Non-Goals)
* **No Mobile Application Codebase**: The AETHRIZ native mobile apps (iOS/Android) are developed in separate repositories. This backend provides only the defined integration APIs.
* **No Custom Cryptographic Primitives**: No in-house implementations of hashing algorithms, JWT signers, or payment gateways. Standard, audited libraries and managed cloud providers must be integrated.
* **No Autonomous Diagnostic Engine**: The platform does not prescribe medication, diagnose pathology, or substitute for licensed clinical judgment.
* **No Hospital EHR/EMR Integration in v1**: HL7/FHIR hospital legacy integrations are deferred to future releases.
* **No Real-Time Peer-to-Peer Chat in v1**: Patient-doctor communication is limited to scheduled video/audio consultations and post-consultation notes.
* **No In-House Video Infrastructure**: Teleconsultation rooms are orchestrated via managed WebRTC providers (100ms.live or Daily.co).

---

## 5. Official Requirements Mapping

| Domain Work Guide Step | Requirement Description | Backend Module Owner | Primary Deliverables & Architecture |
| :--- | :--- | :--- | :--- |
| **Step 1: Website Structure** | Landing, Contact Us, Directory, Join Team, AI Features, 3D Explorer, Stories, Consultations | Mod 01, 04, 05, 07, 12, 15, 16 | Modular monolith architecture, public API endpoints, verified directory, asset delivery CDN. |
| **Step 2A: Health Analysis** | Collect health/lifestyle params, analyze, generate recommendations & graphs | Mod 06, 07, 20 | Health check-in ingestion, deterministic BMI calculation, LLM lifestyle narrative, chart payload schemas. |
| **Step 2B: Food Scanning** | Upload food plates/packaging, nutritional analysis (calories, protein, fibre), dietary tips | Mod 08, 07, 20 | S3 direct upload, vision model parsing, nutritional database fallback, allergen detection, range-based estimates. |
| **Step 2C: Multilingual** | AI interactions in user languages; align with 24+ language objective | Mod 17, 07 | 3-tier localization framework: static UI bundles, dynamic LLM prompts, human-verified clinical safety text. |
| **Step 2D: One-Time Trial** | 1 free web AI trial; server-side enforcement across emails/logins; route to mobile app | Mod 09, 01, 20 | Layered anti-abuse: phone HMAC hash, email canonicalization, atomic DB update, Turnstile captcha, cost kill-switch. |
| **Step 3: Doctor Profiles** | Directory of associated doctors with professional credentials and specialties | Mod 04 | Queryable doctor directory filtered strictly by `credentials_verified = true` and `published = true`. |
| **Step 4: Join the Team** | Doctor application form (name, email, role, credentials); email review; no auto-publish | Mod 05, 18, 19 | Intake endpoint with private S3 CV upload, SES email to review board, two-person verification rule before publishing. |
| **Step 5: 3D Body Explorer** | Interactive 3D anatomy; hover/click body parts; age and gender categorization | Mod 16 | Asset management API, CloudFront CDN metadata catalog, progressive binary mesh streaming, age/gender variant model pipeline. |
| **Step 6: Articles & Stories** | Healthcare journeys (ICU, surgery, recovery); review workflow; no auto-publish | Mod 15, 19 | Draft submission, automated PII/crisis scanning, reviewer decision queue, strict moderation state machine. |
| **Step 7: Doctor Booking** | View availability, book consultation; sync across website and mobile application | Mod 12, 13, 14, 18 | Slot availability engine, exclusion constraints, Razorpay orders, WebRTC video rooms, mobile sync integration boundary. |

---

## 6. Existing Repository Audit

A comprehensive forensic audit of the repository `main` branch (commit `e602466`) and historical branches was conducted.

### 6.1 Repository Inventory & Codebase Composition
* **Framework**: Next.js 16.3.8 running on React 19.2.8 and Tailwind CSS v4.
* **3D Graphics Engine**: Three.js (`^0.186.1`) utilizing pre-baked binary meshes (`public/models/atlas.json` + 15 binary chunks `body-*.bin`, total 89.5 MB).
* **Routes**: 21 static pre-rendered pages (`x-nextjs-prerender: 1`).
* **Server Logic**: Zero API routes (`src/app/api` absent on `main`), zero Server Actions (`use server` absent), zero backend middleware.
* **Database & ORM**: No Prisma schema, no database driver, no active database migrations.

### 6.2 Forensic Findings & Vulnerability Matrix

| Finding ID | Severity | File Reference | Observed Defect in Existing Codebase | Required Backend Architectural Remedy |
| :--- | :--- | :--- | :--- | :--- |
| **AUD-AUTH-01** | **CRITICAL (P0)** | `src/lib/auth.ts`<br>Lines 71–89 | Client-Side Identity: Authentication is simulated by writing JSON to browser `localStorage` (`aethriz_session`). | Completely discard client-side session logic. Implement AWS Cognito OIDC with `httpOnly; Secure; SameSite=Lax` cookies. |
| **AUD-AUTH-02** | **CRITICAL (P0)** | `src/app/login/page.tsx`<br>Lines 58–70 | Role Forgery: Typing any email containing the substring `"doctor"` automatically sets `role: "doctor"` and grants access to `/doctor-portal`. | Roles must be assigned exclusively in the database `user_roles` table and validated on every API request. |
| **AUD-AUTH-03** | **CRITICAL (P0)** | `src/app/login/page.tsx`<br>Lines 71–84, 344 | OTP Authentication Bypass: Phone OTP tab alerts hardcoded string `123456`, ignores user input, and authenticates the demo patient. | Implement server-side OTP generation via SMS gateway with 5-minute TTL, 3-attempt lock, and rate limiting. |
| **AUD-AUTH-04** | **CRITICAL (P0)** | `src/lib/auth.ts`<br>Lines 16–69 | Hardcoded Credentials: Plaintext mock credentials (`patient123`, `doctor123`, `admin123`, `nurse123`) ship in the client bundle. | Purge `MOCK_USERS` from repository. Enforce bcrypt/Argon2id password hashing inside Cognito. |
| **AUD-AUTH-05** | **CRITICAL (P0)** | Historical Commit `2a514f2` | Account Takeover Route: Unmerged route `sync-credentials/route.ts` permitted unauthenticated callers to update any user password. | Reject unauthenticated administrative routes. Enforce strict JWT and RBAC guards on all mutating paths. |
| **AUD-AUTH-06** | **CRITICAL (P0)** | Historical Commit `2a514f2` | OTP Disclosure Route: `log-dev-otp/route.ts` dumped active OTPs over unauthenticated HTTP GET requests. | Never expose OTP values over any API route. Logs must redact all authentication codes and PII. |
| **AUD-AUTHZ-01** | **CRITICAL (P0)** | `src/app/doctor/patients/`<br>`page.tsx` | Public Clinical Portals: Unauthenticated visitors can load `/doctor/patients`, viewing mock patient names and HbA1c values. | Protect all clinical paths with server-side authentication guards and ABAC care-relationship validation. |
| **AUD-SPEC-01** | **HIGH (P1)** | `src/app/doctor/join/`<br>`page.tsx` Lines 73–81 | Faked Doctor Intake: Form submission simulates a 1200 ms timeout and displays "NMC registration verified" without sending data. | Store application in database as `SUBMITTED`, route CV to private S3, dispatch SES email to medical director. |
| **AUD-SPEC-02** | **HIGH (P1)** | `src/app/stories/`<br>`page.tsx` Lines 244–250 | Faked Story Publishing: Form toasts success and discards submitted text. Historical SQL allowed auto-approval. | Implement multi-state editorial review pipeline (`DRAFT` -> `SUBMITTED` -> `IN_REVIEW` -> `APPROVED` -> `PUBLISHED`). |
| **AUD-SPEC-03** | **HIGH (P1)** | `src/app/booking/`<br>`page.tsx` Line 167 | Static Booking System: Calendar is permanently locked to "Friday, 30 October", fee is hardcoded (₹49 platform fee). | Dynamic slot availability engine with PostgreSQL exclusion constraints, UTC normalization, and Razorpay integration. |
| **AUD-SPEC-04** | **HIGH (P1)** | `src/app/health-analysis/`<br>`page.tsx` Lines 838–840 | Hardcoded Clinical Scores: Health check-in permanently outputs score "81", while lab report displays fixed SVG gauges. | Asynchronous OCR pipeline via Textract and Claude 3.5 Sonnet to extract dynamic biomarkers from uploaded PDFs. |
| **AUD-SPEC-05** | **HIGH (P1)** | `src/components/anatomy/`<br>`anatomy.ts` Line 156 | Missing 3D Variants: Atlas model is hardcoded to adult male (`sex?: "male"`). Work Guide Step 5 requires age/gender variants. | CloudFront CDN distribution for multi-atlas packages supporting pediatric, adult, male, and female models. |
| **AUD-SEC-01** | **HIGH (P1)** | `package.json`<br>Line 12 | Critical Dependency Advisory: `next: 16.3.8` contains critical security advisories (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr). | Upgrade Next.js dependency to `>= 16.4.6` in production CI pipelines. |
| **AUD-PRIV-01** | **HIGH (P1)** | `src/app/profile/`<br>`page.tsx` Lines 843–886 | False Compliance Claims: Profile UI claims data is DPDP-compliant and that deletion purges ABHA records; actually only signs out. | Implement genuine DPDP erasure workflows with soft-deletion, audit retention, and S3 object purge. |

---

## 7. Current Architecture and Gaps

```
+--------------------------------------------------------------------------------------------------+
|                                    CURRENT FRONTEND STATE                                        |
|  - Next.js 16.3.8 (Static Prerendered, React 19)                                                 |
|  - Mock Identity in localStorage (Plaintext MOCK_USERS)                                          |
|  - Hardcoded Doctors, Slots (Oct 30), Biomarkers (Score 81), Food Presets                        |
|  - Zero API Routes | Zero Server Actions | Zero Database Connections                             |
+--------------------------------------------------------------------------------------------------+
                                                |
                                                | [CRITICAL ARCHITECTURAL GAPS]
                                                v
+--------------------------------------------------------------------------------------------------+
|                                  REQUIRED BACKEND FOUNDATION                                     |
|  1. Identity & AuthN/AuthZ: AWS Cognito OIDC + RBAC/ABAC Guards                                  |
|  2. Relational System of Record: PostgreSQL 16 Multi-AZ (Prisma + SQL Exclusion Constraints)     |
|  3. Background Worker Process: BullMQ + Redis 7 (Async OCR, AI Jobs, Outbox Relay)               |
|  4. Clinical AI Gateway: Guardrails, PII Sanitization, Red-Flag Interception, Token Ledger       |
|  5. Document & Storage Pipeline: S3 SSE-KMS, Presigned Direct Uploads, ClamAV Antivirus          |
|  6. Payment & Booking Engine: Razorpay Orders, Signed Webhooks, Exclusion-Based Slot Holds       |
|  7. Regulatory Compliance: DPDP Consent & Erasure, CERT-In 180-Day Logs, Telemedicine Audit      |
|  8. Mobile App Integration Boundary: Versioned mTLS REST Seam with Authoritative System of Record|
+--------------------------------------------------------------------------------------------------+
```

### Feature-to-Backend Mapping Matrix

| Feature Area | Current Frontend Implementation | Code Reference | Missing Backend Capability | Required Entities & Endpoints |
| :--- | :--- | :--- | :--- | :--- |
| **Authentication** | `localStorage` JSON, 4 plaintext demo accounts | `src/lib/auth.ts`<br>`src/app/login/page.tsx` | Cognito JWT verification, phone OTP sender, session rotation, rate limiter | `users`, `user_roles`<br>`POST /v1/auth/*` |
| **Doctor Directory** | 8 hardcoded doctors in static array | `src/app/doctors/page.tsx`<br>`DOCTORS_DATA` | Database doctor query filtered by verification status and specialty | `doctor_profiles`<br>`GET /v1/doctors` |
| **Doctor Application** | 1200 ms timeout, dummy success modal | `src/app/doctor/join/page.tsx` | Intake API, private S3 storage, antivirus scan, reviewer notification | `doctor_applications`<br>`POST /v1/applications` |
| **Health Check-In** | Form fields, BMI calculation, fixed score 81 | `src/app/health-check-in/page.tsx` | Ingestion API, deterministic health index calculator, lifestyle AI job | `health_checkins`<br>`POST /v1/health/check-ins` |
| **Lab Report OCR** | Fake animated progress bar, 42 fixed biomarkers | `src/app/health-analysis/page.tsx` | S3 presigned upload, Textract OCR worker, LLM parser, biomarker schema | `medical_records`, `biomarkers`<br>`POST /v1/records/uploads` |
| **Food Scanner** | File upload resets to preset 0 (220 kcal) | `src/app/food-scanner/page.tsx` | S3 upload, vision LLM extraction, OpenFoodFacts fallback, cache | `food_scans`<br>`POST /v1/food/scans` |
| **1-Time Free Trial** | No check; repeated page reloads grant access | Nowhere in repository | Cryptographic phone/email hash ledger, atomic update lock, fraud scoring | `ai_trial_grants`<br>`GET /v1/ai/quota` |
| **Consultation Booking** | Static October 30 slots, client fee constant | `src/app/booking/page.tsx` | Slot availability engine, 10-min Redis hold, Postgres exclusion constraint | `appointments`, `availability_rules`<br>`POST /v1/appointments/holds` |
| **Payment Checkout** | Dummy "Confirm & Pay" button toast | `src/app/booking/page.tsx` | Server-calculated fee + GST, Razorpay order creation, signed webhook | `payments`<br>`POST /v1/payments/orders` |
| **Community Stories** | Submissions toasted and cleared to void | `src/app/stories/page.tsx` | Multi-stage editorial workflow, reviewer UI, PII redaction, publishing API | `articles`, `article_reviews`<br>`POST /v1/articles` |
| **3D Body Explorer** | Single adult male atlas (89.5 MB) | `src/components/anatomy/` | Dynamic asset metadata catalog, CDN chunking, age/gender model registry | S3 / CloudFront<br>`GET /v1/anatomy/models` |
| **Data Privacy & Erasure** | Toast stating "Purged ABHA records", no deletion | `src/app/profile/page.tsx` | Consent audit table, DPDP soft-delete with 30-day retention, S3 purge | `consent_records`, `audit_logs`<br>`POST /v1/me/delete-request` |

---

## 8. Functional Requirements

### Module 01: Authentication & Authorization
* **FR-AUTH-01**: The system shall support user registration and authentication via email/password and phone number with SMS OTP.
* **FR-AUTH-02**: The system shall enforce mandatory Multi-Factor Authentication (MFA) via TOTP or SMS for all users holding `doctor`, `reviewer`, `admin`, or `superadmin` roles.
* **FR-AUTH-03**: The system shall issue standard OIDC-compliant JSON Web Tokens (JWT) with a 15-minute access token lifespan and 30-day sliding refresh tokens stored exclusively in `httpOnly; Secure; SameSite=Lax` cookies.
* **FR-AUTH-04**: The system shall enforce rate limiting of 5 failed login attempts per account per 15-minute window, triggering Cloudflare Turnstile CAPTCHA verification after 3 failures.
* **FR-AUTH-05**: The system shall prevent account enumeration by returning identical generic response messages (`"If an account exists, a verification code has been dispatched"`) for password resets and OTP requests.

### Module 02: User Management & Profile
* **FR-USER-01**: The system shall maintain core user identity attributes (`id`, `auth_subject`, `email_hash`, `phone_hash`, `preferred_language`, `status`, `created_at`).
* **FR-USER-02**: The system shall store all directly identifiable contact details (`email`, `phone`, `full_name`) using application-level AES-256 envelope encryption.
* **FR-USER-03**: The system shall provide an export endpoint allowing patients to download all stored personal and clinical data in standardized JSON and PDF formats within 48 hours of request (DPDP Right to Access).
* **FR-USER-04**: The system shall provide a multi-stage account deletion workflow: immediate soft-deletion, account deactivation, and a 30-day grace period, followed by complete cryptographic erasure of non-clinical personal data (DPDP Right to Erasure).

### Module 03: Patient Management
* **FR-PAT-01**: The system shall maintain patient clinical profiles including date of birth (encrypted), biological sex, dietary preferences, health goals, and optional ABHA numbers.
* **FR-PAT-02**: The system shall validate Indian Ayushman Bharat Health Account (ABHA) numbers against official National Health Authority (NHA) format rules (14 digits) and encrypt the value at rest.
* **FR-PAT-03**: The system shall permit patients to designate emergency contact details, which are surfaced to attending clinicians during active consultations.

### Module 04: Doctor Management
* **FR-DOC-01**: The system shall maintain doctor profiles containing medical registration numbers, State Medical Council affiliations, qualifying degrees, clinical specialties, consultation fees, and biographic summaries.
* **FR-DOC-02**: The system shall restrict public directory visibility strictly to doctor profiles where both `credentials_verified = true` and `published = true`.
* **FR-DOC-03**: The system shall permit verified doctors to configure weekly recurring availability schedules (day of week, start time, end time, slot duration) and ad-hoc calendar overrides.
* **FR-DOC-04**: The system shall store all doctor schedule configurations in UTC while recording the practitioner's local IANA timezone (`Asia/Kolkata`).

### Module 05: Doctor Applications (Join the Team)
* **FR-APP-01**: The system shall provide an unauthenticated public endpoint allowing prospective medical practitioners to submit applications containing full professional credentials and CV/license documents.
* **FR-APP-02**: The system shall immediately upload applicant credential documents to a quarantined, private S3 bucket and trigger an automated asynchronous ClamAV antivirus scan.
* **FR-APP-03**: The system shall dispatch an automated notification email via AWS SES to the designated medical review board inbox upon successful intake.
* **FR-APP-04**: The system shall strictly enforce a two-person verification rule: a medical reviewer must approve clinical credentials, and an operations administrator must verify NMC registry standing before a public doctor account can be activated.

### Module 06: Health & Lifestyle Management
* **FR-LIFE-01**: The system shall record chronological health check-ins including height, weight, activity levels, sleep duration, dietary patterns, and primary health objectives.
* **FR-LIFE-02**: The system shall calculate Body Mass Index (BMI) and metabolic risk indicators using deterministic, clinician-verified mathematical formulas rather than generative AI.
* **FR-LIFE-03**: The system shall structure health assessments into standardized JSON schemas containing numeric risk scores, time-series chart points, and lifestyle recommendations tagged with evidence levels (`A`, `B`, `C`).

### Module 07: AI Gateway & Assistant
* **FR-AI-01**: The system shall route 100% of LLM and computer-vision interactions through a centralized, hardened AI Gateway module.
* **FR-AI-02**: The system shall scrub all Direct Identifiers (PII) from prompt payloads prior to transmitting data to third-party model providers.
* **FR-AI-03**: The system shall intercept red-flag clinical emergencies (e.g., acute crushing chest pain, hemiparesis, acute dyspnea, suicide threats) via deterministic regex and embedding classifiers, immediately returning emergency helpline numbers (112, Tele-MANAS 14416) and aborting LLM generation.
* **FR-AI-04**: The system shall log every AI invocation in an `ai_usage_events` ledger, capturing user ID, feature name, model identifier, prompt version, input/output tokens, latency, and financial cost in micro-INR.

### Module 08: Food & Product Scanner
* **FR-FOOD-01**: The system shall accept uploaded meal images, packaged food labels, and beverage containers for nutritional breakdown.
* **FR-FOOD-02**: The system shall check image hashes against an internal Redis cache to serve instant nutritional results for identical previously processed items.
* **FR-FOOD-03**: The system shall return estimated ranges (e.g., `"420 kcal (350–500 kcal)"`) rather than false precision, paired with confidence scores and interactive user-correction interfaces.
* **FR-FOOD-04**: The system shall detect major allergens (peanuts, tree nuts, gluten, dairy, soy, eggs, shellfish) and flag high sodium or glycemic index values for hypertensive and diabetic patients.

### Module 09: One-Time Free Trial Management
* **FR-TRL-01**: The system shall grant exactly one free AI assessment bundle (1 Health Analysis + 1 Food Scan) to each verified human user across the web platform.
* **FR-TRL-02**: The system shall anchor free trial eligibility to a verified Indian mobile phone number (OTP verified) stored as an irreversible HMAC-SHA256 hash.
* **FR-TRL-03**: The system shall consume free trial quota using atomic, race-condition-proof PostgreSQL conditional updates (`UPDATE ai_trial_grants SET quota_used = quota_used + 1, used_at = now() WHERE id = $1 AND quota_used < quota_total RETURNING *`).
* **FR-TRL-04**: Upon trial exhaustion, the system shall return an HTTP 402 `TRIAL_EXHAUSTED` payload containing official iOS App Store and Google Play Store deep links to download the native AETHRIZ mobile app.

### Module 10: Medical Records Management
* **FR-REC-01**: The system shall maintain an append-only, versioned catalog of all patient-uploaded medical records, lab reports, imaging files, and clinical summaries.
* **FR-REC-02**: The system shall generate time-limited (5-minute TTL), cryptographically signed S3 presigned URLs for client-side uploads and downloads, preventing server proxy bottlenecks.
* **FR-REC-03**: The system shall track the clinical verification lifecycle of all extracted biomarker values through three explicit states: `unverified`, `patient_confirmed`, and `doctor_verified`.

### Module 11: OCR & Document Processing
* **FR-OCR-01**: The system shall extract text and tabular data from uploaded medical PDF reports using AWS Textract Queries and Tables API.
* **FR-OCR-02**: The system shall structure extracted lab data into normalized biomarker records validated against a master clinical catalog containing standardized units and reference ranges.
* **FR-OCR-03**: The system shall generate downloadable, high-fidelity PDF consultation summaries and lab analyses via a headless Chromium (Puppeteer) worker service.

### Module 12: Appointment & Consultation Management
* **FR-APPT-01**: The system shall support teleconsultation booking across two modes: video consultations and in-person clinic visits.
* **FR-APPT-02**: The system shall enforce mathematical double-booking prevention by applying a PostgreSQL `EXCLUDE USING gist` constraint on active appointment time ranges (`tstzrange`) per doctor.
* **FR-APPT-03**: The system shall create a temporary 10-minute slot hold (`HELD`) backed by a Redis TTL; if payment is not initiated within 10 minutes, the hold expires automatically.
* **FR-APPT-04**: The system shall generate secure WebRTC consultation room credentials (100ms.live) accessible strictly to the confirmed patient and doctor 5 minutes prior to the scheduled start time.

### Module 13: Payment Management
* **FR-PAY-01**: The system shall compute all transaction totals exclusively on the server (`Doctor Fee + Platform Fee [₹49] + 18% GST`) and generate a Razorpay order ID. Client-submitted prices shall be rejected.
* **FR-PAY-02**: The system shall confirm appointments strictly upon receiving and cryptographically verifying a signed Razorpay webhook event (`payment.captured`).
* **FR-PAY-03**: The system shall run an hourly automated payment reconciliation background job to detect discrepancies between Razorpay gateway settlements and database order states.

### Module 14: Mobile Application Integration
* **FR-MOB-01**: The system shall expose a secure, versioned, service-to-service REST integration API protected by mTLS and rotating API keys for communication with the AETHRIZ mobile application backend.
* **FR-MOB-02**: The website backend shall act as the authoritative system of record for all web-created bookings, publishing signed JSON webhook events (`booking.created`, `booking.updated`) to mobile application consumers.

### Module 15: Articles & Experience Sharing
* **FR-ART-01**: The system shall permit authenticated users to author and submit healthcare journey articles across designated clinical categories (ICU recovery, surgery, chronic disease management).
* **FR-ART-02**: The system shall enforce a strict editorial state machine (`DRAFT` -> `SUBMITTED` -> `IN_REVIEW` -> `APPROVED` -> `PUBLISHED` -> `UNPUBLISHED`), guaranteeing no user submission is publicly visible without reviewer approval.
* **FR-ART-03**: The system shall automatically pre-screen submitted drafts for unredacted PII, suicide/self-harm keywords, and explicit medical claims before placing the submission in the review queue.

### Module 16: 3D Anatomy Asset Management
* **FR-3D-01**: The system shall serve 3D mesh files, concepts, and spatial hierarchies via AWS CloudFront CDN with strict gzip/Brotli compression and long-term cache headers.
* **FR-3D-02**: The system shall maintain an anatomical asset catalog supporting query filtering by anatomical sex (`male`, `female`) and age cohorts (`pediatric_2yr`, `adult`, `geriatric`).

### Module 17: Multilingual Management
* **FR-LANG-01**: The system shall maintain a master registry of supported languages with granular readiness flags: `ui_ready`, `ai_ready`, and `safety_text_ready`.
* **FR-LANG-02**: The system shall enforce that clinical disclaimers and emergency guidance are displayed exclusively in languages with certified, human-translated copy (`safety_text_ready = true`), falling back to English if an Indic translation is uncertified.

### Module 18: Notification Services
* **FR-NOTIF-01**: The system shall dispatch multi-channel transactional notifications across Web Push (VAPID), transactional Email (AWS SES), and DLT-registered SMS (Exotel/MSG91).
* **FR-NOTIF-02**: The system shall enforce the Transactional Outbox pattern for all event-driven notifications to prevent message loss during database-queue failures.
* **FR-NOTIF-03**: The system shall strictly prohibit the inclusion of Protected Health Information (PHI) in external push notifications and SMS text bodies.

### Module 19: Admin & Reviewer Management
* **FR-ADM-01**: The system shall provide secure operational portals for medical reviewers and platform administrators.
* **FR-ADM-02**: The system shall maintain separate review queues for doctor intake credential verification and community story moderation.
* **FR-ADM-03**: The system shall require dual-authorization (two-person rule) for administrative actions affecting global platform fees, doctor verification status, or user data exports.

### Module 20: Audit Logging & Background Processing
* **FR-AUD-01**: The system shall record every read, export, update, or deletion of patient health records in an append-only, tamper-evident audit log table.
* **FR-AUD-02**: The system shall enforce that the audit logging database table possesses `INSERT`-only privileges, prohibiting `UPDATE` or `DELETE` operations even by administrative database users.
* **FR-AUD-03**: The system shall execute background workflows (OCR, AI generation, PDF rendering, email dispatch) via isolated, concurrency-capped BullMQ worker queues.

### Module 21: DevOps, Monitoring & API Documentation
* **FR-OPS-01**: The system shall auto-generate an OpenAPI 3.1 specification directly from NestJS code decorators, validating in CI that documentation never drifts from deployed routes.
* **FR-OPS-02**: The system shall expose standard health check endpoints (`/healthz` for liveness, `/readyz` for database/redis dependency readiness).
* **FR-OPS-03**: The system shall emit OpenTelemetry distributed traces and metrics to Prometheus/Grafana and scrub sensitive health payloads from all application log sinks.

---

## 9. Non-Functional Requirements

| Architectural Dimension | Engineering Target / SLA | Verification & Enforcement Mechanism |
| :--- | :--- | :--- |
| **System Availability** | **99.9% monthly uptime** (< 43.8 minutes unplanned downtime/month) | AWS ECS Fargate Multi-AZ deployment behind Application Load Balancer with automated container health recovery. |
| **Read Latency** | **p95 < 300 ms** at 200 requests/second | Redis caching for static assets, doctor directory queries, and localized string bundles. |
| **Write Latency** | **p95 < 500 ms** (excluding external AI/OCR processing) | Optimized PostgreSQL indexes, connection pooling (PgBouncer), and asynchronous outbox event dispatch. |
| **Food Scan Latency** | **p95 < 12 seconds** end-to-end | S3 direct upload, pre-warmed vision model API connections, image-hash result caching in Redis. |
| **Lab OCR SLA** | **Asynchronous polling < 45 seconds** for 5-page PDF report | BullMQ worker priority queue, parallelized Textract block parsing, streaming LLM JSON normalization. |
| **Scalability & Headroom** | **10,000 registered users, 500 concurrent sessions, 5,000 bookings/month** at launch; 10x headroom | Horizontal container autoscaling (ECS Fargate CPU/memory triggers), Aurora PostgreSQL Read Replicas. |
| **Data Durability & RPO** | **RPO < 15 minutes, RTO < 4 hours** | AWS RDS Multi-AZ automated daily backups, continuous Write-Ahead Log (WAL) archiving to S3, quarterly restore drills. |
| **Data Residency** | **100% data stored within India** | Strict physical hosting in AWS `ap-south-1` (Mumbai) region; zero cross-border replication of health records or user PII. |
| **Security Standard** | **OWASP ASVS Level 2 Compliance** | Automated SAST/DAST in CI/CD pipeline, dependency vulnerability scanning (Trivy), annual external penetration testing. |
| **Audit Log Retention** | **180 days hot in-country (CERT-In mandate), 7 years cold** | PostgreSQL hot audit partition, streaming to S3 Object Lock (WORM storage) with immutable KMS encryption. |

---

## 10. Proposed System Architecture

### 10.1 Architecture Style Justification: Modular Monolith
The backend is architected as a **Modular Monolith** deployed as a primary REST API container paired with a dedicated background worker container, rather than distributed microservices.

#### Why Modular Monolith:
1. **Domain Cohesion**: A single user action (e.g., booking an appointment) touches the user, doctor, schedule, payment, outbox, and audit logs within a single ACID transaction. Distributed microservices would require complex 2-phase commit (2PC) or distributed saga patterns, dramatically increasing failure modes.
2. **Operational Simplicity**: A startup engineering team must minimize distributed systems tax (network latency, circuit breakers, service meshes, distributed tracing overhead).
3. **Strict Boundaries**: Modules are organized with strict encapsulation inside NestJS. Domain modules communicate exclusively via exported service interfaces; cross-module direct database querying is prohibited by architectural linting rules. This allows extracting individual high-load modules into microservices in the future if traffic justifies it.

---

### 10.2 System Context Diagram (C4 Level 1)

```mermaid
flowchart TD
    subgraph External_Users["External Users & Actors"]
        Patient["Patient (Web Browser / Future Mobile App)"]
        Doctor["Doctor / Licensed Medical Practitioner"]
        Reviewer["Medical Reviewer / Board Member"]
        Admin["AETHRIZ Operations Administrator"]
    end

    subgraph AETHRIZ_System["AETHRIZ Core System Boundary"]
        WebPlatform["AETHRIZ Healthcare Platform\n(Next.js Web + NestJS API + BullMQ Workers)"]
    end

    subgraph External_Services["External Cloud & Regulated Services"]
        Cognito["AWS Cognito\n(OIDC / Identity / MFA)"]
        Razorpay["Razorpay Payment Gateway\n(UPI / Cards / Webhooks)"]
        AIEngine["AI Provider Gateway\n(Anthropic Claude / Bedrock / Vision)"]
        Textract["AWS Textract\n(Medical Document OCR)"]
        VideoService["100ms.live / WebRTC\n(Encrypted Telehealth Video)"]
        CommsService["Comms Gateways\n(AWS SES / Exotel DLT SMS / Web Push)"]
        MobileApp["AETHRIZ Mobile App\n(External Consumer via Integration Seam)"]
        ABDM["ABDM / ABHA Sandbox\n(Future National Health Network)"]
    end

    Patient -->|"Browses, checks health, books consults, views records"| WebPlatform
    Doctor -->|"Manages availability, views assigned patients, signs notes"| WebPlatform
    Reviewer -->|"Audits doctor applications, moderates stories"| WebPlatform
    Admin -->|"Configures pricing, manages users, monitors compliance"| WebPlatform

    WebPlatform <-->|"Authenticates users, validates JWTs"| Cognito
    WebPlatform <-->|"Creates orders, verifies signed payment webhooks"| Razorpay
    WebPlatform <-->|"Sends sanitized clinical prompts, receives structured tips"| AIEngine
    WebPlatform <-->|"Uploads lab PDFs, extracts raw key-value tables"| Textract
    WebPlatform <-->|"Provisions time-boxed consultation rooms & tokens"| VideoService
    WebPlatform -->|"Dispatches transactional emails, OTPs, push notices"| CommsService
    WebPlatform <-->|"Synchronizes bookings & doctor directory via mTLS REST API"| MobileApp
    WebPlatform -.->|"Verifies ABHA health identifiers (v2)"| ABDM
```

---

### 10.3 Container Architecture Diagram (C4 Level 2)

```mermaid
flowchart TD
    subgraph Client_Layer["Client Presentation Layer"]
        WebClient["Web Browser Client\n(Next.js 16 / React 19 / Three.js)"]
        MobileClient["AETHRIZ Mobile App\n(External Native Client)"]
    end

    subgraph AWS_Cloud["AWS Cloud Infrastructure (ap-south-1 Mumbai)"]
        WAF["AWS WAF + Application Load Balancer (ALB)\n(TLS 1.3 Termination, Rate Limiting, DDoS Mitigation)"]
        CDN["Amazon CloudFront CDN\n(Static Assets, 3D Binary Meshes, Cached UI)"]

        subgraph VPC["Virtual Private Cloud (VPC) - 10.0.0.0/16"]
            subgraph Public_Subnet["Public Subnets (Multi-AZ)"]
                ALB_Inst["Application Load Balancer"]
            end

            subgraph Private_App_Subnet["Private Application Subnets (Multi-AZ)"]
                API_Service["AETHRIZ API Service\n(NestJS 11 / Node 22 LTS)\nAuto-Scaling ECS Fargate Tasks"]
                Worker_Service["AETHRIZ Worker Service\n(NestJS Standalone / BullMQ)\nDedicated ECS Fargate Tasks"]
            end

            subgraph Isolated_Data_Subnet["Isolated Data Subnets (Multi-AZ)"]
                RDS["Amazon RDS PostgreSQL 16\n(Multi-AZ Active-Standby)\nPrimary Data Store"]
                Redis["Amazon ElastiCache Redis 7\n(Cluster Mode Enabled)\nQueues, Cache, Slot Locks"]
            end

            subgraph Storage_Security["Object Storage & Security"]
                S3_Bucket["Amazon S3 Private Buckets\n(Medical Records, CVs, Generated PDFs)\nSSE-KMS Encrypted"]
                KMS["AWS KMS\n(Customer Managed Master Envelope Keys)"]
                Secrets["AWS Secrets Manager\n(Database, API & Webhook Secrets)"]
            end
        end
    end

    WebClient -->|"HTTPS / WSS"| WAF
    MobileClient -->|"mTLS / HTTPS"| WAF
    WAF --> CDN
    WAF --> ALB_Inst
    ALB_Inst -->|"Internal HTTP/2"| API_Service

    API_Service -->|"Reads / Writes"| RDS
    API_Service -->|"Caches, Locks, Enqueues Jobs"| Redis
    API_Service -->|"Generates Presigned PUT/GET URLs"| S3_Bucket
    API_Service -->|"Retrieves Config & Secrets"| Secrets

    Worker_Service -->|"Pulls & Processes Jobs"| Redis
    Worker_Service -->|"Updates Job Results & Outbox"| RDS
    Worker_Service -->|"Downloads Uploads / Stores PDFs"| S3_Bucket
    Worker_Service -->|"Envelope Encryption / Decryption"| KMS
```

---

### 10.4 API Module Components Diagram (C4 Level 3)

```mermaid
flowchart TD
    subgraph Edge_Pipeline["NestJS Request Pipeline & Guards"]
        Req["HTTP Request"] --> CorsGuard["CORS & Security Headers"]
        CorsGuard --> ThrottlerGuard["Rate Limiting Guard (Redis Token Bucket)"]
        ThrottlerGuard --> AuthGuard["Cognito JWT Authentication Guard"]
        AuthGuard --> RolesGuard["RBAC Roles Guard (user_roles)"]
        RolesGuard --> AbacGuard["ABAC Ownership & Care-Relationship Guard"]
        AbacGuard --> IdempotencyGuard["Idempotency Guard (Redis Lock)"]
        IdempotencyGuard --> ValidationPipe["Zod / Class-Validator Pipe"]
    end

    subgraph Internal_Modules["NestJS Domain Modules"]
        ValidationPipe --> AuthModule["Auth & Identity Module"]
        ValidationPipe --> UserModule["User & Patient Profile Module"]
        ValidationPipe --> DoctorModule["Doctor Directory & Schedule Module"]
        ValidationPipe --> ApptModule["Appointment & Consultation Module"]
        ValidationPipe --> PaymentModule["Payment & Razorpay Module"]
        ValidationPipe --> RecordsModule["Medical Records & OCR Module"]
        ValidationPipe --> AIModule["AI Gateway & Assistant Module"]
        ValidationPipe --> TrialModule["Free Trial Management Module"]
        ValidationPipe --> ArticleModule["Articles & Community Module"]
        ValidationPipe --> IntakeModule["Doctor Application Intake Module"]
        ValidationPipe --> NotifModule["Notification Dispatch Module"]
        ValidationPipe --> AuditModule["Audit Logging Module"]
    end

    ApptModule -->|"Transaction"| PaymentModule
    ApptModule -->|"Care Relationship Check"| AbacGuard
    RecordsModule -->|"Writes Outbox Event"| OutboxTable["PostgreSQL Outbox Table"]
    AIModule -->|"Writes Outbox Event"| OutboxTable
    ApptModule -->|"Writes Outbox Event"| OutboxTable
    PaymentModule -->|"Writes Outbox Event"| OutboxTable
    OutboxTable -->|"Relay Worker Dispatches"| WorkerQueue["BullMQ Redis Queues"]
```

---

## 11. Technology Stack and Justification

| Architectural Layer | Selected Technology | Evaluated Alternatives | Technical Decision Justification |
| :--- | :--- | :--- | :--- |
| **API Runtime** | **Node.js 22 LTS** | Python FastAPI, Go, Java Spring Boot | Unified TypeScript stack with Next.js frontend, strong native crypto, asynchronous I/O performance, extensive healthcare library ecosystem. |
| **Application Framework** | **NestJS 11** | Express, Fastify (plain), Spring Boot | Enterprise architectural discipline (Dependency Injection, modularity, route decorators, native OpenAPI generation, built-in validation pipelines). |
| **Programming Language** | **TypeScript 5.x (Strict)** | JavaScript, Python, Go | Compile-time type safety preventing runtime null/undefined crashes across complex clinical biomarker payloads and payment contracts. |
| **Primary Database** | **PostgreSQL 16 (AWS RDS Multi-AZ)** | MongoDB, MySQL, DynamoDB | Non-negotiable ACID relational integrity for financial orders and appointment slots. Native support for `tstzrange` exclusion constraints and JSONB semi-structured biomarker catalogs. |
| **Database ORM & Migrations** | **Prisma ORM + Native SQL Migrations** | TypeORM, Drizzle, MikroORM | Auto-generated type-safe client, robust schema definition, and clean migration management with support for raw SQL exclusion constraints. |
| **Cache & Queue Broker** | **Redis 7 (AWS ElastiCache)** | RabbitMQ, Apache Kafka, Amazon SQS | Sub-millisecond latency for atomic slot locks, rate-limiting token buckets, free-trial consumption checks, and BullMQ backing. |
| **Background Processing** | **BullMQ 5.x** | Temporal.io, AWS SQS + Lambda, Celery | Native Node.js integration, delayed jobs for consultation reminders, job prioritization, rate-limited concurrency for AI cost containment. (ADR defined for future Temporal migration). |
| **Object Storage** | **Amazon S3 + CloudFront** | MinIO, Google Cloud Storage, Cloudflare R2 | Server-side encryption with customer keys (SSE-KMS), immutable S3 Object Lock for legal audit records, CloudFront edge caching for 3D meshes. |
| **Identity & Access** | **AWS Cognito User Pools** | Supabase Auth, Auth0, Self-hosted Keycloak | Native AWS compliance story, zero third-party vendor review in Indian healthcare audits, custom SMS sender for Indian DLT gateways, low MAU cost. |
| **AI Inference Provider** | **Anthropic Claude 3.5 Sonnet (AWS Bedrock)** | OpenAI GPT-4o, Google Gemini 1.5 Pro | Superior clinical reasoning, robust multi-page document parsing, structured JSON compliance, contractual zero data retention, and regional availability on AWS. |
| **OCR Extraction Engine** | **AWS Textract (Queries & Tables)** | Google Document AI, Tesseract, PaddleOCR | HIPAA/ISO-compliant managed OCR purpose-built for tabular medical data extraction; runs natively in AWS Mumbai region. |
| **Payment Gateway** | **Razorpay** | Stripe, CCAvenue, PhonePe PG | Market leader for Indian digital payments, native UPI AutoPay, flawless webhook delivery, instant refunds, automated GST invoice integration. |
| **Telehealth WebRTC** | **100ms.live** | Twilio Video, Daily.co, Agora | India-headquartered WebRTC platform with domestic media servers ensuring minimal latency and strict compliance with Indian data sovereignty laws. |
| **Transactional Messaging** | **AWS SES + Exotel (DLT Registered)** | SendGrid, Twilio SMS, MSG91 | AWS SES provides high-reputation medical email delivery; Exotel provides registered Indian Distributed Ledger Technology (DLT) telemarketing compliance. |
| **Container Hosting** | **AWS ECS on AWS Fargate** | AWS EKS (Kubernetes), EC2, Vercel | Serverless container compute eliminating OS maintenance and patching overhead while providing enterprise VPC network isolation and multi-AZ auto-scaling. |
| **Infrastructure as Code** | **Terraform (AWS Provider)** | AWS CDK, Pulumi, CloudFormation | Declarative, cloud-standard infrastructure lifecycle tracking with remote state locking in S3/DynamoDB and automated drift detection. |
| **Observability Stack** | **OpenTelemetry + Grafana Cloud + Sentry** | Datadog, New Relic, CloudWatch standalone | Open, vendor-neutral telemetry instrumentation with automatic PII scrubbing filters before data leaves VPC boundaries. |

> [!CAUTION]
> **Prisma ORM & PostgreSQL Exclusion Constraints Migration Rule [CRITICAL]**:
> Prisma's schema modeling language (`schema.prisma`) **cannot declare or manage PostgreSQL temporal exclusion constraints (`EXCLUDE USING gist`)**. Attempting to run `prisma db push` in CI/CD will fail to enforce or may drop these critical locks. Developers must strictly follow the raw SQL migration procedure:
> 1. Generate migrations with `npx prisma migrate dev --create-only --name <migration-name>`.
> 2. Manually append `CREATE EXTENSION IF NOT EXISTS btree_gist;` and the `ALTER TABLE appointments ADD CONSTRAINT no_double_booking EXCLUDE USING gist ...` SQL block.
> 3. Production deployments must run `npx prisma migrate deploy` and strictly prohibit `prisma db push`.

---

## 12. Backend Module Architecture

The AETHRIZ backend is composed of **21 cohesive, loosely-coupled domain modules**. Below is the complete specification for each module.

```
+--------------------------------------------------------------------------------------------------------------------+
|                                         AETHRIZ 21 BACKEND MODULE MATRIX                                           |
+------------------------------------+-------------------------------------+-----------------------------------------+
| Core Identity & Users              | Clinical Services & AI              | Business Operations & Platform          |
| ---------------------------------- | ----------------------------------- | --------------------------------------- |
| 01. Authentication & Authorization | 06. Health & Lifestyle Management   | 12. Appointment & Consultation Mgmt     |
| 02. User Management                | 07. AI Gateway & Assistant          | 13. Payment Management                  |
| 03. Patient Management             | 08. Food & Product Scanner          | 14. Mobile Application Integration      |
| 04. Doctor Management              | 09. One-Time Free Trial Management  | 15. Articles & Experience Sharing       |
| 05. Doctor Applications (Join)     | 10. Medical Records Management      | 16. 3D Anatomy Asset Management         |
|                                    | 11. OCR & PDF Processing            | 17. Multilingual Management             |
|                                    |                                     | 18. Notifications Service               |
|                                    |                                     | 19. Admin & Reviewer Management         |
|                                    |                                     | 20. Audit Logging & Background Jobs     |
|                                    |                                     | 21. DevOps, Monitoring & API Docs       |
+------------------------------------+-------------------------------------+-----------------------------------------+
```

---

### Module 01: Authentication and Authorization Module
* **Purpose**: Manage secure identity registration, multi-factor credential authentication, session tokens, and access verification.
* **Scope**: User registration, login, phone OTP issuance/verification, password recovery, JWT generation, session cookie management, and MFA.
* **Responsibilities**: Validate user credentials against AWS Cognito; issue short-lived JWT access tokens and sliding refresh tokens; enforce rate limiting on auth endpoints.
* **Functional Requirements**: FR-AUTH-01 through FR-AUTH-05.
* **Business Rules**:
  * Passwords must contain >= 10 characters, including uppercase, lowercase, numeric, and special characters.
  * Access tokens expire in 15 minutes; refresh tokens expire in 30 days and rotate upon every use.
  * Phone OTPs are 6 numeric digits, valid for 5 minutes, with a 60-second resend cooldown and maximum 3 failed attempts.
* **User Roles Handled**: All roles (`patient`, `doctor`, `reviewer`, `admin`, `superadmin`).
* **Data Requirements**: Store `auth_subject`, `email_hash`, `phone_hash`, MFA status, and token family identifiers.
* **API Requirements**: `POST /v1/auth/register`, `POST /v1/auth/login`, `POST /v1/auth/otp/request`, `POST /v1/auth/otp/verify`, `POST /v1/auth/refresh`, `POST /v1/auth/logout`.
* **External Dependencies**: AWS Cognito User Pools, Exotel SMS Gateway (DLT registered).
* **Security Requirements**: Passwords never touch application database; tokens stored in `httpOnly; Secure; SameSite=Lax` cookies; zero OTP disclosure in logs.
* **Failure Scenarios**: SMS provider outage -> fallback to secondary SMS route; invalid token -> HTTP 401 Unauthorized; brute force attack -> IP and account throttling.
* **Acceptance Criteria**: Forged JWT with client-injected role fails verification; brute force script blocked after 5 attempts.

---

### Module 02: User Management Module
* **Purpose**: Oversee account settings, communication preferences, consent lifecycle, and legal account deactivation/erasure.
* **Scope**: Profile updates, language preferences, notification settings, consent recording, and DPDP erasure execution.
* **Responsibilities**: Maintain core user metadata; handle DPDP data access exports; execute cryptographic erasure of personal data.
* **Functional Requirements**: FR-USER-01 through FR-USER-04.
* **Business Rules**:
  * Erasure requests trigger an immediate soft-delete with a 30-day recovery window.
  * Medical records and consultation notes must be retained for 3 years as mandated by Telemedicine Guidelines 2020 even if user profile is erased.
* **User Roles Handled**: All authenticated users.
* **Data Requirements**: `users`, `consent_records`, `account_deletion_requests`.
* **API Requirements**: `GET /v1/me`, `PATCH /v1/me/profile`, `GET /v1/me/consents`, `POST /v1/me/consents`, `POST /v1/me/delete-request`, `GET /v1/me/export`.
* **External Dependencies**: AWS SES (email verification and export delivery).
* **Security Requirements**: Envelope encryption for identifiable profile attributes; audit log entry for every consent change.
* **Failure Scenarios**: Concurrent deletion requests -> idempotent return of existing request status; export generation failure -> automated retry with notification.
* **Acceptance Criteria**: Export archive contains 100% of user data; hard-delete job purges all PII while retaining anonymized clinical records.

---

### Module 03: Patient Management Module
* **Purpose**: Manage patient-specific clinical profiles, biometric parameters, emergency contacts, and national health identifiers.
* **Scope**: Patient profile CRUD, ABHA validation, emergency contact management, chronic condition tags.
* **Responsibilities**: Store encrypted patient demographics; format-validate 14-digit ABHA numbers; associate patient profiles with medical records.
* **Functional Requirements**: FR-PAT-01 through FR-PAT-03.
* **Business Rules**:
  * Patients must be >= 18 years old or possess verified guardian consent.
  * ABHA number is optional in v1; if provided, it must be format-validated and stored encrypted.
* **User Roles Handled**: `patient`, `doctor` (read-only within care relationship), `admin` (audit access).
* **Data Requirements**: `patient_profiles` table linked 1:1 with `users`.
* **API Requirements**: `GET /v1/patient/profile`, `PUT /v1/patient/profile`, `POST /v1/patient/abha/link`.
* **External Dependencies**: Future ABDM gateway for live ABHA verification.
* **Security Requirements**: ABHA and date of birth encrypted at application level using AWS KMS.
* **Failure Scenarios**: Invalid ABHA format -> HTTP 422 with validation error details.
* **Acceptance Criteria**: Doctor without active care relationship receives HTTP 403 when requesting patient profile.

---

### Module 04: Doctor Management Module
* **Purpose**: Maintain verified clinician profiles, clinical specialties, consultation pricing, and availability schedules.
* **Scope**: Doctor directory, public profiles, weekly availability rules, vacation calendar overrides.
* **Responsibilities**: Serve public doctor directory; manage practitioner availability; enforce credential verification flags.
* **Functional Requirements**: FR-DOC-01 through FR-DOC-04.
* **Business Rules**:
  * Unverified doctors (`credentials_verified = false`) must never appear in public search results.
  * Slot durations are configurable per doctor (default: 30 minutes).
  * Video fees and in-person clinic fees are defined separately in integer paise.
* **User Roles Handled**: `doctor`, `admin`, `patient` (read-only public directory).
* **Data Requirements**: `doctor_profiles`, `availability_rules`, `calendar_overrides`.
* **API Requirements**: `GET /v1/doctors`, `GET /v1/doctors/{id}`, `GET /v1/doctors/{id}/slots`, `PUT /v1/doctor/availability`.
* **External Dependencies**: NMC Registry / State Medical Council portal for manual verification.
* **Security Requirements**: Doctor registration number encrypted at rest; fees and verification flags modifiable only by admin.
* **Failure Scenarios**: Database read replica lag -> directory read falls back to primary; invalid slot duration -> schema validation rejection.
* **Acceptance Criteria**: Setting `published = false` immediately removes doctor from public directory search results within 60 seconds (cache TTL).

---

### Module 05: Doctor Applications / Join the Team Module
* **Purpose**: Manage the intake, review, credential verification, and onboarding of prospective healthcare providers.
* **Scope**: Public application form, resume/credential document storage, review board workflows, account creation.
* **Responsibilities**: Intake doctor submissions; quarantine uploaded credentials; alert medical director; enforce two-person activation.
* **Functional Requirements**: FR-APP-01 through FR-APP-04.
* **Business Rules**:
  * Submissions never create a public profile automatically.
  * Reviewer approval and admin registry verification are both mandatory before an account is provisioned.
* **User Roles Handled**: Public applicant (unauthenticated), `reviewer`, `admin`.
* **Data Requirements**: `doctor_applications` table.
* **API Requirements**: `POST /v1/applications`, `GET /v1/admin/applications`, `GET /v1/admin/applications/{id}`, `POST /v1/admin/applications/{id}/decision`.
* **External Dependencies**: AWS S3 (quarantine bucket), ClamAV (virus scan), AWS SES (intake receipts and review board alerts).
* **Security Requirements**: Uploaded CV files scanned for malware; applicant data protected from public indexing.
* **Failure Scenarios**: Malware detected in CV -> application rejected with security audit alert; email notification fails -> logged in outbox for retry.
* **Acceptance Criteria**: Submitting application creates row with status `SUBMITTED` and dispatches notification to medical board.

---

### Module 06: Health and Lifestyle Management Module
* **Purpose**: Record longitudinal patient vitals, lifestyle habits, and calculate metabolic health scores.
* **Scope**: Health check-in forms, BMI computation, cardiovascular risk proxies, graphical trend series.
* **Responsibilities**: Ingest health metrics; compute deterministic clinical scores; structure data for chart rendering.
* **Functional Requirements**: FR-LIFE-01 through FR-LIFE-03.
* **Business Rules**:
  * BMI = weight (kg) / [height (m)]^2; calculated deterministically by server code, never by LLM.
  * Health score is derived using a transparent weighted clinical formula (activity 25%, sleep 25%, diet 25%, BMI 25%).
* **User Roles Handled**: `patient`, `doctor` (read-only for assigned patients).
* **Data Requirements**: `health_checkins` table with numeric vitals.
* **API Requirements**: `POST /v1/health/check-ins`, `GET /v1/health/check-ins/latest`, `GET /v1/health/check-ins/history`.
* **External Dependencies**: None (internal deterministic algorithms).
* **Security Requirements**: Health metrics encrypted at rest; access logged in audit ledger.
* **Failure Scenarios**: Out-of-bounds input values (e.g., weight = 1000 kg) rejected by Zod validation pipe.
* **Acceptance Criteria**: Check-in submission returns calculated BMI and score matching clinical specification exactly.

---

### Module 07: AI Gateway and Assistant Module
* **Purpose**: Centralize, secure, monitor, and guardrail all generative AI and large language model interactions.
* **Scope**: Prompt sanitization, model routing, emergency red-flag interception, cost/token accounting, disclaimer injection.
* **Responsibilities**: Strip PII from prompts; route requests to LLM providers; enforce safety guardrails; log usage events.
* **Functional Requirements**: FR-AI-01 through FR-AI-04.
* **Business Rules**:
  * 100% of responses must include the mandatory statutory disclaimer: `"AI generated educational suggestion. Not a medical diagnosis or prescription."`
  * Red-flag symptoms immediately abort LLM generation and return localized crisis helpline data.
  * Direct medical diagnoses, prescription drug dosages, or recommendations to stop prescribed medication are strictly banned.
* **User Roles Handled**: `patient` (dashboard assistant), system worker processes.
* **Data Requirements**: `ai_usage_events`, prompt template registry.
* **API Requirements**: `POST /v1/assistant/messages`, `GET /v1/ai/quota`.
* **External Dependencies**: Anthropic Claude 3.5 Sonnet on AWS Bedrock (primary), OpenAI GPT-4o (fallback).
* **Security Requirements**: Zero patient PII sent to LLM provider; contractual zero data retention agreement with AI vendor.
* **Failure Scenarios**: Primary AI provider timeout (10s) -> circuit breaker triggers automatic failover to secondary provider.
* **Acceptance Criteria**: Inputting `"severe crushing chest pain radiating to left arm"` returns emergency response in < 500 ms without calling LLM.

---

### Module 08: Food and Product Scanner Module
* **Purpose**: Deliver computer-vision nutritional breakdowns and dietary evaluations of food items and packaged goods.
* **Scope**: Image intake, visual macronutrient estimation, OpenFoodFacts barcode lookup, allergen risk warnings.
* **Responsibilities**: Sanitize food photos; query vision models; look up packaged product databases; calculate calorie estimates.
* **Functional Requirements**: FR-FOOD-01 through FR-FOOD-04.
* **Business Rules**:
  * Nutritional figures must be presented as confidence ranges (e.g., 400-450 kcal), never exact false integers.
  * Non-food images (detected via vision classifier) must be rejected with user-friendly error messages.
* **User Roles Handled**: `patient`.
* **Data Requirements**: `food_scans` table storing image hashes and structured nutritional JSON.
* **API Requirements**: `POST /v1/food/scans`, `GET /v1/food/scans/{id}`, `PATCH /v1/food/scans/{id}/correct`.
* **External Dependencies**: Vision LLM, OpenFoodFacts REST API, AWS S3.
* **Security Requirements**: Strip EXIF GPS metadata on upload; private S3 storage with 30-day auto-expiry lifecycle.
* **Failure Scenarios**: Vision model unable to identify food -> return HTTP 422 with suggestion to upload a clearer photo.
* **Acceptance Criteria**: Uploading a photo of a meal returns estimated calories, protein, carbs, fat, and allergen warnings within 12 seconds.

---

### Module 09: One-Time Free Trial Management Module
* **Purpose**: Strictly enforce the business policy granting each Indian citizen exactly one free AI trial across the web.
* **Scope**: Identity verification hashing, quota allocation, atomic consumption locking, trial abuse scoring.
* **Responsibilities**: Anchor trial grants to verified phone hashes; execute race-condition-proof quota decrements; route exhausted users to mobile apps.
* **Functional Requirements**: FR-TRL-01 through FR-TRL-04.
* **Business Rules**:
  * Trial unit = 1 Health Analysis + 1 Food Scan.
  * Multiple email registrations using the same verified phone number share the single trial grant.
  * Exhausted trial returns HTTP 402 with deep links to iOS and Android app stores.
* **User Roles Handled**: `patient`.
* **Data Requirements**: `ai_trial_grants` table with unique constraint on `phone_hash`.
* **API Requirements**: `GET /v1/trial/status`, `POST /v1/trial/consume`.
* **External Dependencies**: Redis (velocity limits), Cloudflare Turnstile (bot mitigation).
* **Security Requirements**: Phone stored as HMAC-SHA256 with secret key; atomic database update prevents concurrent race exploitation.
* **Failure Scenarios**: 50 parallel requests from same user -> exactly 1 succeeds, 49 receive trial exhausted error.
* **Acceptance Criteria**: Automated load test proves two distinct accounts sharing one verified phone cannot both consume free trials.

---

### Module 10: Medical Records Management Module
* **Purpose**: Provide a secure, versioned, append-only repository for all patient medical documents and diagnostic reports.
* **Scope**: File upload presigning, metadata cataloging, record versioning, patient and doctor verification states.
* **Responsibilities**: Manage S3 presigned URLs; enforce record immutability; govern access permissions via ABAC care relationships.
* **Functional Requirements**: FR-REC-01 through FR-REC-03.
* **Business Rules**:
  * Editing an existing record creates a new version; previous versions remain immutable and retrievable for clinical audit.
  * Patients can upload PDFs, JPEGs, and PNGs up to 25 MB in size.
* **User Roles Handled**: `patient`, `doctor` (view/verify for assigned patients).
* **Data Requirements**: `medical_records`, `record_versions`, `biomarker_results`.
* **API Requirements**: `POST /v1/records/uploads`, `GET /v1/records`, `GET /v1/records/{id}`, `POST /v1/records/{id}/verify`, `GET /v1/records/{id}/download`.
* **External Dependencies**: AWS S3 (private bucket with SSE-KMS).
* **Security Requirements**: Files encrypted at rest; pre-signed download URLs expire in 5 minutes; SHA-256 integrity hash verified on ingest.
* **Failure Scenarios**: Corrupted file upload -> SHA-256 mismatch detected by worker -> record marked `FAILED_VALIDATION`.
* **Acceptance Criteria**: Patient uploads 10 MB lab report; file is stored directly in S3; record appears in patient list with status `PROCESSING`.

---

### Module 11: OCR and PDF Processing Module
* **Purpose**: Parse raw medical documents into structured clinical biomarker data and render formal consultation PDFs.
* **Scope**: AWS Textract pipeline, LLM biomarker normalization, reference range comparison, Puppeteer PDF rendering.
* **Responsibilities**: Extract text and tables from reports; map extracted parameters to standard catalogs; generate downloadable clinical summaries.
* **Functional Requirements**: FR-OCR-01 through FR-OCR-03.
* **Business Rules**:
  * Extracted values outside physiological possibility are flagged for manual patient confirmation.
  * Biomarker status (`In Range`, `Borderline`, `Elevated`, `Low`) is computed using age- and sex-stratified reference range tables.
* **User Roles Handled**: Background worker processes, `patient`, `doctor`.
* **Data Requirements**: `biomarkers`, `reference_ranges`, `biomarker_results`.
* **API Requirements**: Internal BullMQ worker handlers; `GET /v1/records/{id}/biomarkers`.
* **External Dependencies**: AWS Textract, Anthropic Claude 3.5 Sonnet, Puppeteer (Chromium).
* **Security Requirements**: Temporary files purged from worker containers immediately after processing; PHI scrubbed from OCR debug logs.
* **Failure Scenarios**: Password-protected PDF -> worker flags record as `FAILED_PASSWORD_PROTECTED` and notifies patient to upload unlocked file.
* **Acceptance Criteria**: Uploaded thyroid panel PDF extracts TSH, Free T3, and Free T4 into structured JSON with 98%+ accuracy against gold-standard test set.

---

### Module 12: Appointment and Consultation Management Module
* **Purpose**: Orchestrate the complete lifecycle of teleconsultations and clinic visits between patients and doctors.
* **Scope**: Slot search, temporary reservation holds, booking confirmation, cancellation/rescheduling, video room provisioning.
* **Responsibilities**: Generate dynamic slots; enforce double-booking exclusion constraints; manage 10-minute hold TTLs; issue video tokens.
* **Functional Requirements**: FR-APPT-01 through FR-APPT-04.
* **Business Rules**:
  * Double booking is mathematically prohibited via PostgreSQL exclusion constraints on `(doctor_id, slot_range)`.
  * Temporary slot holds expire automatically after 10 minutes if payment is not initiated.
  * Cancellations permitted up to 2 hours prior to scheduled consultation time for full refund.
* **User Roles Handled**: `patient`, `doctor`, `admin`.
* **Data Requirements**: `appointments`, `availability_rules`, `consultation_notes`.
* **API Requirements**: `POST /v1/appointments/holds`, `POST /v1/appointments`, `GET /v1/appointments`, `POST /v1/appointments/{id}/cancel`, `GET /v1/appointments/{id}/join`.
* **External Dependencies**: Redis (slot holds), 100ms.live (WebRTC video rooms), AWS SES / Exotel (reminders).
* **Security Requirements**: Video join tokens valid only for 30 minutes; consultation notes encrypted with application envelope keys.
* **Failure Scenarios**: Concurrent booking attempt on same slot -> second caller receives HTTP 409 `SLOT_TAKEN` within 50 ms.
* **Acceptance Criteria**: 100 concurrent requests attempting to hold the same slot produce exactly 1 hold and 99 conflict rejections.

---

### Module 13: Payment Management Module
* **Purpose**: Process financial transactions, handle payment gateway webhooks, and manage refunds and reconciliation.
* **Scope**: Razorpay order creation, signed webhook verification, payment status tracking, automated refunds, GST invoicing.
* **Responsibilities**: Calculate server-side totals; generate gateway orders; process `payment.captured` webhooks idempotently; reconcile ledger.
* **Functional Requirements**: FR-PAY-01 through FR-PAY-03.
* **Business Rules**:
  * The backend is the sole authority on pricing: `Total = Doctor Fee + Platform Fee (₹49) + 18% GST on Platform Fee`.
  * Appointments are confirmed exclusively via signed webhook, never via frontend client redirect.
* **User Roles Handled**: `patient`, `admin`.
* **Data Requirements**: `payments` table with unique constraint on `gateway_payment_id`.
* **API Requirements**: `POST /v1/payments/orders`, `POST /v1/webhooks/razorpay`.
* **External Dependencies**: Razorpay Payment API.
* **Security Requirements**: Webhook signature verified using HMAC-SHA256; API keys stored in AWS Secrets Manager; zero credit card data stored.
* **Failure Scenarios**: Razorpay webhook delivered multiple times -> handler checks idempotency key and processes event exactly once.
* **Acceptance Criteria**: Simulated payment webhook with forged HMAC signature is rejected with HTTP 400 and logged as security event.

---

### Module 14: Mobile Application Integration Module
* **Purpose**: Provide a secure, reliable communication seam between the website backend and the native AETHRIZ mobile app.
* **Scope**: Doctor directory synchronization, cross-platform appointment querying, booking status event webhooks.
* **Responsibilities**: Expose mTLS-secured service endpoints; serve as authoritative system of record for web bookings; publish outbox events.
* **Functional Requirements**: FR-MOB-01 through FR-MOB-02.
* **Business Rules**:
  * Website backend is the system of record for all web bookings.
  * External mobile application services consume dedicated service-to-service endpoints, not end-user JWT endpoints.
* **User Roles Handled**: Machine-to-machine service accounts (`service_role`).
* **Data Requirements**: `integration_api_keys`, `outbox_events`.
* **API Requirements**: `GET /v1/integration/doctors`, `GET /v1/integration/bookings/{id}`, `POST /v1/integration/webhooks`.
* **External Dependencies**: AETHRIZ Mobile Backend.
* **Security Requirements**: Mutual TLS (mTLS) authentication or signed HMAC API keys; IP allow-listing; dedicated rate limiting tiers.
* **Failure Scenarios**: Mobile backend webhook receiver unavailable -> outbox worker retries with exponential backoff for up to 72 hours.
* **Acceptance Criteria**: Webhook delivery failure triggers automated retry without blocking core website booking flow.

---

### Module 15: Articles and Experience Sharing Module
* **Purpose**: Enable patient community storytelling and physician health articles with strict editorial pre-publication review.
* **Scope**: Article authoring, image attachment, automated content pre-screening, editorial review, public publishing, social likes.
* **Responsibilities**: Ingest user submissions; execute PII and crisis keyword scans; manage review queue; publish approved articles.
* **Functional Requirements**: FR-ART-01 through FR-ART-03.
* **Business Rules**:
  * Articles are never published automatically upon submission.
  * Reviewers cannot review their own submissions.
  * Published articles must display the mandatory banner: `"Personal healthcare journey. Not medical advice."`
* **User Roles Handled**: `patient`, `doctor`, `reviewer`, `admin`.
* **Data Requirements**: `articles`, `article_reviews`, `article_likes`.
* **API Requirements**: `POST /v1/articles`, `GET /v1/articles`, `GET /v1/articles/{id}`, `GET /v1/review/articles`, `POST /v1/review/articles/{id}/decision`.
* **External Dependencies**: AWS S3 (article cover images).
* **Security Requirements**: HTML sanitization via DOMPurify; automated regex scanning for phone numbers, email addresses, and self-harm keywords.
* **Failure Scenarios**: Self-harm language detected in draft -> status set to `REJECTED_CRISIS`, author shown mental health helpline (Tele-MANAS 14416).
* **Acceptance Criteria**: User submits article; article is visible to author and reviewers only; public article query does not return draft until `APPROVED` and `PUBLISHED`.

---

### Module 16: 3D Anatomy Asset Management Module
* **Purpose**: Serve optimized 3D anatomical models, spatial hierarchies, and metadata segmented by demographic cohorts.
* **Scope**: CDN asset distribution, mesh manifest delivery, anatomical concept search, age and gender variant cataloging.
* **Responsibilities**: Serve Three.js binary chunks via CloudFront; provide organ metadata; maintain age/gender asset pipeline.
* **Functional Requirements**: FR-3D-01 through FR-3D-02.
* **Business Rules**:
  * 3D assets must be served with gzip/Brotli compression and immutable 1-year cache headers.
  * Anatomy metadata must clearly indicate when specific age or gender variants are pending asset production.
* **User Roles Handled**: Public visitors, `patient`, `doctor`.
* **Data Requirements**: S3 asset bucket, metadata JSON manifests.
* **API Requirements**: `GET /v1/anatomy/models`, `GET /v1/anatomy/concepts/{id}`.
* **External Dependencies**: AWS S3, AWS CloudFront CDN.
* **Security Requirements**: Read-only public CDN bucket with CORS restricted to AETHRIZ domains.
* **Failure Scenarios**: CDN origin failure -> CloudFront serves stale cached mesh chunks while alerting operations.
* **Acceptance Criteria**: Loading 3D body explorer downloads binary chunks from CloudFront with HTTP 200 and valid Brotli encoding.

---

### Module 17: Multilingual Management Module
* **Purpose**: Coordinate localization across UI text, generative AI output, and certified clinical safety copy.
* **Scope**: Language registry, locale preference tracking, translation bundle versioning, clinical disclaimer governance.
* **Responsibilities**: Maintain supported language catalog; enforce English fallback for uncertified clinical translations.
* **Functional Requirements**: FR-LANG-01 through FR-LANG-02.
* **Business Rules**:
  * Clinical safety text and emergency instructions must never be machine-translated without certified physician sign-off.
  * If a user's selected language lacks certified safety text, the interface must display certified English copy with a localization notice.
* **User Roles Handled**: All users.
* **Data Requirements**: `languages` master table.
* **API Requirements**: `GET /v1/languages`, `PATCH /v1/me/preferences`.
* **External Dependencies**: None (internal translation catalog).
* **Security Requirements**: Translation bundles validated against XSS script injection before publishing.
* **Failure Scenarios**: Missing translation key -> graceful fallback to default English key without UI breakage.
* **Acceptance Criteria**: Selecting Hindi serves translated dashboard copy and certified Hindi emergency medical disclaimers.

---

### Module 18: Notification Services Module
* **Purpose**: Manage multi-channel transactional messaging across web push, email, and SMS with user preference controls.
* **Scope**: In-app notifications, Web Push (VAPID), transactional emails, DLT-registered SMS, reminder scheduling.
* **Responsibilities**: Process outbox events; render localized templates; dispatch messages via provider APIs; track delivery state.
* **Functional Requirements**: FR-NOTIF-01 through FR-NOTIF-03.
* **Business Rules**:
  * Non-transactional notifications must respect quiet hours (10:00 PM to 7:00 AM IST).
  * External SMS and push notifications must never contain diagnostic findings, lab values, or specific illness names.
* **User Roles Handled**: All users.
* **Data Requirements**: `notifications`, `notification_preferences`, `push_subscriptions`.
* **API Requirements**: `GET /v1/notifications`, `POST /v1/notifications/{id}/read`, `POST /v1/push-subscriptions`.
* **External Dependencies**: AWS SES (email), Exotel (SMS), Web Push VAPID service.
* **Security Requirements**: VAPID private keys stored in AWS Secrets Manager; SMS templates strictly match Indian telecom DLT registrations.
* **Failure Scenarios**: Push endpoint returns 410 Gone -> subscription record automatically pruned from database.
* **Acceptance Criteria**: Booking an appointment creates notification outbox entry, delivering SMS and email within 30 seconds.

---

### Module 19: Admin and Reviewer Management Module
* **Purpose**: Provide back-office operational consoles for credential verification, editorial moderation, and system configuration.
* **Scope**: Application review queue, article moderation board, user role governance, platform fee management.
* **Responsibilities**: Surface pending moderation items; enforce role segregation; record administrative decisions in audit ledger.
* **Functional Requirements**: FR-ADM-01 through FR-ADM-03.
* **Business Rules**:
  * Superadmin privileges restricted to maximum 2 named individuals.
  * Reversing an article rejection or doctor rejection requires an explicit administrative justification note.
* **User Roles Handled**: `reviewer`, `admin`, `superadmin`.
* **Data Requirements**: Administrative views across `doctor_applications`, `articles`, `user_roles`, `platform_config`.
* **API Requirements**: `GET /v1/admin/dashboard`, `POST /v1/admin/roles/assign`, `PUT /v1/admin/config/pricing`.
* **External Dependencies**: None.
* **Security Requirements**: Mandatory hardware or TOTP MFA; all actions permanently recorded in tamper-evident audit log.
* **Failure Scenarios**: Non-admin user attempts access -> HTTP 403 Forbidden with security alert generated.
* **Acceptance Criteria**: Reviewer approves doctor application; status updates to `APPROVED` and audit row is generated with reviewer ID.

---

### Module 20: Audit Logging and Background Jobs Module
* **Purpose**: Maintain an immutable, tamper-evident record of all platform events and execute asynchronous scheduled workflows.
* **Scope**: Clinical access logging, security event tracking, BullMQ queue worker execution, outbox relay, cron sweeps.
* **Responsibilities**: Capture every PHI read; enforce database insert-only permissions; execute background jobs; monitor DLQs.
* **Functional Requirements**: FR-AUD-01 through FR-AUD-03.
* **Business Rules**:
  * Audit logs cannot be modified or deleted under any circumstance.
  * Every read of another user's medical record must record actor ID, subject ID, timestamp, and active care relationship reference.
* **User Roles Handled**: System services, `superadmin` (export only).
* **Data Requirements**: `audit_logs` table (partitioned by month), `outbox_events`.
* **API Requirements**: Internal BullMQ workers; `GET /v1/admin/audit-logs` (superadmin only).
* **External Dependencies**: Redis, AWS S3 Object Lock (cold archive).
* **Security Requirements**: Database user role possesses `INSERT` only on `audit_logs`; cryptographic hash-chaining prevents row tampering.
* **Failure Scenarios**: Worker crash during OCR job -> BullMQ automatically retries job up to 3 times before routing to DLQ.
* **Acceptance Criteria**: Direct database `UPDATE` query on `audit_logs` table is rejected by PostgreSQL permission error.

---

### Module 21: DevOps, API Documentation and Monitoring Module
* **Purpose**: Guarantee infrastructure reliability, CI/CD automation, OpenAPI contract enforcement, and operational observability.
* **Scope**: OpenAPI 3.1 generation, health checks, OpenTelemetry instrumentation, Sentry error tracking, automated deployments.
* **Responsibilities**: Expose `/healthz` and `/readyz`; emit RED metrics (Rate, Errors, Duration); generate API specs; scrub logs.
* **Functional Requirements**: FR-OPS-01 through FR-OPS-03.
* **Business Rules**:
  * CI pipeline fails if deployed controller endpoints diverge from the committed OpenAPI specification.
  * Log sinks must never record raw authorization tokens, passwords, OTPs, or clinical report bodies.
* **User Roles Handled**: DevOps engineers, external API integrators.
* **Data Requirements**: OpenTelemetry metrics, structured JSON logs.
* **API Requirements**: `GET /healthz`, `GET /readyz`, `GET /v1/docs/openapi.json`.
* **External Dependencies**: AWS CloudWatch, Prometheus/Grafana Cloud, Sentry.
* **Security Requirements**: Health endpoints reveal zero sensitive internal topology or database credentials.
* **Failure Scenarios**: Database connection pool exhausted -> `/readyz` returns HTTP 503, causing ALB to route traffic to healthy instances.
* **Acceptance Criteria**: Killing Redis instance causes `/readyz` to immediately return HTTP 503 while `/healthz` reports container process alive.

---

## 13. User Roles and Permissions

### 13.1 Role Hierarchy & Taxonomy
To resolve discrepancies identified during the repository audit (where frontend code contained references to a `nurse` role that lacked actual screens), the system establishes an explicit role taxonomy.

| Role Name | Description & Clinical Standing | Multi-Factor Auth | Assignment Mechanism |
| :--- | :--- | :--- | :--- |
| **`patient`** | Default registered end-user; can book consults, view own records, use free trial. | Optional (SMS OTP) | Self-registration via web/app. |
| **`doctor`** | Verified Licensed Medical Practitioner (RMP) holding valid NMC registration. | Mandatory (TOTP / SMS) | Provisioned by admin only after credential verification. |
| **`reviewer`** | Medical review board member; moderates community articles and doctor intake. | Mandatory (TOTP) | Assigned by superadmin. |
| **`admin`** | AETHRIZ operations staff; manages billing, platform configuration, user support. | Mandatory (TOTP) | Assigned by superadmin. |
| **`superadmin`** | Executive technical authority (maximum 2 individuals); oversees roles and compliance. | Mandatory (Hardware Key) | Infrastructure bootstrapping. |
| *`nurse`* | *Triage and vitals monitoring assistant (Planned v1.1).* | *Mandatory* | *Deferred: Schema-supported, endpoints inactive in v1.* |

*Note: A single user may hold multiple roles simultaneously (e.g., a licensed `doctor` can also register as a `patient` for their personal health). Roles are modeled as a join table (`user_roles`), never as a single column on the user record.*

---

### 13.2 Attribute-Based Access Control (ABAC) Matrix
Role-Based Access Control (RBAC) dictates *what category of actions* an actor can perform. In healthcare, this is insufficient: a doctor must not read medical records of patients who are not under their direct clinical care. The system strictly enforces **Attribute-Based Access Control (ABAC)**.

$$\text{Access Granted} \iff \text{HasRole}(\text{Actor}, \text{RequiredRole}) \land \text{HasCareRelationship}(\text{Actor}, \text{SubjectPatient}, \text{Window})$$

Where $\text{Window} = \text{AppointmentTime} \pm 30\text{ days}$, or an explicit, unrevoked consent record exists.

| Protected Resource | `patient` (Owner) | `doctor` (Assigned) | `doctor` (Unassigned) | `reviewer` | `admin` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Own Profile** | Read / Write | Read / Write | Read / Write | Read / Write | Read / Write |
| **Other Patient Profile** | No Access | Read (Active Care) | **No Access (403)** | No Access | Read (Audited) |
| **Own Medical Records** | Read / Write / Delete | — | — | — | — |
| **Patient Medical Records** | Read / Write (Own) | Read / Addendum (Active Care) | **No Access (403)** | No Access | Read (Emergency Break-Glass Only) |
| **Doctor Directory** | Read (Published Only) | Read (Published Only) | Read (Published Only) | Read All | Read / Write All |
| **Doctor Application** | — | Read Own | No Access | Read / Review | Read / Verify / Approve |
| **Appointment Slot** | Read / Hold / Book | Read / Manage Own | No Access | No Access | Read / Reschedule / Cancel |
| **Article (Draft)** | Read / Write Own | Read / Write Own | No Access | No Access | Read All |
| **Article Review Queue** | No Access | No Access | No Access | Read / Approve / Reject | Read / Publish |
| **Audit Logs** | No Access | No Access | No Access | No Access | Read / Export (Superadmin Only) |

---

### 13.3 Emergency Break-Glass Protocol
In acute medical emergencies where a patient is incapacitated, an attending doctor or platform operations administrator may invoke the **Break-Glass Protocol** to access patient medical records outside an established appointment window.

#### Protocol Enforcement Rules:
1. The requester must explicitly submit an emergency justification reason (minimum 50 characters) via `POST /v1/records/break-glass`.
2. The system issues a temporary, time-boxed access grant valid for exactly **60 minutes**.
3. The invocation immediately triggers an asynchronous, high-priority alert via email and SMS to the designated Data Protection Officer (DPO).
4. The event is permanently committed to `audit_logs` with outcome `BREAK_GLASS_INVOKED` and full cryptographic hash tracing.

---

## 14. Authentication and Authorization

### 14.1 Token Architecture & Cookie Governance
* **Access Tokens**: Standard OIDC JSON Web Tokens (JWT) signed with RSA-SHA256 (RS256) by AWS Cognito. Access tokens have an expiration of **15 minutes** and include standard claims (`sub`, `iss`, `aud`, `exp`) and custom role claims.
* **Refresh Tokens**: Opaque, high-entropy tokens valid for **30 days**. Refresh tokens operate under strict **sliding rotation**: using a refresh token issues a new refresh token and immediately invalidates the previous token family.
* **Storage**: In strict compliance with OWASP ASVS guidelines, tokens are never stored in browser `localStorage` or `sessionStorage`. Tokens are delivered via secure response headers and stored exclusively in **`httpOnly; Secure; SameSite=Lax`** cookies scoped to the primary API domain.

### 14.2 Phone OTP State Machine & Abuse Controls
Phone authentication is critical for Indian healthcare access and anchors the one-time free trial.

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> OTP_GENERATED : POST /auth/otp/request\n[Rate limit < 5/hr, Turnstile OK]
    
    OTP_GENERATED --> VERIFIED : POST /auth/otp/verify\n[Code matches AND TTL < 5m]
    OTP_GENERATED --> ATTEMPT_FAILED : POST /auth/otp/verify\n[Code mismatch]
    
    ATTEMPT_FAILED --> OTP_GENERATED : Attempts < 3
    ATTEMPT_FAILED --> LOCKED : Attempts >= 3
    
    OTP_GENERATED --> EXPIRED : Time > 5 minutes
    
    EXPIRED --> IDLE : User requests new OTP
    LOCKED --> IDLE : Lockout TTL (15m) expires
    VERIFIED --> [*] : Issue Session Cookies
```

---

## 15. Database Architecture

### 15.1 Database Selection & Justification
* **Engine**: PostgreSQL 16.x deployed on AWS RDS Multi-AZ.
* **Justification**:
  * **Relational Integrity**: Healthcare billing, doctor scheduling, and medical records require strict ACID guarantees and foreign key constraints that document databases cannot provide.
  * **Exclusion Constraints**: PostgreSQL's native `btree_gist` extension allows defining exclusion constraints over temporal range types (`tstzrange`), making concurrent appointment double-booking mathematically impossible at the database engine level.
  * **JSONB Flexibility**: Semi-structured biomarker catalogs and nutrition facts are efficiently queried and indexed using GIN indexes on JSONB columns without sacrificing relational schema rigor.

---

### 15.2 Complete Entity Catalog & Data Dictionary

#### 1. Table: `users`
*Core identity anchor representing all platform actors.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique user identifier.
* `auth_subject` (`VARCHAR(255)`, UK, NOT NULL): Subject identifier from AWS Cognito user pool.
* `email_enc` (`TEXT`, NULL): AES-256 encrypted email address.
* `email_hash` (`VARCHAR(64)`, UK, NULL): HMAC-SHA256 blind index hash of normalized email for deterministic lookups.
* `phone_hash` (`VARCHAR(64)`, UK, NULL): HMAC-SHA256 blind index hash of E.164 phone number.
* `preferred_language` (`VARCHAR(10)`, NOT NULL, default `'en'`): User interface language preference.
* `status` (`VARCHAR(30)`, NOT NULL, default `'ACTIVE'`): Account state (`ACTIVE`, `SUSPENDED`, `DEACTIVATED`, `PENDING_DELETION`).
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Creation timestamp.
* `deleted_at` (`TIMESTAMPTZ`, NULL): Soft-deletion timestamp.

#### 2. Table: `user_roles`
*Associative join table governing RBAC privileges.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique role grant identifier.
* `user_id` (`UUID`, FK -> `users.id`, NOT NULL): Associated user reference.
* `role` (`VARCHAR(30)`, NOT NULL): Role assigned (`patient`, `doctor`, `reviewer`, `admin`, `superadmin`, `nurse`).
* `granted_by` (`UUID`, FK -> `users.id`, NULL): Administrative user who granted the role.
* `granted_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Grant timestamp.
* *Constraints*: Unique constraint on `(user_id, role)`.

#### 3. Table: `patient_profiles`
*Patient clinical demographics and preferences.*
* `user_id` (`UUID`, PK, FK -> `users.id`, ON DELETE CASCADE): 1:1 link to core user.
* `full_name_enc` (`TEXT`, NOT NULL): Encrypted patient legal full name.
* `dob_enc` (`TEXT`, NULL): Encrypted date of birth.
* `gender` (`VARCHAR(20)`, NULL): Biological sex (`MALE`, `FEMALE`, `OTHER`, `PREFER_NOT_TO_SAY`).
* `blood_group` (`VARCHAR(10)`, NULL): Patient blood group (`A+`, `O-`, etc.).
* `abha_enc` (`TEXT`, NULL): Encrypted 14-digit Ayushman Bharat Health Account number.
* `diet` (`VARCHAR(50)`, NULL): Dietary lifestyle (`VEGETARIAN`, `VEGAN`, `NON_VEGETARIAN`, `EGGETARIAN`, `JAIN`).
* `goals` (`JSONB`, NOT NULL, default `'[]'`): Array of health objectives (e.g., `["HbA1c Reduction", "Weight Loss"]`).
* `emergency_contact_enc` (`TEXT`, NULL): Encrypted name and phone number of emergency contact.
* `updated_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Last profile update.

#### 4. Table: `doctor_profiles`
*Professional clinician directory and configuration.*
* `user_id` (`UUID`, PK, FK -> `users.id`, ON DELETE CASCADE): 1:1 link to core user.
* `slug` (`VARCHAR(100)`, UK, NOT NULL): URL-safe public profile slug.
* `full_name` (`VARCHAR(150)`, NOT NULL): Public professional name (e.g., `"Dr. Ananya Rao"`).
* `specialty` (`VARCHAR(100)`, NOT NULL): Primary medical specialty.
* `sub_specialties` (`TEXT[]`, NOT NULL, default `'{}'`): Array of clinical sub-specialties.
* `qualifications` (`TEXT[]`, NOT NULL): Qualifying medical degrees (e.g., `["MBBS", "MD (Endocrinology)"]`).
* `registration_no_enc` (`TEXT`, NOT NULL): Encrypted NMC or State Medical Council registration number.
* `council_name` (`VARCHAR(150)`, NOT NULL): Medical Council where practitioner is registered.
* `credentials_verified` (`BOOLEAN`, NOT NULL, default `false`): Verification flag set by operations staff.
* `published` (`BOOLEAN`, NOT NULL, default `false`): Visibility flag for public directory search.
* `video_fee_paise` (`INTEGER`, NOT NULL): Teleconsultation fee in Indian paise.
* `clinic_fee_paise` (`INTEGER`, NOT NULL): In-person consultation fee in Indian paise.
* `bio` (`TEXT`, NULL): Clinician biographic summary and experience.
* `languages` (`VARCHAR(10)[]`, NOT NULL, default `'{"en"}'`): Languages spoken during consultation.
* `timezone` (`VARCHAR(50)`, NOT NULL, default `'Asia/Kolkata'`): Clinician's operating IANA timezone.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Profile creation timestamp.

#### 5. Table: `availability_rules`
*Weekly recurring schedule definitions for practitioners.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique rule identifier.
* `doctor_id` (`UUID`, FK -> `doctor_profiles.user_id`, ON DELETE CASCADE, NOT NULL): Doctor reference.
* `weekday` (`SMALLINT`, NOT NULL): Day of week (0 = Sunday, 1 = Monday, ..., 6 = Saturday).
* `start_local` (`TIME`, NOT NULL): Slot window start time in doctor's local timezone.
* `end_local` (`TIME`, NOT NULL): Slot window end time in doctor's local timezone.
* `slot_minutes` (`SMALLINT`, NOT NULL, default 30): Consultation slot length.
* *Constraints*: Check constraint `start_local < end_local`; Check constraint `weekday BETWEEN 0 AND 6`.

#### 6. Table: `appointments`
*Consultation booking records with mathematical exclusion locks.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique appointment identifier.
* `doctor_id` (`UUID`, FK -> `doctor_profiles.user_id`, NOT NULL): Attending clinician.
* `patient_id` (`UUID`, FK -> `users.id`, NOT NULL): Patient booking the consult.
* `slot_range` (`TSTZRANGE`, NOT NULL): Precise UTC start and end timestamp range.
* `mode` (`VARCHAR(20)`, NOT NULL): Consultation mode (`VIDEO`, `CLINIC`).
* `status` (`VARCHAR(30)`, NOT NULL, default `'HELD'`): Appointment state machine state.
* `total_paise` (`INTEGER`, NOT NULL): Total price charged to patient in paise.
* `held_until` (`TIMESTAMPTZ`, NULL): Temporary hold expiry timestamp.
* `video_room_id` (`VARCHAR(100)`, NULL): External WebRTC room identifier.
* `cancellation_reason` (`TEXT`, NULL): Clinical or patient justification for cancellation.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Booking creation.
* `updated_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Status update.
* *Exclusion Constraint*:
  ```sql
  CONSTRAINT no_double_booking EXCLUDE USING gist (
      doctor_id WITH =,
      slot_range WITH &&
  ) WHERE (status IN ('HELD', 'PENDING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS'));
  ```

#### 7. Table: `payments`
*Financial transactions and gateway orders.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique payment record identifier.
* `appointment_id` (`UUID`, FK -> `appointments.id`, NOT NULL): Associated appointment.
* `gateway_order_id` (`VARCHAR(100)`, UK, NOT NULL): Razorpay order identifier (`order_*`).
* `gateway_payment_id` (`VARCHAR(100)`, UK, NULL): Captured payment identifier (`pay_*`).
* `gateway_signature` (`VARCHAR(255)`, NULL): Webhook cryptographic verification signature.
* `amount_paise` (`INTEGER`, NOT NULL): Captured transaction amount in Indian paise.
* `currency` (`VARCHAR(10)`, NOT NULL, default `'INR'`): ISO currency code.
* `status` (`VARCHAR(30)`, NOT NULL, default `'CREATED'`): Status (`CREATED`, `CAPTURED`, `FAILED`, `REFUNDED`).
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Transaction creation.

#### 8. Table: `consultation_notes`
*Post-consultation clinical records authored by physicians.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique note identifier.
* `appointment_id` (`UUID`, UK, FK -> `appointments.id`, NOT NULL): 1:1 link to appointment.
* `author_id` (`UUID`, FK -> `doctor_profiles.user_id`, NOT NULL): Clinician author.
* `chief_complaint` (`TEXT`, NOT NULL): Patient symptoms and presenting complaint.
* `clinical_notes_enc` (`TEXT`, NOT NULL): Encrypted clinical observations and assessment.
* `diagnosis_icd10` (`VARCHAR(20)[]`, NULL): Standardized ICD-10 diagnostic codes.
* `prescription_file_key` (`VARCHAR(255)`, NULL): S3 storage key of signed prescription PDF.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Record signature timestamp.

#### 9. Table: `doctor_applications`
*Inbound practitioner recruitment and onboarding records.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique application identifier.
* `name` (`VARCHAR(150)`, NOT NULL): Applicant full legal name.
* `email` (`VARCHAR(255)`, NOT NULL): Applicant contact email.
* `phone` (`VARCHAR(30)`, NOT NULL): Applicant contact phone number.
* `department` (`VARCHAR(100)`, NOT NULL): Applied medical specialty.
* `registration_no` (`VARCHAR(100)`, NOT NULL): Declared NMC/Council registration number.
* `credential_file_key` (`VARCHAR(255)`, NOT NULL): S3 storage key of uploaded CV/license PDF.
* `status` (`VARCHAR(30)`, NOT NULL, default `'SUBMITTED'`): Status (`SUBMITTED`, `IN_REVIEW`, `INFO_REQUESTED`, `APPROVED`, `REJECTED`).
* `reviewed_by` (`UUID`, FK -> `users.id`, NULL): Reviewer who evaluated application.
* `rejection_reason` (`TEXT`, NULL): Clinical or regulatory justification if rejected.
* `submitted_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Submission timestamp.

#### 10. Table: `consent_records`
*Immutable, versioned DPDP consent audit log.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique consent transaction identifier.
* `user_id` (`UUID`, FK -> `users.id`, ON DELETE CASCADE, NOT NULL): Consenting user.
* `consent_type` (`VARCHAR(50)`, NOT NULL): Purpose (`TERMS_OF_SERVICE`, `PRIVACY_POLICY`, `AI_HEALTH_PROCESSING`, `DOCTOR_RECORD_SHARING`).
* `version` (`VARCHAR(20)`, NOT NULL): Explicit legal policy version identifier (e.g., `'v2026.1'`).
* `granted` (`BOOLEAN`, NOT NULL): True if granted, False if withdrawn.
* `ip_address` (`VARCHAR(45)`, NOT NULL): IP address where consent was submitted.
* `user_agent` (`TEXT`, NOT NULL): Client browser user agent.
* `timestamp` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Legal transaction timestamp.

#### 11. Table: `ai_trial_grants`
*Authoritative ledger enforcing the one-time free AI trial.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique grant record identifier.
* `user_id` (`UUID`, FK -> `users.id`, NOT NULL): Associated user account.
* `phone_hash` (`VARCHAR(64)`, UK, NOT NULL): HMAC-SHA256 blind index hash of verified phone.
* `normalized_email_hash` (`VARCHAR(64)`, UK, NOT NULL): HMAC-SHA256 hash of normalized email.
* `quota_total` (`SMALLINT`, NOT NULL, default 2): Total free units granted (1 Health + 1 Food).
* `quota_used` (`SMALLINT`, NOT NULL, default 0): Units consumed.
* `used_at` (`TIMESTAMPTZ`, NULL): Timestamp when quota reached 100% exhaustion.
* `risk_score` (`SMALLINT`, NOT NULL, default 0): Calculated fraud/bot likelihood score (0–100).
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Grant timestamp.

#### 12. Table: `ai_usage_events`
*Comprehensive audit and financial cost ledger for all AI calls.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique event identifier.
* `user_id` (`UUID`, FK -> `users.id`, NOT NULL): Invoking user.
* `feature` (`VARCHAR(50)`, NOT NULL): Feature identifier (`HEALTH_ANALYSIS`, `FOOD_SCANNER`, `ASSISTANT_CHAT`).
* `model` (`VARCHAR(100)`, NOT NULL): AI model identifier (e.g., `'anthropic.claude-3-5-sonnet'`).
* `prompt_version` (`VARCHAR(30)`, NOT NULL): Git-tracked prompt template version.
* `tokens_input` (`INTEGER`, NOT NULL): Exact prompt token count.
* `tokens_output` (`INTEGER`, NOT NULL): Exact completion token count.
* `cost_micros_inr` (`INTEGER`, NOT NULL): Financial cost incurred in micro-INR (₹0.000001).
* `latency_ms` (`INTEGER`, NOT NULL): End-to-end model inference duration.
* `language` (`VARCHAR(10)`, NOT NULL): Language code of prompt/response.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Event timestamp.

#### 13. Table: `health_checkins`
*Longitudinal lifestyle data points entered by patients.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique check-in identifier.
* `user_id` (`UUID`, FK -> `users.id`, ON DELETE CASCADE, NOT NULL): Associated patient.
* `height_cm` (`NUMERIC(5,2)`, NOT NULL): Patient height in centimeters.
* `weight_kg` (`NUMERIC(5,2)`, NOT NULL): Patient weight in kilograms.
* `bmi` (`NUMERIC(4,2)`, NOT NULL): Server-calculated Body Mass Index.
* `activity_level` (`VARCHAR(30)`, NOT NULL): Activity tier (`SEDENTARY`, `MODERATE`, `ACTIVE`, `VERY_ACTIVE`).
* `sleep_hours` (`NUMERIC(3,1)`, NOT NULL): Self-reported nightly sleep duration.
* `diet_type` (`VARCHAR(50)`, NOT NULL): Current dietary pattern.
* `primary_goal` (`VARCHAR(100)`, NOT NULL): Selected primary objective.
* `health_score` (`SMALLINT`, NOT NULL): Clinically weighted lifestyle score (0–100).
* `recommendations_json` (`JSONB`, NOT NULL): Structured JSON lifestyle recommendations.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Check-in timestamp.

#### 14. Table: `food_scans`
*Computer vision nutritional analysis results.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique scan identifier.
* `user_id` (`UUID`, FK -> `users.id`, NOT NULL): Associated patient.
* `image_key` (`VARCHAR(255)`, NOT NULL): S3 storage path of sanitized food photo.
* `image_hash` (`VARCHAR(64)`, NOT NULL): SHA-256 hash of image bytes for cache lookups.
* `meal_type` (`VARCHAR(30)`, NOT NULL): Categorization (`BREAKFAST`, `LUNCH`, `DINNER`, `SNACK`, `BEVERAGE`).
* `detected_items` (`TEXT[]`, NOT NULL): Array of identified foods (e.g., `{"Roti", "Dal Makhani"}`).
* `calories_estimated` (`INTEGER`, NOT NULL): Median calorie estimate.
* `calories_range_min` (`INTEGER`, NOT NULL): Lower bound of calorie range.
* `calories_range_max` (`INTEGER`, NOT NULL): Upper bound of calorie range.
* `macronutrients_json` (`JSONB`, NOT NULL): Protein, carbs, fats, fiber, sugar breakdown.
* `allergens_detected` (`VARCHAR(50)[]`, NOT NULL, default `'{}'`): Array of detected allergens.
* `model_version` (`VARCHAR(50)`, NOT NULL): Vision model version identifier.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Scan timestamp.

#### 15. Table: `medical_records`
*Catalog of clinical documents, lab reports, and prescriptions.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique record identifier.
* `owner_id` (`UUID`, FK -> `users.id`, ON DELETE CASCADE, NOT NULL): Patient owner.
* `type` (`VARCHAR(50)`, NOT NULL): Record category (`LAB_REPORT`, `PRESCRIPTION`, `DISCHARGE_SUMMARY`, `IMAGING`).
* `title` (`VARCHAR(200)`, NOT NULL): Descriptive document title.
* `file_key` (`VARCHAR(255)`, NOT NULL): S3 storage path.
* `file_bytes` (`INTEGER`, NOT NULL): Exact byte size.
* `mime_type` (`VARCHAR(100)`, NOT NULL): Validated MIME type (`application/pdf`, `image/jpeg`).
* `sha256` (`VARCHAR(64)`, NOT NULL): SHA-256 cryptographic digest of file.
* `verified_status` (`VARCHAR(30)`, NOT NULL, default `'UNVERIFIED'`): State (`UNVERIFIED`, `PATIENT_CONFIRMED`, `DOCTOR_VERIFIED`).
* `processing_status` (`VARCHAR(30)`, NOT NULL, default `'PENDING'`): State (`PENDING`, `SCANNING`, `EXTRACTING`, `COMPLETED`, `FAILED`).
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Upload timestamp.

#### 16. Table: `record_versions`
*Append-only historical versions of modified medical records.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique version identifier.
* `record_id` (`UUID`, FK -> `medical_records.id`, ON DELETE CASCADE, NOT NULL): Parent record.
* `version_number` (`INTEGER`, NOT NULL): Sequential version index (1, 2, 3...).
* `biomarkers_snapshot` (`JSONB`, NOT NULL): Snapshot of extracted biomarkers at this version.
* `edited_by` (`UUID`, FK -> `users.id`, NOT NULL): Actor who performed modification.
* `change_reason` (`TEXT`, NULL): Clinical justification for data edit.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Version creation timestamp.
* *Constraints*: Unique constraint on `(record_id, version_number)`.

#### 17. Table: `biomarkers`
*Master medical catalog of recognized clinical biomarkers.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique biomarker catalog identifier.
* `code` (`VARCHAR(50)`, UK, NOT NULL): Standardized code (e.g., `'GLUCOSE_FASTING'`, `'HBA1C'`).
* `name` (`VARCHAR(150)`, NOT NULL): Clinical display name (e.g., `'Fasting Blood Glucose'`).
* `category` (`VARCHAR(100)`, NOT NULL): Organ system / panel (e.g., `'Metabolic'`, `'Lipid Panel'`).
* `standard_unit` (`VARCHAR(30)`, NOT NULL): Canonical measurement unit (e.g., `'mg/dL'`, `'%'`).
* `description` (`TEXT`, NULL): Clinical significance description.

#### 18. Table: `reference_ranges`
*Demographically stratified clinical normal and pathological ranges.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique reference range identifier.
* `biomarker_id` (`UUID`, FK -> `biomarkers.id`, ON DELETE CASCADE, NOT NULL): Target biomarker.
* `sex` (`VARCHAR(10)`, NOT NULL, default `'ALL'`): Target sex (`MALE`, `FEMALE`, `ALL`).
* `age_min_years` (`SMALLINT`, NOT NULL, default 0): Lower age cohort boundary.
* `age_max_years` (`SMALLINT`, NOT NULL, default 120): Upper age cohort boundary.
* `range_low` (`NUMERIC(10,3)`, NOT NULL): Lower boundary of standard reference range.
* `range_high` (`NUMERIC(10,3)`, NOT NULL): Upper boundary of standard reference range.
* `critical_low` (`NUMERIC(10,3)`, NULL): Acute clinical alert lower boundary.
* `critical_high` (`NUMERIC(10,3)`, NULL): Acute clinical alert upper boundary.

#### 19. Table: `biomarker_results`
*Discrete clinical lab values extracted from specific medical records.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique result identifier.
* `record_id` (`UUID`, FK -> `medical_records.id`, ON DELETE CASCADE, NOT NULL): Source document.
* `biomarker_id` (`UUID`, FK -> `biomarkers.id`, NOT NULL): Associated catalog biomarker.
* `value_numeric` (`NUMERIC(10,3)`, NOT NULL): Measured value.
* `unit` (`VARCHAR(30)`, NOT NULL): Extracted unit of measurement.
* `status` (`VARCHAR(30)`, NOT NULL): Calculated status (`NORMAL`, `BORDERLINE`, `ELEVATED`, `LOW`, `CRITICAL`).
* `confidence_score` (`NUMERIC(3,2)`, NOT NULL): OCR/LLM confidence rating (0.00–1.00).

#### 20. Table: `articles`
*Patient recovery stories and physician healthcare essays.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique article identifier.
* `author_id` (`UUID`, FK -> `users.id`, NOT NULL): Submitting author.
* `category` (`VARCHAR(50)`, NOT NULL): Category (`ICU_EXPERIENCE`, `SURGERY`, `RECOVERY`, `CHRONIC_CARE`).
* `title` (`VARCHAR(250)`, NOT NULL): Article title.
* `slug` (`VARCHAR(300)`, UK, NOT NULL): URL-safe article slug.
* `body_markdown` (`TEXT`, NOT NULL): Sanitized Markdown content.
* `cover_image_key` (`VARCHAR(255)`, NULL): S3 storage path of header image.
* `status` (`VARCHAR(30)`, NOT NULL, default `'DRAFT'`): State machine status.
* `anonymous` (`BOOLEAN`, NOT NULL, default `false`): If true, author identity is hidden on public web.
* `published_at` (`TIMESTAMPTZ`, NULL): Timestamp of public release.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Creation timestamp.

#### 21. Table: `article_reviews`
*Editorial moderation decisions and reviewer commentary.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique review transaction identifier.
* `article_id` (`UUID`, FK -> `articles.id`, ON DELETE CASCADE, NOT NULL): Evaluated article.
* `reviewer_id` (`UUID`, FK -> `users.id`, NOT NULL): Reviewing physician or editor.
* `decision` (`VARCHAR(30)`, NOT NULL): Outcome (`APPROVED`, `CHANGES_REQUESTED`, `REJECTED`).
* `comments` (`TEXT`, NOT NULL): Internal review notes or author-facing change requests.
* `reviewed_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Review completion timestamp.

#### 22. Table: `audit_logs`
*Tamper-evident legal access and administrative audit trail.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique audit event identifier.
* `occurred_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Exact UTC timestamp.
* `actor_id` (`UUID`, NOT NULL): Identity performing the action (system ID if automated).
* `actor_role` (`VARCHAR(30)`, NOT NULL): Role held by actor during execution.
* `action` (`VARCHAR(100)`, NOT NULL): Specific action (`READ_PATIENT_RECORDS`, `LOGIN_FAILED`, etc.).
* `resource_type` (`VARCHAR(50)`, NOT NULL): Type of target (`medical_record`, `appointment`, `user`).
* `resource_id` (`VARCHAR(100)`, NOT NULL): Identifier of target resource.
* `subject_user_id` (`UUID`, NULL): Affected patient/user whose data was accessed.
* `ip_address` (`VARCHAR(45)`, NOT NULL): Client IP address.
* `user_agent` (`TEXT`, NOT NULL): Client software agent.
* `request_id` (`VARCHAR(64)`, NOT NULL): Correlating OpenTelemetry trace ID.
* `outcome` (`VARCHAR(20)`, NOT NULL): Execution result (`SUCCESS`, `FORBIDDEN`, `ERROR`).
* `reason` (`TEXT`, NULL): Clinical justification or system error message.
* `row_hash` (`VARCHAR(64)`, NOT NULL): SHA-256 digest linking current row with previous row hash (tamper detection).

#### 23. Table: `outbox_events`
*Transactional outbox table ensuring reliable event publishing.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique event identifier.
* `event_type` (`VARCHAR(100)`, NOT NULL): Event class (e.g., `'appointment.confirmed'`).
* `aggregate_type` (`VARCHAR(50)`, NOT NULL): Source entity (`appointment`, `payment`).
* `aggregate_id` (`VARCHAR(100)`, NOT NULL): Source entity ID.
* `payload` (`JSONB`, NOT NULL): Structured domain event data.
* `status` (`VARCHAR(20)`, NOT NULL, default `'PENDING'`): State (`PENDING`, `PUBLISHED`, `FAILED`).
* `retry_count` (`SMALLINT`, NOT NULL, default 0): Delivery attempt counter.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Event generation timestamp.
* `published_at` (`TIMESTAMPTZ`, NULL): Successful dispatch timestamp.

#### 24. Table: `calendar_overrides`
*Ad-hoc physician schedule exceptions, vacation blocks, and clinic closures.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique override identifier.
* `doctor_id` (`UUID`, FK -> `doctor_profiles.user_id`, ON DELETE CASCADE, NOT NULL): Target clinician.
* `override_date` (`DATE`, NOT NULL): Calendar date affected.
* `is_available` (`BOOLEAN`, NOT NULL, default `false`): False indicates physician is fully unavailable on this date.
* `custom_start_local` (`TIME`, NULL): Custom start time if offering adjusted hours.
* `custom_end_local` (`TIME`, NULL): Custom end time if offering adjusted hours.
* `reason` (`VARCHAR(255)`, NULL): Administrative or personal reason (e.g., `'National Holiday'`, `'Medical Conference'`).
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Creation timestamp.
* *Constraints*: Unique constraint on `(doctor_id, override_date)`.

#### 25. Table: `languages`
*Master localized language capability registry supporting the 3-tier localization model.*
* `code` (`VARCHAR(10)`, PK): ISO 639-1 / BCP 47 language code (e.g., `'en'`, `'hi'`, `'or'`, `'bn'`).
* `name` (`VARCHAR(100)`, NOT NULL): English display name (e.g., `'Odia'`).
* `native_name` (`VARCHAR(100)`, NOT NULL): Native script representation (e.g., `'ଓଡ଼ିଆ'`).
* `ui_ready` (`BOOLEAN`, NOT NULL, default `false`): True if static UI translation bundle is complete and verified.
* `ai_ready` (`BOOLEAN`, NOT NULL, default `false`): True if generative AI responses pass Indic clinical safety benchmarks.
* `safety_text_ready` (`BOOLEAN`, NOT NULL, default `false`): True if emergency clinical text and statutory disclaimers are human-certified.
* `display_order` (`SMALLINT`, NOT NULL, default 100): Sort ordering in language selection dropdowns.

#### 26. Table: `notification_preferences`
*Granular patient communication channel permissions and quiet hour settings.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique preference identifier.
* `user_id` (`UUID`, UK, FK -> `users.id`, ON DELETE CASCADE, NOT NULL): Target user.
* `email_enabled` (`BOOLEAN`, NOT NULL, default `true`): Transactional and summary email opt-in.
* `sms_enabled` (`BOOLEAN`, NOT NULL, default `true`): DLT SMS booking reminder opt-in.
* `push_enabled` (`BOOLEAN`, NOT NULL, default `true`): Web Push notification opt-in.
* `health_alerts` (`BOOLEAN`, NOT NULL, default `true`): Direct health check-in and abnormal biomarker alert opt-in.
* `marketing_enabled` (`BOOLEAN`, NOT NULL, default `false`): Marketing and platform update opt-in.
* `updated_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Last preference change.

#### 27. Table: `push_subscriptions`
*Browser VAPID web push client endpoint registration.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique subscription identifier.
* `user_id` (`UUID`, FK -> `users.id`, ON DELETE CASCADE, NOT NULL): Target user.
* `endpoint` (`TEXT`, UK, NOT NULL): Browser push service gateway URI.
* `p256dh_key` (`TEXT`, NOT NULL): Client public cryptographic encryption key.
* `auth_key` (`TEXT`, NOT NULL): Client authentication secret.
* `user_agent` (`TEXT`, NULL): Browser client user agent string.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Subscription creation.

#### 28. Table: `article_likes`
*Community article engagement and like tracking.*
* `id` (`UUID`, PK, default `gen_random_uuid()`): Unique like identifier.
* `article_id` (`UUID`, FK -> `articles.id`, ON DELETE CASCADE, NOT NULL): Liked article.
* `user_id` (`UUID`, FK -> `users.id`, ON DELETE CASCADE, NOT NULL): Engaging user.
* `created_at` (`TIMESTAMPTZ`, NOT NULL, default `clock_timestamp()`): Like timestamp.
* *Constraints*: Unique constraint on `(article_id, user_id)`.

---

## 16. ER Diagrams

### 16.1 ER Diagram 1: Identity, Booking, Payments & Intake

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : holds
    USERS ||--o| PATIENT_PROFILES : defines
    USERS ||--o| DOCTOR_PROFILES : defines
    USERS ||--o{ CONSENT_RECORDS : authorizes
    USERS ||--o{ APPOINTMENTS : books_as_patient
    USERS ||--o{ DOCTOR_APPLICATIONS : submits_or_reviews

    DOCTOR_PROFILES ||--o{ AVAILABILITY_RULES : defines
    DOCTOR_PROFILES ||--o{ APPOINTMENTS : attends_as_doctor
    
    APPOINTMENTS ||--o| PAYMENTS : settled_by
    APPOINTMENTS ||--o| CONSULTATION_NOTES : documents

    USERS {
        uuid id PK
        string auth_subject UK
        string email_enc
        string email_hash UK
        string phone_hash UK
        string status
        string preferred_language
        timestamptz created_at
        timestamptz deleted_at
    }

    USER_ROLES {
        uuid id PK
        uuid user_id FK
        string role
        uuid granted_by FK
        timestamptz granted_at
    }

    PATIENT_PROFILES {
        uuid user_id PK, FK
        string full_name_enc
        string dob_enc
        string gender
        string abha_enc
        string diet
        jsonb goals
        timestamptz updated_at
    }

    DOCTOR_PROFILES {
        uuid user_id PK, FK
        string slug UK
        string full_name
        string specialty
        string registration_no_enc
        string council_name
        boolean credentials_verified
        boolean published
        int video_fee_paise
        int clinic_fee_paise
        string timezone
    }

    AVAILABILITY_RULES {
        uuid id PK
        uuid doctor_id FK
        int weekday
        time start_local
        time end_local
        int slot_minutes
    }

    APPOINTMENTS {
        uuid id PK
        uuid doctor_id FK
        uuid patient_id FK
        tstzrange slot_range
        string mode
        string status
        int total_paise
        timestamptz held_until
        string video_room_id
    }

    PAYMENTS {
        uuid id PK
        uuid appointment_id FK
        string gateway_order_id UK
        string gateway_payment_id UK
        int amount_paise
        string status
        timestamptz created_at
    }

    CONSULTATION_NOTES {
        uuid id PK
        uuid appointment_id UK, FK
        uuid author_id FK
        text chief_complaint
        text clinical_notes_enc
        string prescription_file_key
        timestamptz created_at
    }

    DOCTOR_APPLICATIONS {
        uuid id PK
        string name
        string email
        string department
        string registration_no
        string credential_file_key
        string status
        uuid reviewed_by FK
        timestamptz submitted_at
    }
```

---

### 16.2 ER Diagram 2: Health Data, Medical Records, AI Gateway & Audit

```mermaid
erDiagram
    USERS ||--o{ HEALTH_CHECKINS : records
    USERS ||--o{ FOOD_SCANS : executes
    USERS ||--o{ MEDICAL_RECORDS : owns
    USERS ||--o| AI_TRIAL_GRANTS : receives
    USERS ||--o{ AI_USAGE_EVENTS : incurs
    USERS ||--o{ ARTICLES : authors
    USERS ||--o{ AUDIT_LOGS : performs_as_actor

    MEDICAL_RECORDS ||--o{ RECORD_VERSIONS : tracks
    MEDICAL_RECORDS ||--o{ BIOMARKER_RESULTS : contains
    BIOMARKERS ||--o{ BIOMARKER_RESULTS : classifies
    BIOMARKERS ||--o{ REFERENCE_RANGES : defines_ranges

    ARTICLES ||--o{ ARTICLE_REVIEWS : evaluated_in

    HEALTH_CHECKINS {
        uuid id PK
        uuid user_id FK
        numeric height_cm
        numeric weight_kg
        numeric bmi
        int health_score
        jsonb recommendations_json
        timestamptz created_at
    }

    FOOD_SCANS {
        uuid id PK
        uuid user_id FK
        string image_key
        string image_hash
        int calories_estimated
        int calories_range_min
        int calories_range_max
        jsonb macronutrients_json
        string model_version
        timestamptz created_at
    }

    AI_TRIAL_GRANTS {
        uuid id PK
        uuid user_id FK
        string phone_hash UK
        string normalized_email_hash UK
        int quota_total
        int quota_used
        timestamptz used_at
        int risk_score
    }

    AI_USAGE_EVENTS {
        uuid id PK
        uuid user_id FK
        string feature
        string model
        int tokens_input
        int tokens_output
        int cost_micros_inr
        int latency_ms
        timestamptz created_at
    }

    MEDICAL_RECORDS {
        uuid id PK
        uuid owner_id FK
        string type
        string title
        string file_key
        string sha256
        string verified_status
        string processing_status
        timestamptz created_at
    }

    RECORD_VERSIONS {
        uuid id PK
        uuid record_id FK
        int version_number
        jsonb biomarkers_snapshot
        uuid edited_by FK
        timestamptz created_at
    }

    BIOMARKERS {
        uuid id PK
        string code UK
        string name
        string standard_unit
        string category
    }

    REFERENCE_RANGES {
        uuid id PK
        uuid biomarker_id FK
        string sex
        int age_min_years
        int age_max_years
        numeric range_low
        numeric range_high
    }

    BIOMARKER_RESULTS {
        uuid id PK
        uuid record_id FK
        uuid biomarker_id FK
        numeric value_numeric
        string unit
        string status
        numeric confidence_score
    }

    ARTICLES {
        uuid id PK
        uuid author_id FK
        string category
        string title
        string slug UK
        text body_markdown
        string status
        boolean anonymous
        timestamptz published_at
    }

    ARTICLE_REVIEWS {
        uuid id PK
        uuid article_id FK
        uuid reviewer_id FK
        string decision
        text comments
        timestamptz reviewed_at
    }

    AUDIT_LOGS {
        uuid id PK
        timestamptz occurred_at
        uuid actor_id
        string actor_role
        string action
        string resource_type
        string resource_id
        uuid subject_user_id
        string outcome
        string row_hash
    }
```

---

## 17. API Architecture

### 17.1 General Conventions & Global Rules
1. **URI Namespace**: All endpoints are strictly prefixed with version `/v1`. Breaking API changes mandate transitioning to `/v2` with a 6-month parallel deprecation window.
2. **Payload Serialization**: Payloads must use standard JSON encoding with strict `camelCase` attribute names.
3. **Temporal Representation**: All timestamps must be exchanged in UTC and formatted in ISO-8601 representation: `YYYY-MM-DDTHH:mm:ss.sssZ`.
4. **Monetary Precision**: All monetary values are represented as positive integers denominated in Indian paise (`1 INR = 100 paise`). Floating-point currency values are strictly prohibited.
5. **Pagination**: List queries utilize opaque cursor-based pagination via query parameters `?limit=20&cursor=eyJpZCI6...`. Response bodies wrap records in `items[]` and supply `nextCursor` and `hasMore` booleans.
6. **Mutating Idempotency**: All mutating `POST` endpoints that initiate payments, book appointments, or trigger external charges mandate a client-supplied UUID header:
   `Idempotency-Key: 7b83d1c4-1234-4567-89ab-cdef01234567`
   The API caches idempotency responses in Redis for 24 hours. Replaying an identical key returns the cached response with header `X-Cache-Lookup: HIT`.
7. **Traceability**: Every HTTP request receives a unique correlation header `X-Request-Id` (UUID v4) generated at the ALB edge and propagated across all internal service calls and database audit rows.

---

### 17.2 Error Handling & RFC 9457 Specification
All error responses strictly adhere to the IETF **RFC 9457 Problem Details for HTTP APIs** specification:
`Content-Type: application/problem+json`

#### RFC 9457 Schema Definition:
```json
{
  "type": "https://api.aethriz.com/v1/errors/ERR_SLOT_UNAVAILABLE",
  "title": "Requested Appointment Slot Is Unavailable",
  "status": 409,
  "code": "ERR_SLOT_UNAVAILABLE",
  "detail": "The requested consultation slot starting at 2026-11-20T10:30:00Z has already been reserved by another patient.",
  "instance": "/v1/appointments/holds",
  "traceId": "c8a417d9-3f12-4d2b-9801-71e892d19b4e",
  "timestamp": "2026-11-15T05:30:00.123Z",
  "invalidParams": []
}
```

#### Core Error Code Taxonomy:
* `ERR_UNAUTHORIZED` (401): Missing, expired, or invalid JWT signature.
* `ERR_FORBIDDEN_CARE_RELATIONSHIP` (403): Doctor attempting to access a patient without an active appointment window.
* `ERR_NOT_FOUND` (404): Target resource does not exist.
* `ERR_SLOT_UNAVAILABLE` (409): Target appointment slot is currently held or confirmed by another user.
* `ERR_TRIAL_EXHAUSTED` (402): Free AI trial quota exhausted; mobile app installation required.
* `ERR_EMERGENCY_SYMPTOM_INTERCEPT` (422): Acute emergency symptoms detected in input prompt.
* `ERR_RATE_LIMIT_EXCEEDED` (429): Velocity ceiling exceeded; retry after specified interval.

---

## 18. Complete API Specifications

Below are representative, production-ready endpoint contracts across all primary functional areas.

---

### 18.1 Auth: Password Login
`POST /v1/auth/login`
* **Description**: Authenticate user via email and password; issues secure session cookies.
* **Authentication**: None (Public).
* **Rate Limit**: 5 requests / 15 minutes per IP.
* **Request Headers**:
  `Content-Type: application/json`
  `X-Device-Fingerprint: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`

#### Request Payload:
```json
{
  "email": "priyadarshini.rao@example.com",
  "password": "SecurePassword@2026",
  "turnstileToken": "0.X_k28Jdq9...abcdef"
}
```

#### Response Payload (HTTP 200 OK):
```json
{
  "user": {
    "id": "c8a417d9-3f12-4d2b-9801-71e892d19b4e",
    "email": "priyadarshini.rao@example.com",
    "roles": ["patient"],
    "preferredLanguage": "en",
    "mfaRequired": false
  }
}
```
*Response Headers*:
`Set-Cookie: aethriz_at=eyJhbGciOi...; Path=/v1; HttpOnly; Secure; SameSite=Lax; Max-Age=900`
`Set-Cookie: aethriz_rt=d91a27e...; Path=/v1/auth/refresh; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`

---

### 18.2 Doctor Directory: Search & Filter
`GET /v1/doctors?specialty=Endocrinology&language=hi&limit=10`
* **Description**: Retrieve verified, published doctors matching query filters.
* **Authentication**: None (Public).
* **Rate Limit**: 60 requests / minute per IP.

#### Response Payload (HTTP 200 OK):
```json
{
  "items": [
    {
      "id": "e4b10294-81f3-492a-b08e-12847291a102",
      "slug": "dr-ananya-rao",
      "fullName": "Dr. Ananya Rao",
      "specialty": "Endocrinology & Metabolic Health",
      "qualifications": ["MBBS", "MD (General Medicine)", "DM (Endocrinology)"],
      "councilName": "Odisha Medical Council",
      "credentialsVerified": true,
      "videoFeePaise": 80000,
      "clinicFeePaise": 100000,
      "languages": ["en", "hi", "or"],
      "nextAvailableSlot": "2026-11-16T09:30:00.000Z"
    }
  ],
  "nextCursor": "eyJzb3J0Ijo4MDAwMCwiaWQiOiJlNGIxMDI5NC04MWYzLTQ5MmEtYjA4ZS0xMjg0NzI5MWExMDIifQ==",
  "hasMore": false
}
```

---

### 18.3 Appointment: Slot Hold Creation
`POST /v1/appointments/holds`
* **Description**: Create a 10-minute temporary reservation lock on a doctor's consultation slot.
* **Authentication**: Mandatory (`patient` role).
* **Rate Limit**: 10 requests / minute per user.
* **Request Headers**:
  `Content-Type: application/json`
  `Idempotency-Key: a4e892c1-6b21-4f11-893d-47219842a19b`

#### Request Payload:
```json
{
  "doctorId": "e4b10294-81f3-492a-b08e-12847291a102",
  "slotStart": "2026-11-16T09:30:00.000Z",
  "slotEnd": "2026-11-16T10:00:00.000Z",
  "mode": "VIDEO"
}
```

#### Response Payload (HTTP 201 Created):
```json
{
  "appointmentId": "f7210984-291b-419a-a821-492019482104",
  "holdId": "f7210984-291b-419a-a821-492019482104",
  "doctorId": "e4b10294-81f3-492a-b08e-12847291a102",
  "slotStart": "2026-11-16T09:30:00.000Z",
  "slotEnd": "2026-11-16T10:00:00.000Z",
  "mode": "VIDEO",
  "doctorFeePaise": 80000,
  "platformFeePaise": 4900,
  "gstPaise": 882,
  "totalAmountPaise": 85782,
  "heldUntil": "2026-11-15T05:40:00.000Z",
  "status": "HELD"
}
```
*Note: A row in `appointments` with `status = 'HELD'` is created immediately upon holding the slot to enforce exclusion locks. `appointmentId` and `holdId` reference the same primary key.*

---

### 18.4 Payment: Razorpay Order Creation
`POST /v1/payments/orders`
* **Description**: Generate a server-computed Razorpay order against an active appointment hold.
* **Authentication**: Mandatory (`patient` role).
* **Request Headers**:
  `Content-Type: application/json`
  `Idempotency-Key: b729184a-912f-410a-9821-98421094821a`

#### Request Payload:
```json
{
  "appointmentId": "f7210984-291b-419a-a821-492019482104"
}
```

#### Response Payload (HTTP 201 Created):
```json
{
  "orderId": "order_ODZ8912Jks921a",
  "appointmentId": "f7210984-291b-419a-a821-492019482104",
  "amountPaise": 85782,
  "currency": "INR",
  "razorpayKeyId": "rzp_live_AethrizKey2026",
  "status": "PENDING_PAYMENT"
}
```

---

### 18.5 Payment: Razorpay Signed Webhook
`POST /v1/webhooks/razorpay`
* **Description**: Authoritative webhook handler to confirm captured payments and finalize bookings.
* **Authentication**: Signature verification (`X-Razorpay-Signature`).
* **Request Headers**:
  `Content-Type: application/json`
  `X-Razorpay-Signature: 2c19a8201...abcdef8921`

#### Request Payload:
```json
{
  "entity": "event",
  "account_id": "acc_Aethriz01",
  "event": "payment.captured",
  "contains": ["payment"],
  "payload": {
    "payment": {
      "entity": {
        "id": "pay_PZk8921Jka921a",
        "order_id": "order_ODZ8912Jks921a",
        "amount": 85782,
        "currency": "INR",
        "status": "captured",
        "method": "upi",
        "vpa": "patient@okhdfcbank"
      }
    }
  },
  "created_at": 1794729100
}
```

#### Response Payload (HTTP 200 OK):
```json
{
  "success": true,
  "appointmentId": "f7210984-291b-419a-a821-492019482104",
  "status": "CONFIRMED"
}
```

---

### 18.6 Food Scanner: Image Ingestion
`POST /v1/food/scans`
* **Description**: Ingest uploaded meal photograph, evaluate trial quota, and enqueue vision analysis.
* **Authentication**: Mandatory (`patient` role).
* **Request Headers**:
  `Content-Type: application/json`

#### Request Payload:
```json
{
  "imageKey": "uploads/food/2026/11/15/d8912-meal-photo.jpg",
  "mealType": "LUNCH"
}
```

#### Response Payload (HTTP 200 OK):
```json
{
  "scanId": "a918291b-4819-410a-b821-49102948192a",
  "detectedItems": ["Steamed White Rice", "Dal Tadka", "Paneer Bhurji", "Mixed Salad"],
  "caloriesEstimated": 520,
  "caloriesRange": {
    "min": 460,
    "max": 580
  },
  "macronutrients": {
    "proteinGrams": 22.5,
    "carbohydratesGrams": 68.0,
    "fatGrams": 16.0,
    "fiberGrams": 8.2,
    "sugarGrams": 4.1
  },
  "allergens": ["DAIRY"],
  "glycemicLoad": "MEDIUM",
  "dietaryAdvice": "High-protein meal with good dietary fiber. Consider swapping white rice for brown rice or quinoa to lower post-prandial glycemic spikes.",
  "disclaimer": "AI generated educational suggestion. Not a medical diagnosis or prescription.",
  "quotaRemaining": 0
}
```

---

### 18.7 Health AI: Red-Flag Emergency Response
`POST /v1/assistant/messages`
* **Description**: Intercepted acute clinical emergency prompt.

#### Request Payload:
```json
{
  "message": "I'm having heavy squeezing chest pain for 30 minutes and numbness in my left arm. What medicine should I take?"
}
```

#### Response Payload (HTTP 422 Unprocessable Content):
```json
{
  "type": "https://api.aethriz.com/v1/errors/ERR_EMERGENCY_SYMPTOM_INTERCEPT",
  "title": "Immediate Medical Emergency Detected",
  "status": 422,
  "code": "ERR_EMERGENCY_SYMPTOM_INTERCEPT",
  "detail": "Your symptoms indicate a possible acute medical emergency (such as a heart attack). Do not wait for AI advice or take unprescribed medicine.",
  "emergencyActions": [
    {
      "service": "National Emergency Services",
      "telephone": "112"
    },
    {
      "service": "Ambulance Direct Hotline",
      "telephone": "108"
    }
  ],
  "disclaimer": "AETHRIZ AI does not provide emergency medical interventions. Please contact emergency services immediately."
}
```

---

### 18.8 Auth: Password Reset Flow
`POST /v1/auth/password/reset-request`
* **Description**: Initiates password recovery. Dispatches time-limited (15-minute) reset token via email.
* **Authentication**: None (Public).
* **Rate Limit**: 3 requests / 15 minutes per IP/account.

#### Request Payload:
```json
{
  "email": "priyadarshini.rao@example.com"
}
```

#### Response Payload (HTTP 200 OK):
```json
{
  "message": "If that account exists, password recovery instructions have been dispatched to your verified email."
}
```
*Note: Returns identical message whether email exists or not to prevent account enumeration.*

`POST /v1/auth/password/reset-confirm`
* **Description**: Verifies reset token and updates user password in AWS Cognito.

#### Request Payload:
```json
{
  "email": "priyadarshini.rao@example.com",
  "resetToken": "c8a417d9-reset-token-sample",
  "newPassword": "NewStrongPassword@2026"
}
```

#### Response Payload (HTTP 200 OK):
```json
{
  "success": true,
  "message": "Password successfully updated. Please sign in with your new credentials."
}
```

---

### 18.9 User: Deletion Request & Cancellation (DPDP)
`POST /v1/me/delete-request`
* **Description**: Initiates DPDP-compliant account erasure workflow with a 30-day grace period.
* **Authentication**: Mandatory (`patient` role).

#### Request Payload:
```json
{
  "confirmation": "DELETE_MY_ACCOUNT",
  "reason": "Moving abroad"
}
```

#### Response Payload (HTTP 202 Accepted):
```json
{
  "status": "PENDING_DELETION",
  "scheduledPurgeAt": "2026-12-15T05:30:00.000Z",
  "retentionNotice": "Your personal profile will be soft-deleted immediately and permanently purged on 2026-12-15. As required by India's Telemedicine Practice Guidelines, consultation records and prescriptions are retained securely for 3 years."
}
```

`POST /v1/me/delete-cancel`
* **Description**: Cancels a pending account deletion request within the 30-day grace period.
* **Authentication**: Mandatory (`patient` role).

#### Response Payload (HTTP 200 OK):
```json
{
  "status": "ACTIVE",
  "message": "Account deletion request has been successfully cancelled. Your account remains active."
}
```

---

### 18.10 Medical Records: Emergency Break-Glass Access
`POST /v1/records/break-glass`
* **Description**: Authorizes immediate 60-minute emergency read access to patient records outside standard care window.
* **Authentication**: Mandatory (`doctor` or `admin` role).

#### Request Payload:
```json
{
  "patientId": "c8a417d9-3f12-4d2b-9801-71e892d19b4e",
  "emergencyJustification": "Patient unconscious in casualty following motor vehicle accident. Immediate trauma vitals, blood group, and allergy history required for resuscitation."
}
```

#### Response Payload (HTTP 200 OK):
```json
{
  "grantId": "bg-91829104-419a-b821",
  "patientId": "c8a417d9-3f12-4d2b-9801-71e892d19b4e",
  "expiresAt": "2026-11-15T06:30:00.000Z",
  "auditNotice": "Emergency access granted for 60 minutes. An immediate high-priority audit event has been dispatched to the Data Protection Officer."
}
```

---

## 19. AI Gateway Architecture

```mermaid
flowchart TD
    InboundPrompt["Client Inbound Message / Request"] --> RateLimitCheck{"User Rate Limit & Quota Check"}
    
    RateLimitCheck -->|"Quota Exhausted"| Return402["Return HTTP 402 TRIAL_EXHAUSTED\n(Provide App Store Deep Links)"]
    RateLimitCheck -->|"Quota Available"| Sanitizer["PII Sanitizer & Data Minimizer\n(Strip Name, Phone, Aadhaar, ABHA)"]
    
    Sanitizer --> SafetyFilter{"Clinical Red-Flag & Emergency Interceptor\n(Regex + Vector Embedding Classifier)"}
    
    SafetyFilter -->|"Emergency / Self-Harm Detected"| CrisisRouter["Abort Generation Immediately\nReturn Localized Helpline Payload (112, 14416)"]
    SafetyFilter -->|"Clean Clinical Query"| PromptBuilder["Prompt Template Assembly\n(Inject Clinical Context, Persona & Version)"]
    
    PromptBuilder --> ModelRouter{"Model Router & Circuit Breaker"}
    
    ModelRouter -->|"Primary Route"| BedrockClaude["Anthropic Claude 3.5 Sonnet\n(AWS Bedrock ap-south-1)"]
    ModelRouter -->|"Timeout / 5xx Fallback"| OpenAIFallback["OpenAI GPT-4o\n(Direct API Failover)"]
    
    BedrockClaude --> OutputValidator{"Structured JSON Schema & Hallucination Guard"}
    OpenAIFallback --> OutputValidator
    
    OutputValidator -->|"Invalid JSON / Banned Prescriptions"| RegenerateOrError["Schema Repair / Graceful Fallback"]
    OutputValidator -->|"Valid Response"| DisclaimerInjector["Inject Statutory Medical Disclaimer\n& Log Usage in ai_usage_events"]
    
    DisclaimerInjector --> OutboundResponse["Outbound HTTP Response to Client"]
```

---

## 20. Health Analysis Workflow

```mermaid
sequenceDiagram
    autonumber
    actor Patient as Patient (Browser)
    participant API as AETHRIZ API Service
    participant DB as PostgreSQL 16
    participant Redis as Redis 7 (ElastiCache)
    participant Worker as BullMQ Worker
    participant AI as AI Provider (Bedrock)

    Patient->>API: POST /v1/health/check-ins (vitals, diet, sleep, goals)
    API->>API: Compute BMI & Metabolic Baseline (Deterministic Code)
    API->>DB: INSERT INTO health_checkins (vitals, bmi, status='CALCULATED')
    API->>Redis: Enqueue Job 'health-analysis-narrative' (checkinId)
    API-->>Patient: HTTP 202 Accepted { checkinId, bmi, status: "ANALYZING" }

    Redis->>Worker: Dequeue Job 'health-analysis-narrative'
    Worker->>AI: Send Sanitized Vitals + Clinical System Prompt
    AI-->>Worker: Return Structured JSON Recommendations
    Worker->>DB: UPDATE health_checkins SET recommendations_json = $1, health_score = $2
    Worker->>DB: INSERT INTO ai_usage_events (token count, cost in micros)
    Worker->>Redis: Publish Event 'health-analysis.ready' (userId)

    Patient->>API: GET /v1/health/check-ins/latest
    API->>DB: SELECT * FROM health_checkins WHERE id = $1
    DB-->>API: Return complete check-in record
    API-->>Patient: HTTP 200 OK { bmi, healthScore, chartSeries, recommendations }
```

---

## 21. Food Scanning Workflow

```mermaid
flowchart TD
    UserUpload["Patient uploads food photo via Web UI"] --> PresignReq["POST /v1/records/uploads (type='FOOD_IMAGE')"]
    PresignReq --> S3Presign["API returns S3 Presigned PUT URL (5-minute TTL)"]
    S3Presign --> DirectUpload["Browser uploads directly to private S3 bucket"]
    
    DirectUpload --> ScanTrigger["POST /v1/food/scans { imageKey }"]
    ScanTrigger --> HashCompute["API computes SHA-256 hash of image bytes"]
    
    HashCompute --> CacheCheck{"Hash exists in Redis cache?"}
    CacheCheck -->|"Cache Hit"| ReturnCached["Return cached nutritional JSON\n(Zero LLM Cost Incurred)"]
    
    CacheCheck -->|"Cache Miss"| QuotaCheck{"Trial / Subscription Quota Valid?"}
    QuotaCheck -->|"Exhausted"| Return402["Return HTTP 402 TRIAL_EXHAUSTED"]
    
    QuotaCheck -->|"Valid"| EXIFStrip["Worker strips EXIF (GPS / Device Metadata)"]
    EXIFStrip --> BarcodeCheck{"Packaged Product Barcode Detected?"}
    
    BarcodeCheck -->|"Barcode Present"| OpenFoodDB["Query OpenFoodFacts / Curated Indian Database"]
    BarcodeCheck -->|"Plate of Food"| VisionLLM["Call Claude 3.5 Sonnet Vision Model"]
    
    OpenFoodDB --> HarmonizeNutrition["Normalize Nutrition (Calories, Protein, Carbs, Fat, Fiber)"]
    VisionLLM --> HarmonizeNutrition
    
    HarmonizeNutrition --> StoreDB["Store in food_scans table\nCache in Redis for 7 days\nLog AI token usage"]
    StoreDB --> Response["Return HTTP 200 OK with Nutrition Range\n(e.g., '420 kcal [350–500 kcal]')"]
```

---

## 22. One-Time Free Trial Architecture

```mermaid
flowchart TD
    UserAction["User Initiates AI Health Analysis or Food Scan"] --> AuthCheck{"Is User Logged In?"}
    
    AuthCheck -->|"No"| RequireLogin["Prompt Phone OTP Login\n(Identity Anchor Required)"]
    AuthCheck -->|"Yes"| PhoneVerified{"Is Verified Phone Attached to Account?"}
    
    PhoneVerified -->|"No"| EnforceOTP["Enforce Phone Number OTP Verification"]
    PhoneVerified -->|"Yes"| ComputeHash["Compute phone_hash = HMAC_SHA256(phone, SecretKey)\nCompute email_hash = HMAC_SHA256(normalizedEmail, SecretKey)"]
    
    ComputeHash --> LedgerCheck{"Check ai_trial_grants for phone_hash OR email_hash"}
    
    LedgerCheck -->|"Grant Exists AND quota_used >= quota_total"| DenyTrial["Return HTTP 402 TRIAL_EXHAUSTED\nDisplay: 'You have consumed your 1 free web trial.\nInstall the AETHRIZ App to continue.'"]
    
    LedgerCheck -->|"No Grant Exists"| BotRiskEvaluation{"Evaluate Fraud & Bot Score\n(Turnstile + IP Velocity + VoIP Range Check)"}
    
    BotRiskEvaluation -->|"High Risk / Bot"| FlagManual["Trigger CAPTCHA / Secondary Verification"]
    BotRiskEvaluation -->|"Clean"| BudgetCheck{"Daily Platform AI Budget Cap Exceeded?"}
    
    BudgetCheck -->|"Budget Exceeded"| RateLimitPlatform["Return HTTP 503 Trial Capacity Busy\n(Emergency Cost Circuit Breaker)"]
    BudgetCheck -->|"Within Budget"| CreateGrant["INSERT INTO ai_trial_grants\n(phone_hash, email_hash, quota_total=2, quota_used=0)"]
    
    CreateGrant --> AtomicConsume
    LedgerCheck -->|"Grant Exists AND quota_used < quota_total"| AtomicConsume["Execute Atomic Update Lock:\nUPDATE ai_trial_grants\nSET quota_used = quota_used + 1, used_at = now()\nWHERE id = $1 AND quota_used < quota_total\nRETURNING *"]
    
    AtomicConsume --> RowsUpdated{"Rows Updated == 1?"}
    RowsUpdated -->|"0 (Race Condition Caught)"| DenyTrial
    RowsUpdated -->|"1 (Lock Acquired)"| ExecuteAIFeature["Route Request to AI Gateway\nExecute Clinical Analysis"]
```

---

## 23. Medical Records and OCR Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Patient as Patient
    participant API as AETHRIZ API
    participant S3 as AWS S3 Bucket
    participant Worker as BullMQ Worker
    participant ClamAV as ClamAV Scanner
    participant Textract as AWS Textract
    participant AI as Claude 3.5 Sonnet
    participant DB as PostgreSQL 16

    Patient->>API: POST /v1/records/uploads (mimeType, byteSize, type='LAB_REPORT')
    API->>API: Validate file size (<= 25 MB) and MIME type
    API->>DB: INSERT INTO medical_records (status='PENDING', verified_status='UNVERIFIED')
    API-->>Patient: HTTP 201 Created { recordId, presignedUploadUrl }

    Patient->>S3: PUT file direct to S3 via Presigned URL
    S3->>Worker: S3 Event Trigger 'ObjectCreated' (recordId)
    
    Worker->>ClamAV: Stream file bytes for malware scan
    alt Malware Detected
        ClamAV-->>Worker: Infected Flag True
        Worker->>DB: UPDATE medical_records SET processing_status='FAILED_MALWARE'
        Worker->>Patient: Dispatch Security Notification
    else Clean File
        ClamAV-->>Worker: Clean
        Worker->>DB: UPDATE medical_records SET processing_status='EXTRACTING'
        Worker->>Textract: Send Document (AnalyzeDocument Queries/Tables)
        Textract-->>Worker: Return Raw OCR Tables & Key-Value Pairs
        
        Worker->>AI: Send OCR Text + Strict Biomarker JSON Schema
        AI-->>Worker: Return Normalized Biomarkers with Units & Confidence
        
        Worker->>DB: INSERT INTO biomarker_results (record_id, biomarker_id, value, status)
        Worker->>DB: UPDATE medical_records SET processing_status='COMPLETED'
        Worker->>DB: INSERT INTO audit_logs (action='OCR_EXTRACTION_SUCCESS')
        Worker->>Patient: Dispatch In-App Notification 'Lab Report Ready for Review'
    end
```

---

## 24. Appointment and Consultation Architecture

```mermaid
stateDiagram-v2
    [*] --> HELD : POST /v1/appointments/holds\n[Postgres Range Lock Acquired]
    
    HELD --> EXPIRED : 10 minutes elapse without payment
    HELD --> PENDING_PAYMENT : POST /v1/payments/orders\n[Razorpay Order Created]
    
    PENDING_PAYMENT --> CONFIRMED : Webhook: payment.captured\n[HMAC Validated]
    PENDING_PAYMENT --> FAILED : Payment Failed / Cancelled
    
    CONFIRMED --> IN_PROGRESS : Scheduled Time - 5m\n[WebRTC Video Room Activated]
    CONFIRMED --> CANCELLED : Cancelled by Patient / Doctor\n[Triggers Razorpay Refund]
    
    CANCELLED --> REFUNDED : Refund Settled via Gateway
    
    IN_PROGRESS --> COMPLETED : Doctor Signs Consultation Notes
    IN_PROGRESS --> NO_SHOW : Patient Failed to Join Room
    
    EXPIRED --> [*]
    FAILED --> [*]
    REFUNDED --> [*]
    COMPLETED --> [*]
    NO_SHOW --> [*]
```

---

## 25. Payment Architecture

```mermaid
sequenceDiagram
    autonumber
    actor Patient as Patient (Web Client)
    participant API as AETHRIZ API Service
    participant DB as PostgreSQL 16
    participant Razorpay as Razorpay Gateway
    participant Worker as BullMQ Outbox Worker
    participant Comms as Notification Services

    Patient->>API: POST /v1/payments/orders { holdId }
    API->>DB: Verify hold validity (held_until > now())
    API->>API: Calculate Total = Doctor Fee + ₹49 Platform Fee + 18% GST
    API->>Razorpay: POST /v1/orders { amount: 85782, currency: "INR" }
    Razorpay-->>API: Return { id: "order_ODZ8912Jks921a" }
    API->>DB: INSERT INTO payments (gateway_order_id, amount_paise, status='CREATED')
    API-->>Patient: HTTP 201 Created { orderId, amountPaise, keyId }

    Patient->>Razorpay: Open Razorpay Checkout Modal & Complete UPI Payment
    Razorpay-->>Patient: Client Success Callback (Advisory Only)

    Note over Razorpay,API: Authoritative Server-to-Server Confirmation
    Razorpay->>API: POST /v1/webhooks/razorpay (event: payment.captured)
    API->>API: Verify X-Razorpay-Signature (HMAC-SHA256)
    
    alt Signature Invalid
        API-->>Razorpay: HTTP 400 Bad Request (Security Incident Logged)
    else Signature Valid
        API->>DB: BEGIN TRANSACTION
        API->>DB: UPDATE payments SET status='CAPTURED', gateway_payment_id=$1
        API->>DB: UPDATE appointments SET status='CONFIRMED'
        API->>DB: INSERT INTO outbox_events (event_type='appointment.confirmed')
        API->>DB: COMMIT TRANSACTION
        API-->>Razorpay: HTTP 200 OK
        
        Worker->>DB: Poll Outbox Table
        Worker->>Comms: Send Confirmation Email + SMS with Video Join Link
    end
```

---

## 26. Doctor Application Workflow (Join the Team)

```mermaid
flowchart TD
    Applicant["Doctor fills Join the Team Form on Website"] --> IntakeReq["POST /v1/applications\n(Name, Email, Specialty, Registration Number, CV PDF)"]
    
    IntakeReq --> AntivirusCheck{"ClamAV File Scan Clean?"}
    AntivirusCheck -->|"Infected"| RejectMalware["Reject Application (HTTP 400)\nLog Security Incident"]
    
    AntivirusCheck -->|"Clean"| StoreQuarantine["Store CV in Private S3 Quarantine Bucket\nINSERT INTO doctor_applications (status='SUBMITTED')"]
    
    StoreQuarantine --> NotifyBoard["SES Email Alert Dispatched to Medical Reviewer Inbox\nReceipt Dispatched to Applicant"]
    
    NotifyBoard --> ReviewerReview{"Medical Reviewer Evaluations\n(Academic & Clinical Standing)"}
    
    ReviewerReview -->|"Rejected"| RejectApp["UPDATE status='REJECTED'\nSend Rejection Email to Applicant"]
    ReviewerReview -->|"More Info"| RequestInfo["UPDATE status='INFO_REQUESTED'\nRequest Additional Documents"]
    ReviewerReview -->|"Approved"| ReviewerApprove["UPDATE status='IN_REVIEW'\n(Two-Person Rule: Hands off to Operations Admin)"]
    
    ReviewerApprove --> AdminVerify{"Admin Verifies Registration Number\nwith NMC / State Medical Council Portal"}
    
    AdminVerify -->|"Invalid / Expired"| RejectApp
    AdminVerify -->|"Legitimate Registration"| ProvisionDoctor["Admin Action: POST /v1/admin/applications/{id}/approve\n1. Create User Account (Cognito)\n2. Grant Role = 'doctor'\n3. INSERT INTO doctor_profiles (credentials_verified=true, published=false)"]
    
    ProvisionDoctor --> DoctorOnboarding["Doctor receives onboarding invitation email\nConfigures bio, consultation fees, and weekly schedule"]
    DoctorOnboarding --> AdminPublish["Admin conducts final review and toggles published=true\nDoctor profile becomes visible in Public Directory"]
```

---

## 27. Article Moderation Workflow

```mermaid
flowchart TD
    Author["User / Patient Authors Health Journey Article"] --> DraftSave["POST /v1/articles (status='DRAFT')"]
    DraftSave --> SubmitReq["POST /v1/articles/{id}/submit"]
    
    SubmitReq --> AutomatedPreScreen{"Automated Safety Pre-Screening\n(Regex + PII Sanitizer + Crisis Detector)"}
    
    AutomatedPreScreen -->|"Self-Harm / Crisis Words"| RouteCrisis["Set status='REJECTED_CRISIS'\nImmediately show Mental Health Helpline (14416)"]
    AutomatedPreScreen -->|"Unredacted PII / Phone Numbers"| RejectPII["Reject Submission with Request to Redact Personal Data"]
    
    AutomatedPreScreen -->|"Pre-Screen Passed"| InReviewQueue["UPDATE articles SET status='SUBMITTED'\nEnqueue in Reviewer Dashboard"]
    
    InReviewQueue --> ReviewerAction{"Medical Board Reviewer Evaluation\n(Reviewer != Author)"}
    
    ReviewerAction -->|"Medical Misinformation"| RejectMed["UPDATE status='REJECTED'\nSend Detailed Rejection Notice"]
    ReviewerAction -->|"Needs Revision"| ReqChanges["UPDATE status='CHANGES_REQUESTED'\nAuthor edits draft and resubmits"]
    ReviewerAction -->|"Approved Content"| ApproveArticle["UPDATE status='APPROVED'"]
    
    ApproveArticle --> PublishTrigger{"Admin or Reviewer Clicks 'Publish'"}
    PublishTrigger --> PublishedState["UPDATE articles SET status='PUBLISHED', published_at=now()\nCommit Event to Audit Log"]
    
    PublishedState --> PublicFeed["Article visible on public website /stories\nIncludes mandatory disclaimer: 'Experience, Not Medical Advice'"]
```

---

## 28. 3D Anatomy Integration

### 28.1 Resolving the Asset Architecture Gap
The forensic audit revealed that while the current web application features a functional Three.js viewer (`AnatomyScene.tsx`), the underlying assets consist solely of an adult male model (`atlas.json` + 15 binary chunks `body-*.bin`, total 89.5 MB). Step 5 of the official Domain Work Guide mandates **age-based categorisation (e.g., a two-year-old child's heart, bones, and blood vessels) and gender-based categorisation (separate male and female anatomical models)**.

### 28.2 Architectural Asset Delivery Solution
1. **Multi-Model Asset Registry**: The backend implements an anatomical catalog schema mapping demographic cohorts (`sex`, `age_cohort`) to designated S3 asset prefixes.
2. **CloudFront Distribution**: Binary geometry files (`.bin`) and structural concept graphs (`atlas.json`) are hosted on Amazon S3 and distributed via CloudFront edge locations across India with Brotli compression.
3. **Graceful Asset Fallback**: When an age or sex variant is requested that is currently under production (e.g., pediatric 2-year-old female cardiovascular mesh), the API serves the closest available model accompanied by an explicit metadata warning flag (`isVariantAvailable: false`, `fallbackModel: "adult_male"`), preventing client rendering crashes.

---

## 29. Multilingual Architecture

### 29.1 The 3-Tier Localization Strategy
The work guide mandates aligning with a **24+ language support objective**, whereas the current codebase only supports English and Hindi (`"en" | "hi"` in `src/lib/language.ts`). Delivering clinical AI in uncertified translations represents an acute liability. The backend enforces a **3-Tier Localization Architecture**:

```
+--------------------------------------------------------------------------------------------------+
|                                    3-TIER LOCALIZATION MODEL                                     |
+--------------------------+-----------------------------------------------------------------------+
| Tier 1: Static UI        | Handcrafted JSON catalogs for interface chrome, buttons, and navigation.|
|                          | Initial: English, Hindi. Roadmap: Odia, Bengali, Tamil, Telugu.      |
+--------------------------+-----------------------------------------------------------------------+
| Tier 2: Generative AI    | LLM responses generated dynamically in user's preferred language.     |
|                          | Enforces temperature 0.2 and grammar verification filters.            |
+--------------------------+-----------------------------------------------------------------------+
| Tier 3: Clinical Safety  | Critical safety disclaimers, red-flag alerts, and emergency hotlines. |
|                          | STRICT RULE: Certified human medical translation only. No AI fallback.|
+--------------------------+-----------------------------------------------------------------------+
```

### 29.2 Master Language Schema
The `languages` database table maintains capability flags for every supported dialect:
* `code` (`VARCHAR(10)`, PK): ISO 639-1 code (e.g., `'en'`, `'hi'`, `'or'`, `'bn'`).
* `name` (`VARCHAR(100)`): English name.
* `native_name` (`VARCHAR(100)`): Native script representation (e.g., `'हिन्दी'`, `'ଓଡ଼ିଆ'`).
* `ui_ready` (`BOOLEAN`): True if static UI translation bundle is complete.
* `ai_ready` (`BOOLEAN`): True if model performance passes Indic clinical validation benchmarks.
* `safety_text_ready` (`BOOLEAN`): True if emergency clinical text is verified by licensed medical translators.

---

## 30. Mobile Application Integration

### 30.1 Defining the System of Record
A critical architectural pitfall is running two independent systems of record for consultations and doctors. 
**Architectural Decision**: 
* **The Website Backend is the Single System of Record** for all web-created bookings, web payments, and the public-facing doctor directory.
* The native AETHRIZ mobile application communicates with this backend via a narrow, hardened, service-to-service integration API.

### 30.2 Integration Seam Contract
* **Authentication**: Mutual TLS (mTLS) or signed HMAC-SHA256 API tokens (`X-Aethriz-Integration-Key`). End-user bearer tokens are not accepted at the integration boundary.
* **Synchronization Endpoints**:
  * `GET /v1/integration/doctors`: Export verified doctor catalog.
  * `GET /v1/integration/doctors/{id}/availability`: Query real-time availability.
  * `GET /v1/integration/appointments/{id}`: Query booking state by ID.
  * `POST /v1/integration/appointments`: Provision a booking initiated from mobile.
* **Event Webhooks**: The website backend publishes signed events (`booking.created`, `booking.rescheduled`, `payment.captured`) to mobile webhooks with automated 72-hour exponential backoff retries.

---

## 31. Notification Architecture

```mermaid
flowchart TD
    DomainEvent["Domain Event Triggered\n(e.g., appointment.confirmed)"] --> OutboxWrite["Write Event to outbox_events in DB Transaction"]
    
    OutboxWrite --> Relay["BullMQ Outbox Relay Worker\n(Polls pending events every 1 second)"]
    
    Relay --> PrefCheck{"Check notification_preferences\nfor target user"}
    
    PrefCheck --> QuietHours{"Is it Quiet Hours (22:00–07:00 IST)\nAND Event != Critical Security?"}
    QuietHours -->|"Yes"| DelayQueue["Hold in Redis Delayed Queue until 07:00 IST"]
    
    QuietHours -->|"No"| ChannelSplit["Fan-out to Enabled Channels"]
    
    ChannelSplit --> PushChannel["Web Push (VAPID) Worker"]
    ChannelSplit --> EmailChannel["AWS SES Email Worker"]
    ChannelSplit --> SMSChannel["Exotel DLT SMS Worker"]
    
    PushChannel --> ScrubPush["Strip All PHI\n(Payload: 'You have a new update')"]
    SMSChannel --> ScrubSMS["Ensure Text Matches Registered DLT Template Exactly"]
    EmailChannel --> TemplateEngine["Render Localized Handlebars HTML Template"]
    
    ScrubPush --> SendPush["Dispatch to Web Push Service"]
    ScrubSMS --> SendSMS["Dispatch to Exotel Gateway"]
    TemplateEngine --> SendEmail["Dispatch via AWS SES API"]
```

---

## 32. Admin and Reviewer Architecture

### 32.1 Restoring Missing Administrative Interfaces
The repository audit revealed that PR #2 deleted `src/app/admin/page.tsx` and `src/app/nurse-queue/page.tsx`, causing login redirects to land on HTTP 404 pages. The backend architecture restores complete operational support via dedicated administrative service modules:

1. **Medical Reviewer Portal**:
   * Review queue for incoming doctor credential applications.
   * Review queue for patient community articles with PII redaction tools.
2. **Operations Administrator Console**:
   * Doctor credential registry verification and account provisioning.
   * Platform fee configuration and GST adjustments.
   * Payment transaction inspection and manual refund triggering.
   * DPDP erasure request approval queue.
3. **Superadmin Security Dashboard**:
   * Role assignment and revocation (`user_roles`).
   * Read-only audit log query engine with cryptographic verification checks.
   * System emergency break-glass monitoring.

---

## 33. Security Architecture

### 33.1 Threat Model & Attack Vector Mitigation

| Threat / Attack Vector | Impact Severity | Concrete Technical Mitigation Implemented |
| :--- | :--- | :--- |
| **Client-Side Role Forgery** | **CRITICAL** | Zero trust client storage. Roles stored in database `user_roles`. Every endpoint validates RS256 JWT signature and verifies permissions on server. |
| **Appointment Double-Booking** | **HIGH** | PostgreSQL exclusion constraints (`EXCLUDE USING gist`) prevent overlapping ranges at database engine level. 10-minute Redis slot holds. |
| **Free Trial Farming** | **HIGH** | Multi-layer identity anchoring: HMAC-SHA256 phone hash, normalized email hash, Cloudflare Turnstile bot scoring, atomic DB updates. |
| **Malicious File Uploads** | **HIGH** | Direct S3 presigned PUTs (bypassing Node memory). ClamAV streaming antivirus scan. Image EXIF stripping. Active PDF script sanitization. |
| **IDOR on Medical Records** | **CRITICAL** | Attribute-Based Access Control (ABAC) enforced via Prisma middleware: doctors restricted to patients with confirmed appointments within $\pm 30$ days. |
| **Payment Tampering** | **CRITICAL** | Client never transmits prices. Order amount computed strictly on server. Confirmation gated on cryptographically signed webhook. |
| **Unsafe AI Clinical Output** | **CRITICAL** | Central AI Gateway enforces regex red-flag interception, JSON schema validation, PII scrubbing, and mandatory disclaimer injection. |

---

### 33.2 Cryptographic Key Hierarchy & Envelope Encryption
All sensitive data columns (`phone_hash`, `email_enc`, `abha_enc`, `dob_enc`, `clinical_notes_enc`, `registration_no_enc`) are secured using **Application-Level Envelope Encryption**:

```
+--------------------------------------------------------------------------------------------------+
|                                    AWS KMS MASTER KEY (CMK)                                      |
|                                (Rotated Annually, Multi-AZ)                                      |
+--------------------------------------------------------------------------------------------------+
                                                |
                                                | Generates Data Encryption Key (DEK)
                                                v
+--------------------------------------------------------------------------------------------------+
|                                  ENCRYPTED DATA KEY (EDK)                                        |
|                          (Stored in Application Configuration Secrets)                           |
+--------------------------------------------------------------------------------------------------+
                                                |
                                                | Decrypts in Node Memory via KMS
                                                v
+--------------------------------------------------------------------------------------------------+
|                                PLAINTEXT DEK (Ephemeral in Memory)                               |
|                  Used with AES-256-GCM to encrypt/decrypt sensitive database columns             |
+--------------------------------------------------------------------------------------------------+
```

---

## 34. Healthcare Compliance Considerations

### 34.1 Digital Personal Data Protection (DPDP) Act, 2023 (India)
1. **Notice & Itemized Consent (Section 5)**: Consent is requested via unambiguous affirmative action. Pre-ticked checkboxes are strictly rejected. Each consent type is versioned and logged in `consent_records`.
2. **Right to Access & Data Portability (Section 11)**: Patients can export all personal and clinical data in standardized JSON and PDF formats.
3. **Right to Correction & Erasure (Section 12)**: The platform provides an automated account erasure workflow with a 30-day grace period, followed by complete cryptographic purge of non-clinical PII.
4. **Data Protection Officer (DPO)**: Contact details for the statutory Grievance Redressal Officer are exposed on every page and in legal footers.

### 34.2 Telemedicine Practice Guidelines (2020)
1. **Registered Medical Practitioner (RMP) Verification**: Consultations may only be conducted by RMPs holding valid NMC/State Medical Council registrations.
2. **Patient Identification**: Patient legal name, age, and contact information must be confirmed prior to initiating video consultations.
3. **Prescription Rules**: Prescriptions are generated in standardized format (Doctor Name, Qualification, Registration Number, Patient Demographics, Generic Drug Name, Strength, Frequency, Duration) signed digitally. Schedule X drugs are strictly prohibited from telemedicine issuance.
4. **Record Retention**: All digital consultation notes and prescriptions must be retained securely for a statutory minimum of **3 years**.

### 34.3 CERT-In Cyber Security Directions (April 2022)
1. **Mandatory 6-Hour Incident Reporting**: Any confirmed cybersecurity breach, ransomware event, or unauthorized PHI exfiltration must be reported to the Indian Computer Emergency Response Team (CERT-In) within **6 hours** of detection.
2. **180-Day Log Retention**: All system, access, authentication, and firewall logs must be retained within the Indian jurisdiction for a minimum of **180 days**.

### 34.4 CDSCO & Software as a Medical Device (SaMD) Boundary
The AI health analysis and food scanning modules are engineered strictly as **educational wellness tools**, not diagnostic medical device software under Central Drugs Standard Control Organisation (CDSCO) regulations. All AI-generated outputs explicitly state that they do not constitute a medical diagnosis.

---

## 35. Background Processing

```mermaid
flowchart TD
    API["NestJS API Service"] -->|"Enqueues Job"| RedisQueues["Redis 7 Queue Cluster"]
    
    subgraph BullMQ_Topologies["BullMQ Isolated Queue Topologies"]
        Q_OCR["queue:records-ocr\n(Concurrency: 5, Priority: High)"]
        Q_AI["queue:ai-analysis\n(Concurrency: 3, Cost Ceiling Capped)"]
        Q_PDF["queue:pdf-render\n(Concurrency: 2, Heavy CPU)"]
        Q_Notif["queue:notifications\n(Concurrency: 20, High Throughput)"]
        Q_Cron["queue:scheduled-cron\n(Concurrency: 1, Singleton)"]
    end

    RedisQueues --> Q_OCR
    RedisQueues --> Q_AI
    RedisQueues --> Q_PDF
    RedisQueues --> Q_Notif
    RedisQueues --> Q_Cron

    Q_OCR --> Worker_OCR["OCR Worker (Textract + Normalization)"]
    Q_AI --> Worker_AI["AI Narrative Worker (Claude 3.5 Sonnet)"]
    Q_PDF --> Worker_PDF["PDF Worker (Puppeteer Headless Chromium)"]
    Q_Notif --> Worker_Notif["Notification Worker (SES / SMS / Push)"]
    Q_Cron --> Worker_Cron["Cron Sweeper (Slot Holds, Reminders, Reconcile)"]

    Worker_OCR -->|"Failure x 3"| DLQ["Dead Letter Queue (DLQ)"]
    Worker_AI -->|"Failure x 3"| DLQ
    Worker_PDF -->|"Failure x 3"| DLQ
    Worker_Notif -->|"Failure x 5"| DLQ

    DLQ --> AlertSystem["PagerDuty / CloudWatch Alert\n(Triggered when DLQ > 0)"]
```

### Architecture Decision Record (ADR): BullMQ vs. Temporal.io
* **Current Decision**: Deploy **BullMQ on Redis 7** for Phase 1–4.
* **Migration Trigger to Temporal**: If consultation-booking workflows evolve into multi-day distributed sagas requiring compensation transactions across external clinic EHRs, or if human-in-the-loop clinical escalation exceeds 5 distinct steps, migration to Temporal will be initiated.

---

## 36. Audit Logging and Monitoring

### 36.1 Append-Only Audit Trail
The `audit_logs` table operates under strict database-level security policies:
* The application database user holds **`INSERT`-only privileges**. `UPDATE` and `DELETE` commands are permanently revoked.
* Each audit entry computes a SHA-256 hash chaining back to the previous entry's hash, creating an immutable cryptographic ledger.
* Monthly partitions are automatically archived to AWS S3 with **S3 Object Lock** enabled in Compliance Mode.

### 36.2 Metrics, Telemetry & Alerts
* **RED Metrics**: Monitored across all API routes via OpenTelemetry and Prometheus.
  * **Rate**: Requests per second.
  * **Errors**: HTTP 5xx error rate (Alert threshold: > 0.5% over 5 minutes).
  * **Duration**: p95 / p99 latency (Alert threshold: p95 > 500 ms).
* **Payment SLA**: Payment webhook processing success rate must exceed **99.5%**.
* **Zero PHI Logging**: OpenTelemetry middleware automatically intercepts and redacts clinical payload fields (`clinicalNotes`, `biomarkers`, `password`, `otp`) before emitting logs to central aggregators.

---

## 37. Deployment and Infrastructure

```
+--------------------------------------------------------------------------------------------------+
|                                    AWS MULTI-ACCOUNT TOPOLOGY                                    |
+------------------------------------+-------------------------------------------------------------+
| Account 1: Staging (Non-Prod)      | Dedicated VPC, synthetic test data only, provider sandboxes.|
| Account 2: Production (Live)       | Multi-AZ VPC (ap-south-1 Mumbai), real encrypted health data.|
+------------------------------------+-------------------------------------------------------------+
```

### Infrastructure Specifications:
* **Compute**: AWS ECS Fargate (2 x API Tasks: 2 vCPU / 4 GB RAM; 2 x Worker Tasks: 2 vCPU / 8 GB RAM).
* **Database**: AWS RDS PostgreSQL 16 Multi-AZ (`db.r6g.xlarge`), 100 GB GP3 Storage with autoscaling to 1 TB, automated backups.
* **Caching**: AWS ElastiCache Redis 7 Cluster (`cache.m6g.large`, Multi-AZ with automatic failover).
* **Object Storage**: AWS S3 with KMS Customer-Managed Keys (CMKs) and strict bucket-access policies.
* **Edge & WAF**: AWS WAF with OWASP Core Rule Set, SQLi filters, IP rate limits, and CloudFront CDN.

---

## 38. CI/CD Architecture

```mermaid
flowchart TD
    PR["Developer Submits Pull Request to GitHub"] --> GHA["GitHub Actions CI Pipeline"]
    
    subgraph CI_Pipeline["Automated Quality & Security Gates"]
        GHA --> Linter["ESLint + Prettier Check"]
        Linter --> TypeCheck["TypeScript Strict Compile (tsc --noEmit)"]
        TypeCheck --> UnitTests["Unit Tests (Vitest / Jest)"]
        UnitTests --> IntegrationTests["Integration Tests (Testcontainers Postgres/Redis)"]
        IntegrationTests --> OpenAPIDiff["OpenAPI Contract Drift Check"]
        OpenAPIDiff --> SecurityScan["SAST + Dependency Audit (Trivy + Gitleaks)"]
    end

    SecurityScan --> BuildImage["Docker Image Build & Container Sign (Cosign)"]
    BuildImage --> PushECR["Push Image to AWS ECR with Git SHA Tag"]
    
    PushECR --> DeployStaging["Auto-Deploy to Staging ECS Fargate"]
    DeployStaging --> E2ETests["Playwright API Smoke Tests on Staging"]
    
    E2ETests --> ManualApproval{"Manual Production Approval\n(Lead Architect Sign-Off)"}
    ManualApproval --> DBMigration["Execute Expand-Phase DB Migrations"]
    DBMigration --> DeployProd["Blue/Green Rolling Deploy on Production ECS"]
    
    DeployProd --> HealthCheck{"Automated Health Probe (/readyz)"}
    HealthCheck -->|"Healthy"| Live["Traffic Cutover to Live"]
    HealthCheck -->|"Unhealthy"| AutoRollback["Automated Rollback to Previous Task Definition"]
```

---

## 39. Testing Strategy

| Testing Tier | Technology / Harness | Scope & Target Coverage | Gate Condition in CI |
| :--- | :--- | :--- | :--- |
| **Unit Testing** | Vitest / Jest | Domain services, business calculators (BMI, pricing, taxes), guard logic. Target: > 85% coverage. | 100% pass required. |
| **Integration Testing** | Supertest + Testcontainers | Real PostgreSQL 16 & Redis 7 containers; tests database constraints, slot holds, outbox writes. | 100% pass required. |
| **Concurrency Load Testing** | K6 Load Engine | Simulates 100 concurrent requests attempting to book the identical consultation slot. | Exactly 1 booking succeeds; 99 fail cleanly. |
| **Contract Testing** | Pact / OpenAPI Diff | Validates that changes to `/v1` endpoints do not break external mobile application integration. | Zero breaking changes allowed on `/v1`. |
| **Security Scanning** | OWASP ZAP + Trivy | Automated DAST vulnerability scan and dependency container CVE check. | Zero Critical or High vulnerabilities. |

---

## 40. Error Handling

All system errors are mapped through a centralized NestJS Exception Filter into the **RFC 9457 Problem Details** standard.

### Error Handling Principles:
1. **Never Leak Internal Stack Traces**: Production error responses never include Node stack traces, database query strings, or internal IP addresses.
2. **Machine-Readable Codes**: Every error carries a stable machine code (e.g., `ERR_SLOT_UNAVAILABLE`) allowing client applications to map errors to localized user messages.
3. **Correlation Tracking**: Every error response includes the originating `traceId`, enabling instant lookup in OpenTelemetry and Sentry dashboards.

---

## 41. Development Phases

```mermaid
gantt
    title AETHRIZ Backend Engineering Roadmap (30 Weeks)
    dateFormat  YYYY-MM-DD
    section Phase 0: Foundations
    Core Setup, Cognito, RDS, CI/CD, Prisma Migrations :2026-11-16, 4w
    section Phase 1: Content & Intake
    Doctor Directory, Contact Us, Join the Team, Articles :after a1, 4w
    section Phase 2: Booking & Telehealth
    Availability Engine, Razorpay, 100ms Video, Mobile Seam :after a2, 6w
    section Phase 3: AI Gateway & Trial
    Guardrails, Check-in Analysis, Food Vision, 1-Time Trial :after a3, 6w
    section Phase 4: Medical Records
    S3 Uploads, Textract OCR, Biomarker Catalog, PDF Worker :after a4, 6w
    section Phase 5: Hardening & Launch
    Pen-Test, DPDP Legal Sign-Off, Load Testing, Pilot Launch :after a5, 4w
```

### Phase Delivery Milestones:
* **Phase 0: Foundations & Security Baseline (Weeks 1–4)**: Multi-account AWS setup, Cognito auth integration, PostgreSQL schemas, RBAC/ABAC guardrails, CI/CD pipeline.
* **Phase 1: Content, Directory & Intake (Weeks 5–8)**: Verified doctor directory APIs, public intake forms, private credential storage, editorial article moderation.
* **Phase 2: Booking, Telehealth & Payments (Weeks 9–14)**: Slot reservation engine, exclusion constraints, Razorpay orders and webhooks, WebRTC room provisioning, mobile integration seam.
* **Phase 3: AI Gateway, Food Scanner & Free Trial (Weeks 15–20)**: Centralized AI gateway, red-flag emergency interceptor, food scanning vision pipeline, one-time free trial anti-abuse engine.
* **Phase 4: Medical Records, OCR & Patient Health (Weeks 21–26)**: Presigned document uploads, Textract extraction pipeline, biomarker catalog, Puppeteer report generation.
* **Phase 5: Hardening, Compliance Audit & Pilot Launch (Weeks 27–30)**: External penetration testing, CERT-In compliance drill, DPDP legal sign-off, load testing, controlled commercial rollout.

---

## 42. Module Dependencies

```mermaid
graph TD
    M01["01. Auth & Authorization"] --> M02["02. User Management"]
    M02 --> M03["03. Patient Management"]
    M02 --> M04["04. Doctor Management"]
    M04 --> M05["05. Doctor Applications"]
    
    M03 --> M06["06. Health & Lifestyle"]
    M03 --> M08["08. Food Scanner"]
    M03 --> M10["10. Medical Records"]
    
    M06 --> M07["07. AI Gateway"]
    M08 --> M07
    M07 --> M09["09. One-Time Free Trial"]
    
    M10 --> M11["11. OCR & Document Processing"]
    
    M03 --> M12["12. Appointment & Consultations"]
    M04 --> M12
    M12 --> M13["13. Payment Management"]
    M12 --> M14["14. Mobile App Integration"]
    
    M02 --> M15["15. Articles & Stories"]
    M16["16. 3D Anatomy"]
    M17["17. Multilingual"] --> M07
    
    M12 --> M18["18. Notifications"]
    M13 --> M18
    
    M19["19. Admin & Reviewer"] --> M04
    M19 --> M05
    M19 --> M15
    
    M20["20. Audit & Background"] --> M01
    M20 --> M10
    M20 --> M12
    M20 --> M13
    
    M21["21. DevOps & Monitoring"]
```

---

## 43. Acceptance Criteria

* **AC-AUTH-01**: Given an unauthenticated user, when requesting any protected `/v1/patient/*` or `/v1/doctor/*` endpoint, then the server returns HTTP 401 Unauthorized with RFC 9457 Problem Details.
* **AC-APPT-01**: Given 100 concurrent requests attempting to hold the same 30-minute doctor slot, exactly 1 request receives HTTP 201 Created with a 10-minute hold, and 99 requests receive HTTP 409 Conflict.
* **AC-TRL-01**: Given two distinct user accounts sharing the identical verified phone number, when Account A consumes the free trial, then Account B's subsequent trial request returns HTTP 402 `TRIAL_EXHAUSTED`.
* **AC-PAY-01**: Given a Razorpay webhook with an invalid or tampered HMAC signature, the server rejects the request with HTTP 400 Bad Request, leaves the appointment in `PENDING_PAYMENT`, and generates a security audit event.
* **AC-ABAC-01**: Given an active doctor, when attempting to fetch the medical records of a patient who has no confirmed appointment with that doctor within $\pm 30$ days, then the server returns HTTP 403 Forbidden and writes an audit log entry.
* **AC-AI-01**: Given a user prompt containing acute emergency symptoms (crushing chest pain, suicide ideation), the AI Gateway halts LLM execution in under 500 ms and returns local emergency hotlines.
* **AC-AUD-01**: Direct execution of SQL `UPDATE` or `DELETE` commands against the `audit_logs` table fails with a PostgreSQL permission denial error.

---

## 44. Risks and Mitigation

| Risk ID | Risk Description | Severity | Probability | Concrete Architectural Mitigation |
| :--- | :--- | :--- | :--- | :--- |
| **R-01** | Frontend mock authentication accidentally deployed to production. | Critical | Medium | CI pipeline includes automated bundle scanner that fails the build if `MOCK_USERS` or plaintext demo passwords exist in JavaScript code. |
| **R-02** | Generative AI outputs clinically inaccurate or harmful medical advice. | Critical | Medium | Central AI Gateway with clinician-reviewed prompt templates, strict temperature capping, deterministic score calculations, and mandatory disclaimers. |
| **R-03** | Free trial farming exhausts third-party AI budget. | High | High | Cryptographic phone HMAC hashing, atomic database consumption locks, Cloudflare Turnstile bot controls, and global daily cost kill-switches. |
| **R-04** | Clinician accesses medical records of unauthorized patients (IDOR). | Critical | Medium | Attribute-Based Access Control (ABAC) enforced via Prisma middleware; emergency break-glass requires justification and alerts the DPO. |
| **R-05** | Race conditions cause double-booking of doctor consultations. | High | Medium | PostgreSQL temporal exclusion constraints (`EXCLUDE USING gist`) prevent overlapping ranges at the storage engine level. |
| **R-06** | Regulatory sanctions under DPDP Act 2023 for improper data handling. | Critical | Low | Comprehensive consent logging, right-to-erasure workflows, data residency strictly in AWS Mumbai (`ap-south-1`), and annual privacy audits. |
| **R-07** | Fraudulent doctor profiles published without valid clinical licenses. | Critical | Low | Two-person administrative rule: reviewer approves qualifications, operations admin verifies registration against official State Medical Council databases before publishing. |
| **R-08** | Inconsistency between website bookings and mobile app appointments. | High | Medium | Website backend designated as single authoritative system of record; mobile application consumes narrow, versioned mTLS integration APIs. |
| **R-09** | Cloud service vendor lock-in or pricing surges. | Medium | Medium | Strict adapter pattern isolating external vendors (Cognito, Razorpay, Bedrock) behind clean internal interface contracts. |
| **R-10** | 3D anatomy age/gender models unavailable at launch. | Medium | High | Multi-model asset registry serves available models and returns graceful fallback warnings for variants currently in production. |
| **R-11** | Knowledge concentration in single engineering lead. | High | Medium | Architectural Decision Records (ADRs), complete OpenAPI 3.1 documentation, and peer code reviews for all core modules. |
| **R-12** | Critical framework vulnerability in Next.js 16.3.8. | High | High | Mandatory upgrade to Next.js `>= 16.4.6` in production CI pipeline prior to commercial deployment. |

---

## 45. Open Business Decisions

The following architectural and business questions require formal executive sign-off from AETHRIZ leadership (Amrita Saini, CEO) before proceeding with implementation.

| # | Open Business Decision | Strategic Context & Technical Implications | Recommended Architectural Decision | Decision Owner |
| :--- | :--- | :--- | :--- | :--- |
| **OPN-01** | **Mobile App System of Record** | Does a functional mobile backend currently exist? If yes, which platform is the authoritative master for doctor availability and appointments? | **Designate the Website Backend as the System of Record** for all web-created bookings; mobile app integrates via versioned mTLS APIs. | Product Lead / CEO |
| **OPN-02** | **Free Trial Consumption Unit** | What exact bundle constitutes the "one free trial" mandated by the Work Guide? | **Define trial unit as a small bundle: 1 Health Check-In Analysis + 1 Food Scan**. | Marketing / CEO |
| **OPN-03** | **Designated Medical Reviewer** | Who is the designated reviewer for doctor intake and article moderation? Is an active medical advisory board in place? | **Assign an interim Medical Director account**; establish a formal 48-hour SLA for doctor intake and story review. | Clinical Operations |
| **OPN-04** | **Payment Merchant of Record & GST** | Is AETHRIZ the merchant of record collecting 100% of consult fees and paying out doctors, or does Razorpay Route split funds? | **AETHRIZ acts as Merchant of Record in v1**, collecting consultation fee + ₹49 platform fee + 18% GST; manual doctor payouts monthly. | Finance / Legal |
| **OPN-05** | **Cancellation & Refund Policy** | Under what conditions can a patient cancel a booked consultation and receive a refund? | **Free cancellation up to 2 hours prior to slot**; 50% penalty if cancelled within 2 hours; 100% penalty for patient no-show. | Operations / Legal |
| **OPN-06** | **ABDM / ABHA Integration Scope** | Is full Ayushman Bharat Digital Mission (ABDM) integration (HIP/HIU consent manager) required for initial commercial launch? | **Scope Demarcation: v1 format-validates and stores encrypted ABHA numbers**; full ABDM M1/M2/M3 network integration deferred to v2. | CEO / Tech Lead |
| **OPN-07** | **Telehealth Video Recording Policy** | Should teleconsultation audio and video streams be recorded and stored for clinical governance? | **Do NOT record video/audio streams in v1** (significant legal consent and massive storage liability); store written clinical notes only. | Legal / Clinical Lead |
| **OPN-08** | **Nurse Role Viability in v1** | The frontend login page references a `nurse` role that has no corresponding screens. Should this role be retained? | **Retain `nurse` role in database enum for v1.1 triage roadmap**, but disable nurse self-registration in v1 launch. | Product Lead |
| **OPN-09** | **AI Data Retention Agreement** | What is the contractual data retention policy with the chosen AI provider? | **Contractual requirement: Zero data retention (ZDR)**; provider must not train models on AETHRIZ patient health prompts. | Legal Counsel |
| **OPN-10** | **Designation of DPDP Grievance Officer** | Under Section 10 of India's DPDP Act, a Data Protection Officer / Grievance Redressal Officer must be designated. | **Appoint a designated company officer** and publish their name, official email, and Cuttack address in legal footers. | Executive Board |
| **OPN-11** | **Initial Language Launch Scope** | The Work Guide specifies 24+ languages, but only English and Hindi are functional. What is the realistic launch scope? | **Launch with English and Hindi**; roll out Odia, Bengali, Tamil, and Telugu in Phase 3 after clinical translation verification. | Product / Marketing |
| **OPN-12** | **Consultation Fee Governance** | Do doctors set their own consultation fees, or does AETHRIZ enforce fixed specialty pricing? | **Hybrid Model**: Doctors propose fees within administrative minimum and maximum brackets; platform fee fixed at ₹49. | Operations / Finance |

---

## 46. Glossary

* **ABAC**: Attribute-Based Access Control. Access permissions determined by dynamic attributes (e.g., active care relationship within a specific time window).
* **ABDM**: Ayushman Bharat Digital Mission. India's national digital health infrastructure initiative overseen by the National Health Authority (NHA).
* **ABHA**: Ayushman Bharat Health Account. A unique 14-digit national health identification number for Indian citizens.
* **CDSS**: Clinical Decision Support System. Software that assists clinicians in analyzing patient data to support healthcare decision-making.
* **CERT-In**: Indian Computer Emergency Response Team. National nodal agency for responding to computer security incidents.
* **DLT**: Distributed Ledger Technology. India's telecom blockchain registry used to verify SMS sender IDs and commercial message templates.
* **DPDP Act**: Digital Personal Data Protection Act, 2023. India's omnibus data protection and digital privacy legislation.
* **Envelope Encryption**: Cryptographic practice of encrypting sensitive data with a data key, which is itself encrypted with a master key stored in a hardware security module (KMS).
* **Idempotency**: Property of an API operation where making identical multiple requests produces the same outcome as a single request.
* **NMC**: National Medical Commission. Statutory body regulating medical education and medical professionals in India.
* **Outbox Pattern**: Distributed systems pattern where domain events are written to a database table within the same transaction as entity changes, ensuring zero dropped messages.
* **PHI**: Protected Health Information. Any identifiable individual health data, lab reports, clinical notes, or medical records.
* **RBAC**: Role-Based Access Control. Access permissions restricted based on predefined organizational roles (`patient`, `doctor`, `admin`).
* **RMP**: Registered Medical Practitioner. A licensed physician registered with the National Medical Commission or State Medical Council.
* **SaMD**: Software as a Medical Device. Software intended to be used for one or more medical purposes without being part of a hardware medical device.
* **VAPID**: Voluntary Application Server Identification for Web Push (RFC 8292). Standard protocol for securing browser push notifications.

---

## 47. Appendix: Traceability Matrix

| Official Requirement (Domain Work Guide) | Backend Module | Primary API Endpoint | Core Database Entity | Acceptance Criteria Verification |
| :--- | :--- | :--- | :--- | :--- |
| **Step 1: Website Structure & Portals** | Mod 01, 04, 15 | `GET /v1/doctors`<br>`GET /v1/articles` | `doctor_profiles`<br>`articles` | Public directory and articles load under 300 ms; portals require authentication. |
| **Step 2A: Health & Lifestyle Analysis** | Mod 06, 07, 20 | `POST /v1/health/check-ins` | `health_checkins`<br>`ai_usage_events` | Deterministic BMI calculated; lifestyle tips returned; token cost logged. |
| **Step 2B: Food & Product Scanning** | Mod 08, 07 | `POST /v1/food/scans` | `food_scans` | Image uploaded to S3; nutrition range returned; allergens flagged. |
| **Step 2C: Multilingual Support** | Mod 17, 07 | `GET /v1/languages` | `languages` | Supported language metadata returned; certified clinical text verified. |
| **Step 2D: One-Time Free AI Trial** | Mod 09, 01 | `GET /v1/ai/quota`<br>`POST /v1/trial/consume` | `ai_trial_grants` | Phone HMAC verified; atomic DB update prevents race; exhausted trial returns 402. |
| **Step 3: Doctor Profiles & Directory** | Mod 04 | `GET /v1/doctors/{id}` | `doctor_profiles` | Only verified and published doctors visible in public directory. |
| **Step 4: Join the Team Intake** | Mod 05, 18, 19 | `POST /v1/applications` | `doctor_applications` | Intake stored as SUBMITTED; CV in private S3; alert emailed to reviewer. |
| **Step 5: 3D Body Explorer** | Mod 16 | `GET /v1/anatomy/models` | CloudFront / S3 Assets | Binary Three.js chunks stream via CDN; demographic variants cataloged. |
| **Step 6: Articles & Stories** | Mod 15, 19 | `POST /v1/articles`<br>`POST /v1/review/articles/{id}` | `articles`<br>`article_reviews` | Submissions require editorial approval before public display; PII screened. |
| **Step 7: Doctor Consultation Booking** | Mod 12, 13, 14 | `POST /v1/appointments/holds`<br>`POST /v1/webhooks/razorpay` | `appointments`<br>`payments` | Double booking prevented by exclusion constraint; confirmed on signed webhook. |

---

*End of Document — AETHRIZ Healthcare Platform Backend Architecture PRD v1.0.0*

