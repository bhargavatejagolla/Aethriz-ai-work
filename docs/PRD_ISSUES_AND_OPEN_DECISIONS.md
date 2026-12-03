# AETHRIZ Backend Architecture — Issues & Open Decisions Register

| Document Metadata | Information |
| :--- | :--- |
| **Document Purpose** | Comprehensive register of architectural defects, technical risks, and unresolved executive business decisions. |
| **Associated PRD** | `docs/BACKEND_ARCHITECTURE_PRD.md` |
| **Review Authority** | Independent Principal Software Architect |
| **Date** | 15 November 2026 |
| **Status** | Active Action Item Register |

---

## 1. Technical & Architectural Issues Register

The following issues were identified during the architectural audit of `BACKEND_ARCHITECTURE_PRD.md`. Each issue has been evaluated with root-cause analysis, risk assessment, and technical remediation.

---

### Issue TECH-01: Prisma ORM Inability to Manage PostgreSQL Temporal Exclusion Constraints
* **Severity**: **CRITICAL (P0)**
* **Category**: Persistence / Concurrency Control
* **Description**: The PRD mandates PostgreSQL exclusion constraints (`EXCLUDE USING gist`) to prevent overlapping appointment slots for doctors. Prisma's schema modeling language (`schema.prisma`) **cannot declare or parse PostgreSQL exclusion constraints**. If developers rely on standard `prisma db push` or automated migrations, the constraint will either fail to materialize or be dropped during schema sync.
* **Risk**: High-concurrency booking attempts will bypass range checks, leading to double-booked doctors, severe patient frustration, and clinical disruption.
* **Remediation**:
  1. Mandate the use of raw SQL migrations via `npx prisma migrate dev --create-only --name add_appointment_exclusion_constraint`.
  2. The generated migration SQL file must explicitly execute:
     ```sql
     CREATE EXTENSION IF NOT EXISTS btree_gist;
     ALTER TABLE appointments ADD CONSTRAINT no_double_booking 
     EXCLUDE USING gist (
         doctor_id WITH =,
         slot_range WITH &&
     ) WHERE (status IN ('HELD', 'PENDING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS'));
     ```
  3. Strictly prohibit `prisma db push` in production CI/CD; enforce `prisma migrate deploy`.

---

### Issue TECH-02: Race Condition Risk: Direct Redis Queue Enqueuing vs. Transactional Outbox
* **Severity**: **HIGH (P1)**
* **Category**: Background Processing & Data Consistency
* **Description**: Section 10.4 depicted `RecordsModule` and `AIModule` pushing jobs directly to Redis/BullMQ. If the accompanying database transaction rolls back due to a constraint violation or network blip, an orphan job is left in BullMQ. The worker will pick up the job, attempt to query the non-existent database record, and fail or crash.
* **Risk**: Phantom jobs, unhandled null exceptions in worker processes, and poisoned dead-letter queues.
* **Remediation**:
  1. Enforce the **Transactional Outbox Pattern** across all asynchronous workflows.
  2. Domain modules must write both the entity record and an `outbox_events` record within a single ACID transaction:
     ```typescript
     await prisma.$transaction(async (tx) => {
       const record = await tx.medicalRecord.create({ data: recordData });
       await tx.outboxEvent.create({
         data: {
           eventType: 'medical_record.uploaded',
           aggregateType: 'medical_record',
           aggregateId: record.id,
           payload: { recordId: record.id, fileKey: record.fileKey }
         }
       });
     });
     ```
  3. A dedicated Outbox Relay worker polls `outbox_events` and enqueues jobs to BullMQ only after the transaction is fully committed.

---

### Issue TECH-03: Omission of Supporting Database Entities in Initial Catalog
* **Severity**: **HIGH (P1)**
* **Category**: Database Architecture
* **Description**: Five supporting entities referenced in the functional narratives and diagrams were omitted from the formal entity catalog in Section 15.2:
  1. `calendar_overrides`: Needed for doctor vacation and emergency schedule blocks.
  2. `languages`: Needed for the 3-tier multilingual readiness registry.
  3. `notification_preferences`: Needed for patient communication opt-ins/opt-outs.
  4. `push_subscriptions`: Needed for browser VAPID push token storage.
  5. `article_likes`: Needed to record user engagement on community stories without race conditions.
* **Risk**: Database developers will build an incomplete schema requiring costly structural refactors midway through development.
* **Remediation**: All 5 tables have been formally designed and added to Section 15.2 of the updated PRD with explicit columns, constraints, foreign keys, and indexes.

---

### Issue TECH-04: API Identifier Inconsistency in Booking Flow
* **Severity**: **MEDIUM (P2)**
* **Category**: API Contract Design
* **Description**: In Section 18.3, `POST /v1/appointments/holds` returned an attribute named `holdId`, whereas Section 18.4 (`POST /v1/payments/orders`) accepted `holdId` and returned `appointmentId`. Because a temporary hold creates an active row in the `appointments` table with `status = 'HELD'`, referring to the identifier as `holdId` in one place and `appointmentId` in another causes implementation ambiguity.
* **Risk**: Frontend and backend engineers might create a separate, redundant `appointment_holds` table.
* **Remediation**: Standardized terminology throughout the PRD. The returned identifier is explicitly defined as `appointmentId` (with `holdId` documented as an alias for client backwards compatibility).

---

### Issue TECH-05: Missing Critical Authentication & Account Lifecycle Endpoints
* **Severity**: **MEDIUM (P2)**
* **Category**: API Completeness
* **Description**: The audit of the frontend discovered:
  1. `login/page.tsx` line 260 contains a "Forgot password?" link that triggers a mock alert. The initial PRD did not document password reset endpoints.
  2. The DPDP erasure workflow specified a 30-day grace period, but lacked an endpoint allowing patients to cancel a pending deletion request.
  3. The Break-Glass emergency access workflow lacked an explicit endpoint in Module 10's API catalogue.
* **Risk**: Incomplete authentication workflows requiring ad-hoc backend additions during frontend integration.
* **Remediation**: Added the following endpoints to the API catalogue:
  * `POST /v1/auth/password/reset-request`
  * `POST /v1/auth/password/reset-confirm`
  * `POST /v1/me/delete-cancel`
  * `POST /v1/records/break-glass`

---

### Issue TECH-06: Next.js 16.3.8 Critical CVE Vulnerability in Running Frontend
* **Severity**: **CRITICAL (P0)**
* **Category**: Infrastructure & Dependency Security
* **Description**: `package.json` pins `next: 16.3.8`. This release falls inside known critical vulnerability advisories (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr, GHSA-p3m5-59mp-jv5r) involving remote cache poisoning and server DoS.
* **Risk**: Exploitation of known framework vulnerabilities on production servers.
* **Remediation**: The production deployment pipeline must enforce upgrading Next.js to `>= 16.4.6` prior to deploying any public-facing staging or production environment.

---

## 2. Register of Open Business Decisions Requiring Executive Sign-Off

The following 12 business and operational decisions require formal review and signature from **Amrita Saini, CEO and Co-Founder**, before backend development can commence.

---

### Decision OPN-01: Definition of the System of Record between Web and Mobile
* **Context**: Work Guide Step 7 mandates that the website consultation workflow must connect to the mobile application so doctor data and bookings work seamlessly across both. However, this repository contains zero mobile code.
* **Strategic Question**: Does an independent mobile app backend already exist? If yes, who is the authoritative master for doctor availability and booking records?
* **Options Evaluated**:
  * *Option A (Recommended)*: **Website Backend is System of Record**. All web bookings and doctor profiles live here; mobile app backend consumes our versioned mTLS integration API (`/v1/integration/*`).
  * *Option B*: **Mobile Backend is System of Record**. Website backend acts as a thin proxy, delegating all availability and booking operations to the mobile app's API.
  * *Option C (Anti-Pattern)*: **Two Independent Databases**. Both platforms write locally and attempt two-way bi-directional sync (guaranteed split-brain and double-booking disaster).
* **Architectural Recommendation**: **Option A**. Establish the website backend as the system of record for all web-initiated consultations.
* **Decision Owner**: CEO (Amrita Saini) / Mobile Engineering Lead.

---

### Decision OPN-02: Precise Definition of the One-Time Free AI Trial Unit
* **Context**: Work Guide Step 2D states: *"Allow a user one free trial of the AI features on the website. After the free trial, direct the user to install the application."*
* **Strategic Question**: What exact combination of features constitutes "one free trial"?
* **Options Evaluated**:
  * *Option A*: Exactly 1 Health Check-In Analysis OR 1 Food Scan (whichever is used first exhausts the trial).
  * *Option B (Recommended)*: **A Trial Bundle: 1 Health Check-In Analysis AND 1 Food Scan** (2 quota units total). Allows the user to experience both core AI capabilities before conversion.
  * *Option C*: A fixed monetary budget (e.g., ₹20 worth of LLM tokens).
* **Architectural Recommendation**: **Option B**. A bundle provides a superior conversion incentive to install the native app without significant cost exposure (~₹1.20 per trial user).
* **Decision Owner**: CEO / Product Lead.

---

### Decision OPN-03: Medical Review Board Assignment & SLA for Doctor/Article Moderation
* **Context**: Work Guide Steps 4 and 6 mandate that doctor applications and community articles must undergo review before publishing.
* **Strategic Question**: Who is the designated reviewer? Is a medical advisory board in place, and what is the target review Service Level Agreement (SLA)?
* **Options Evaluated**:
  * *Option A (Recommended)*: Assign an interim Medical Director account (`reviewer@aethriz.com`) with a strict **48-hour SLA** for doctor credential intake and story moderation.
  * *Option B*: Operations admin performs all moderation without formal clinical review (violates healthcare best practices).
* **Architectural Recommendation**: **Option A**. Formalize the role of `reviewer` as distinct from `admin`.
* **Decision Owner**: Clinical Operations / Medical Director.

---

### Decision OPN-04: Payment Merchant of Record, Doctor Payouts & GST Liability
* **Context**: Teleconsultation booking fees (₹600–₹1200) and platform fees (₹49) are processed via Razorpay.
* **Strategic Question**: Is AETHRIZ the Merchant of Record (MoR) collecting 100% of the patient payment and settling doctors via monthly bank payouts, or does Razorpay Route split funds automatically at the time of transaction?
* **Options Evaluated**:
  * *Option A (Recommended for v1)*: **AETHRIZ as Merchant of Record**. Collect total funds, remit 18% GST on the ₹49 platform fee, and execute manual or batched monthly payouts to doctors. Simplifies initial launch.
  * *Option B*: **Razorpay Route Marketplace Split**. Real-time fund splitting into doctor virtual accounts. Requires complex vendor onboarding and KYC for every physician.
* **Architectural Recommendation**: **Option A** for v1; transition to Option B in v2 as marketplace volume scales.
* **Decision Owner**: Finance Lead / Legal Counsel.

---

### Decision OPN-05: Consultation Cancellation & Patient Refund Policy
* **Context**: Patients who book consultations may request cancellations or fail to attend scheduled video appointments.
* **Strategic Question**: Under what conditions are refunds permitted, and who absorbs the payment gateway processing charges?
* **Options Evaluated**:
  * *Option A (Recommended)*:
    * Cancellation > 2 hours prior to slot: **100% refund** (platform absorbs gateway charge).
    * Cancellation < 2 hours prior to slot: **50% refund** (50% retained as doctor cancellation fee).
    * Patient No-Show: **0% refund** (100% fee retained).
    * Doctor No-Show / Cancellation: **100% refund + automated rebooking priority**.
  * *Option B*: Strict zero-refund policy once payment is captured.
* **Architectural Recommendation**: **Option A**. Provides fair consumer protection while discouraging last-minute patient abandonment.
* **Decision Owner**: Legal Counsel / Operations Lead.

---

### Decision OPN-06: Ayushman Bharat Digital Mission (ABDM) Integration Scope
* **Context**: The frontend collects ABHA numbers and displays an `abhaLinked` badge.
* **Strategic Question**: Is full ABDM M1 (ABHA creation), M2 (Health Information Provider - HIP), and M3 (Health Information User - HIU) network integration required for v1 commercial launch?
* **Options Evaluated**:
  * *Option A (Recommended)*: **Scope Demarcation**. In v1, collect, format-validate, and securely store encrypted ABHA numbers. Defer full ABDM sandbox certification and national health network integration to v2.
  * *Option B*: Full ABDM integration prior to v1 launch (delays launch by 4–6 months due to NHA compliance testing and sandbox audits).
* **Architectural Recommendation**: **Option A**. Launch core commercial platform first; execute ABDM integration as a dedicated Phase 2 initiative.
* **Decision Owner**: CEO / Technical Lead.

---

### Decision OPN-07: Telehealth Video & Audio Stream Recording Policy
* **Context**: Consultations are conducted via 100ms.live WebRTC video rooms.
* **Strategic Question**: Should teleconsultation audio and video streams be recorded and stored for clinical governance, or discarded after session completion?
* **Options Evaluated**:
  * *Option A (Recommended)*: **Do NOT record video/audio streams in v1**. Store only written clinical consultation notes and signed prescriptions. Recording video introduces immense legal liability, mandates explicit dual-party recording consent, and incurs heavy encrypted S3 storage costs.
  * *Option B*: Record 100% of video consultations and retain for 3 years (high cost, high compliance risk).
* **Architectural Recommendation**: **Option A**. Standard practice for initial telemedicine offerings under Indian Telemedicine Guidelines 2020.
* **Decision Owner**: Clinical Director / Legal Counsel.

---

### Decision OPN-08: Viability and Roadmap for the `nurse` Role
* **Context**: The frontend login page references a `nurse` role that redirects to a deleted page (`/nurse-queue` -> 404).
* **Strategic Question**: Is the nurse role active in v1, or should it be removed from the UI and deferred?
* **Options Evaluated**:
  * *Option A (Recommended)*: Retain `nurse` in database enums for future clinic support, but **remove the nurse login tab and demo button from the web frontend** in Phase 0.
  * *Option B*: Build a complete nurse triage queue in v1 (adds 3–4 weeks of engineering effort with undefined clinical requirements).
* **Architectural Recommendation**: **Option A**.
* **Decision Owner**: Product Lead / Clinical Operations.

---

### Decision OPN-09: AI Provider Data Retention & Privacy Terms
* **Context**: The AI Gateway routes health queries to Anthropic Claude 3.5 Sonnet on AWS Bedrock.
* **Strategic Question**: What are the contractual terms regarding data retention and model training on AETHRIZ patient inputs?
* **Options Evaluated**:
  * *Option A (Mandatory)*: **Zero Data Retention (ZDR)** agreement with cloud provider; guarantee that patient inputs are never cached or used for foundation model training.
  * *Option B*: Standard consumer API terms (unacceptable for regulated Indian healthcare data).
* **Architectural Recommendation**: **Option A**. Enterprise AWS Bedrock deployment with strict zero-retention logging.
* **Decision Owner**: Legal Counsel.

---

### Decision OPN-10: Statutory Designation of DPDP Grievance Redressal Officer
* **Context**: Section 10 of India's Digital Personal Data Protection (DPDP) Act, 2023 mandates that every Data Fiduciary appoint a Data Protection Officer / Grievance Redressal Officer.
* **Strategic Question**: Who is the named individual, and what are their official contact coordinates to be published on the AETHRIZ website?
* **Action Required**: Appoint a designated corporate officer, create email `grievance@aethriz.com`, and display their physical Cuttack address in legal website footers.
* **Decision Owner**: Board of Directors.

---

### Decision OPN-11: Phased Multilingual Launch Scope
* **Context**: The Work Guide targets 24+ languages, while the repository supports only 2 (`en`, `hi`).
* **Strategic Question**: Which specific languages will be officially supported at commercial launch?
* **Options Evaluated**:
  * *Option A (Recommended)*: **Phase 1 Launch in English and Hindi**. Phase 3 expands to Odia (home state of Odisha), Bengali, Tamil, and Telugu after human medical review of clinical safety disclaimers.
  * *Option B*: Launch with 24 machine-translated languages (extreme liability for clinical misinformation).
* **Architectural Recommendation**: **Option A**. Never compromise clinical safety for marketing claims.
* **Decision Owner**: Marketing Lead / Clinical Director.

---

### Decision OPN-12: Doctor Consultation Fee Governance
* **Context**: In the current UI, consultation fees are hardcoded constants (₹800 video, ₹1000 clinic).
* **Strategic Question**: Do doctors have complete autonomy to set their own consultation fees, or does AETHRIZ enforce fixed specialty pricing or caps?
* **Options Evaluated**:
  * *Option A (Recommended)*: **Hybrid Governance**. Doctors set their own consultation fees within administrative minimum and maximum brackets per specialty (e.g., General Medicine: ₹400–₹1000; Endocrinology: ₹700–₹1500). Platform fee is fixed at ₹49.
  * *Option B*: Fixed pricing across all doctors in a specialty.
  * *Option C*: Completely unconstrained doctor pricing.
* **Architectural Recommendation**: **Option A**.
* **Decision Owner**: Operations Lead / Finance.

---

## 3. Executive Sign-Off Block

*Formal development of backend modules will commence upon signature of the decisions above.*

| Role | Name | Signature | Date |
| :--- | :--- | :--- | :--- |
| **Chief Executive Officer** | Amrita Saini | ___________________________ | ___ / ___ / 2026 |
| **Technical Lead** | ___________________________ | ___________________________ | ___ / ___ / 2026 |
| **Medical Director** | ___________________________ | ___________________________ | ___ / ___ / 2026 |
| **Legal Counsel** | ___________________________ | ___________________________ | ___ / ___ / 2026 |

