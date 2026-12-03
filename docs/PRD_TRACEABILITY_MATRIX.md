# AETHRIZ Platform — Requirements Traceability Matrix (RTM)

| Matrix Attribute | Specification |
| :--- | :--- |
| **Document Purpose** | Full end-to-end bidirectional traceability linking official business requirements to architecture, modules, APIs, database entities, and testable acceptance criteria. |
| **Authoritative Work Guide** | Aethriz AI Healthcare And Advanced Research Private Limited (Ref: AAHAAR/NTC/2026-27/02) |
| **Architecture Specification** | `docs/BACKEND_ARCHITECTURE_PRD.md` |
| **Review Authority** | Independent Principal Software Architect |
| **Date** | 15 November 2026 |
| **Compliance Status** | 100% Traceability across all 7 Domain Work Guide Steps |

---

## 1. Master Requirements Traceability Matrix

The table below maps every official mandate from the client's Domain Work Guide through the architectural layers of the AETHRIZ backend system.

| Req ID | Official Requirement (Domain Work Guide) | PRD Section | Backend Module Owner | Versioned REST API Endpoint | PostgreSQL Database Entity | Testable Acceptance Criteria | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **R-01.1** | **Website Landing Page**<br>Develop complete landing page with navigation, service overview, and value proposition. | Sec 1, 5, 8 | Mod 01, 16, 21 | `GET /`<br>`GET /healthz` | Static Web / CDN Assets | Given a public visitor, when loading the root URL, the landing page serves HTTP 200 in under 300 ms with zero client-side authentication errors. | E2E Browser Smoke Test (Playwright) |
| **R-01.2** | **Contact Us Section**<br>Functional contact intake delivering inquiries to designated support inbox. | Sec 8, 12 | Mod 18, 20 | `POST /v1/contact` | `outbox_events`<br>`audit_logs` | Given a contact form submission with name, email, and inquiry, the server stores the inquiry, triggers an SES email to `support@aethriz.com`, and returns HTTP 202. | Integration Test (Supertest + SES Mock) |
| **R-01.3** | **Doctor Directory & Profiles**<br>Directory of associated doctors with professional qualifications and specialties. | Sec 8, 12, 18 | Mod 04 | `GET /v1/doctors`<br>`GET /v1/doctors/{id}` | `doctor_profiles`<br>`availability_rules` | Given a query to `/v1/doctors`, only practitioners with `credentials_verified = true` and `published = true` are returned. Unverified doctors return HTTP 404. | API Integration Test |
| **R-01.4** | **Join the Team Intake**<br>Doctor application form (name, email, specialty, CV); review-gated; no auto-publish. | Sec 8, 12, 26 | Mod 05, 18, 19 | `POST /v1/applications`<br>`GET /v1/admin/applications` | `doctor_applications`<br>`S3: credentials-private/` | Given an applicant CV upload, the file is scanned by ClamAV, stored in quarantined S3, an SES alert is dispatched to reviewers, and no public profile is created. | Integration Test + Antivirus Fixture |
| **R-02.1** | **Health & Lifestyle Analysis**<br>Collect vitals/lifestyle, compute health index, generate personalized tips & charts. | Sec 8, 12, 20 | Mod 06, 07, 20 | `POST /v1/health/check-ins`<br>`GET /v1/health/check-ins/latest` | `health_checkins`<br>`ai_usage_events` | Given patient height, weight, activity, and sleep, the server calculates BMI and vitality score deterministically, and enqueues narrative recommendations. | Unit Test (Math) + Integration Test |
| **R-02.2** | **Food & Product Scanner**<br>Upload plate/product photos, analyze calories/protein/fiber, flag allergens and diet tips. | Sec 8, 12, 21 | Mod 08, 07, 20 | `POST /v1/records/uploads`<br>`POST /v1/food/scans` | `food_scans`<br>`S3: uploads/food/` | Given a meal image upload, the vision worker returns estimated calories as a range (e.g., 400–450 kcal), detects allergens, and logs token costs in under 12 seconds. | Integration Test + Mock Vision API |
| **R-02.3** | **Multilingual AI Interactions**<br>Support user interactions in native languages; align with 24+ language objective. | Sec 8, 12, 29 | Mod 17, 07 | `GET /v1/languages`<br>`PATCH /v1/me/preferences` | `languages` | Given a user with preferred language Hindi (`hi`), the AI Gateway formats prompts in Hindi and guarantees clinical safety disclaimers are human-certified Hindi. | Contract Test + Translation Audit |
| **R-02.4** | **One-Time Free AI Trial**<br>1 free web AI trial; server-side enforcement across emails/logins; route to mobile app. | Sec 8, 12, 22 | Mod 09, 01, 20 | `GET /v1/ai/quota`<br>`POST /v1/trial/consume` | `ai_trial_grants`<br>`users (phone_hash)` | Given two accounts sharing a verified phone number, when Account A consumes the trial, Account B receives HTTP 402 `TRIAL_EXHAUSTED` with mobile app store links. | Concurrency Load Test (50 Parallel Requests) |
| **R-03.1** | **Doctor Public Directory Search**<br>Search and filter doctors by medical department, language, and consultation mode. | Sec 8, 12, 18 | Mod 04 | `GET /v1/doctors?specialty=...` | `doctor_profiles` | Given search filters `specialty=Endocrinology&mode=VIDEO`, query returns matching doctors with upcoming bookable slots in UTC, cached in Redis for 60 seconds. | API Performance Test (p95 < 300 ms) |
| **R-04.1** | **Doctor Intake Review Workflow**<br>Reviewer evaluates applicant credentials; NMC registry verification; admin account provision. | Sec 8, 12, 26 | Mod 05, 19 | `POST /v1/admin/applications/{id}/decision`<br>`POST /v1/admin/doctors/provision` | `doctor_applications`<br>`doctor_profiles`<br>`user_roles` | Given an approved application, an admin verifies NMC registration and activates the doctor profile. Profile remains unpublished until availability is configured. | End-to-End Workflow Test |
| **R-05.1** | **Interactive 3D Body Explorer**<br>3D body view; click/hover organs; anatomical descriptions; age & gender categorisation. | Sec 8, 12, 28 | Mod 16 | `GET /v1/anatomy/models`<br>`GET /v1/anatomy/concepts/{id}` | S3 Mesh Chunks<br>CloudFront CDN | Given an anatomical query for adult male, binary mesh chunks stream from CloudFront with Brotli compression. Missing pediatric variants return graceful metadata fallback. | CDN Cache & Compression Audit |
| **R-06.1** | **Article & Experience Sharing**<br>Users submit personal health journeys (ICU, surgery, recovery); review-gated publishing. | Sec 8, 12, 27 | Mod 15, 19 | `POST /v1/articles`<br>`POST /v1/articles/{id}/submit`<br>`POST /v1/review/articles/{id}` | `articles`<br>`article_reviews` | Given an article submission, it passes automated PII/crisis pre-screening, enters the reviewer queue, and is hidden from public feeds until status is `PUBLISHED`. | End-to-End Moderation Test |
| **R-07.1** | **Doctor Consultation Booking**<br>Dynamic slot booking; zero double bookings; Razorpay payments; cross-platform sync. | Sec 8, 12, 24 | Mod 12, 13, 14 | `POST /v1/appointments/holds`<br>`POST /v1/payments/orders`<br>`POST /v1/webhooks/razorpay` | `appointments`<br>`payments`<br>`availability_rules` | Given 100 concurrent requests for the same slot, PostgreSQL exclusion constraints guarantee exactly 1 booking succeeds and 99 fail with HTTP 409 `SLOT_TAKEN`. | Concurrency Stress Test (K6) |
| **R-07.2** | **Teleconsultation WebRTC Video**<br>Secure video consultation room provisioning with time-limited participant tokens. | Sec 8, 12, 24 | Mod 12, 03, 04 | `GET /v1/appointments/{id}/join` | `appointments`<br>`consultation_notes` | Given a confirmed video appointment, join tokens are generated 5 minutes prior to start time strictly for the confirmed patient and attending doctor. | Security & Access Token Test |
| **R-07.3** | **Mobile App Synchronization Seam**<br>Authoritative booking and doctor synchronization with external mobile application backend. | Sec 8, 12, 30 | Mod 14, 20 | `GET /v1/integration/doctors`<br>`GET /v1/integration/bookings/{id}` | `outbox_events`<br>`appointments` | Given a booking created on the web, an outbox event is dispatched to the mobile backend webhook with HMAC signature, retrying for 72 hours upon failure. | Contract Test (Pact / OpenAPI) |

---

## 2. Regulatory & Compliance Traceability Matrix

The table below maps statutory Indian healthcare mandates to backend technical controls and testable acceptance gates.

| Regulation / Standard | Legal Article / Mandate | Technical Enforcement Control | Target Entity / Table | Acceptance Criteria & Test Gate |
| :--- | :--- | :--- | :--- | :--- |
| **DPDP Act 2023** | Section 5: Unambiguous, itemized notice and affirmative consent. | Pre-ticked consent boxes rejected; versioned consent records captured with client IP, timestamp, and purpose. | `consent_records` | Registration fails if `agreedTerms` is omitted or pre-set to true. Consent withdrawal updates status instantly. |
| **DPDP Act 2023** | Section 11: Right to access data & data portability. | Automated export worker bundles all patient records, vitals, and consultation notes into JSON and PDF archives within 48 hours. | `users`, `medical_records`, `health_checkins` | `GET /v1/me/export` delivers complete, unencrypted personal archive directly to authenticated owner. |
| **DPDP Act 2023** | Section 12: Right to erasure & data minimization. | Soft-deletion with 30-day grace period; automated worker permanently purges non-clinical PII and deletes S3 files. | `users`, `patient_profiles`, `S3 Private` | Deletion request soft-deletes user; 30 days later, worker obfuscates email/phone hashes and purges private files. |
| **Telemedicine 2020** | Regulation 3.1: Registered Medical Practitioner verification. | Two-person rule: Medical reviewer evaluates degrees; operations administrator confirms active registration on NMC portal. | `doctor_profiles`<br>`doctor_applications` | System blocks publishing any doctor profile unless `credentials_verified = true` and `published = true`. |
| **Telemedicine 2020** | Regulation 3.7: 3-Year clinical record retention mandate. | Consultation notes, prescriptions, and lab reports are immutable and protected from patient account deletion for 3 years. | `consultation_notes`<br>`medical_records` | Patient account erasure anonymizes user demographics but retains clinical records linked to consultation ID. |
| **CERT-In 2022** | Mandatory 6-hour cybersecurity incident reporting window. | Automated high-priority alerts dispatched to on-call security incident team upon detection of unauthorized database dumps or tampering. | `audit_logs` | Automated test verifies that 50 consecutive unauthorized access attempts trigger an automated P1 incident alert. |
| **CERT-In 2022** | Mandatory 180-day log retention within Indian jurisdiction. | System access logs, authentication logs, and database audit trails retained in AWS `ap-south-1` RDS and S3 Object Lock. | `audit_logs`<br>`CloudWatch / S3` | S3 bucket lifecycle rule guarantees logs cannot be deleted or overwritten for a minimum of 180 days. |
| **CDSCO / SaMD** | Prevention of unauthorized automated clinical diagnoses. | AI Gateway red-flag symptom interception halts LLM generation and injects statutory disclaimers on 100% of responses. | `ai_usage_events` | Test suite with 100 emergency symptom queries verifies 100% emergency interception rate in < 500 ms. |

---

## 3. Coverage Analysis & Verification Sign-Off

* **Total Functional Directives in Work Guide**: 14 items across 7 steps.
* **Requirements Fully Traced in Architecture**: 14 items (**100% Coverage**).
* **Missing or Omitted Work Guide Requirements**: **Zero**.
* **Unresolved Architectural Dependencies**: 12 Open Business Decisions documented in `docs/PRD_ISSUES_AND_OPEN_DECISIONS.md`.

*Principal Architect Verification*:
This matrix confirms that every functional directive issued in the official Domain Work Guide has been translated into an unambiguous backend module, versioned REST endpoint, relational database entity, and testable acceptance criterion.

