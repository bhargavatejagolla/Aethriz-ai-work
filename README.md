<div align="center">

<!-- Animated SVG Header Banner (GitHub-native) -->
<img src="https://readme-typing-svg.demolab.com?font=Inter+Tight&weight=700&size=28&duration=3200&pause=900&color=E3202B&center=true&vCenter=true&width=780&lines=AETHRIZ+%E2%80%94+Intelligent+Health%2C+Personalized;3D+Male+%26+Female+Anatomical+Atlas+(5%2C238+Meshes);26+Languages+%C2%B7+Gemini+AI+%C2%B7+Supabase+Clinical+Platform" alt="AETHRIZ Typing Banner" />

<br />

[![Next.js](https://img.shields.io/badge/Next.js-16.3.8-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.2.8-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.186.1-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**Official Full-Stack Bio-Health AI Web Platform**  
*Aethriz AI Healthcare And Advanced Research Private Limited · Cuttack, Odisha, India*  
`Ref. No: AAHAAR/NTC/2026-27/02`

</div>

---

## Overview

**AETHRIZ** is a full-stack healthcare intelligence platform built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Three.js / WebGL2**, **Tailwind CSS v4**, and **Supabase** (`website` schema + Edge Functions + Row Level Security). It connects patient vitals, AI-powered health & nutrition analysis, interactive male/female 3D anatomy exploration, clinician verification, consultation booking, and multi-language translation across **26 languages**.

---

## Complete Domain Deliverables (Steps 1–7)

| Step | Deliverable | Implemented Routes & Modules | Status |
| :--- | :--- | :--- | :---: |
| **Step 1** | **Website Structure & Landing Page** | `/` (`src/app/page.tsx`), `/contact`, `/doctors`, `/join-team`, `/articles`, `/stories`, `/booking`, `/dashboard` | Done |
| **Step 2A** | **AI Health & Lifestyle Analysis** | `/health-check-in`, `/health-analysis`, `/dashboard`, `/api/ai-chat` | Done |
| **Step 2B** | **AI Food & Product Scanning** | `supabase/functions/food-scan`, `product-scan` | Server functions only, no web page |
| **Step 2C** | **Multilingual Website (7 languages)** | `src/lib/i18n`, `src/lib/languages-shared.ts`, [status](docs/LANGUAGE_SUPPORT.md) | Draft translations, awaiting human review |
| **Step 2D** | **One-Time Free AI Trial & Credits** | `/subscription`, `CreditBadge.tsx`, `UpgradeModal.tsx`, `check-user-credits` | Done |
| **Step 3** | **Doctor Profiles & Directory** | `/doctors`, `/doctors/[id]`, `/doctor/profile`, `/api/doctor/status` | Done |
| **Step 4** | **Join the Team & Clinician Verification** | `/join-team`, `/doctor/join`, `/register/doctor`, `/api/join-team`, `/api/doctors/upload-document`, `/admin` | Done |
| **Step 5** | **Interactive 3D Human Body Explorer** | `/body-explorer`, `AnatomyScene.tsx`, `anatomy.ts`, `Hero3DAtlas.tsx` | Done |
| **Step 6** | **Articles & Experience Sharing** | `/stories`, `/articles`, `/doctor/articles`, `/api/doctor/articles`, `/api/admin/articles/review` | Done |
| **Step 7** | **Doctor Consultation Booking & Portals** | `/booking`, `/doctor-portal`, `/doctor/appointments`, `/doctor/patients`, `/profile`, `/admin` | Done |

---

## System Architecture

```mermaid
flowchart LR
    User["Patient / Doctor / Admin"] --> NextApp["Next.js 16 App Router"]
    NextApp --> Landing["Landing & 180° 3D Hero"]
    NextApp --> Auth["Auth & Profile (/login, /register, /profile)"]
    NextApp --> Body3D["3D Body Explorer (/body-explorer)"]
    NextApp --> AI["AI Health, Food Scanner & Chat"]
    NextApp --> Clinical["Doctors, Booking & Admin Governance"]

    Body3D --> MaleAtlas["Male Atlas (2,234 Meshes · 15 Chunks)"]
    Body3D --> FemaleAtlas["Female Atlas (3,004 Meshes · 22 Chunks)"]
    AI --> Edge["Supabase Edge Functions (Gemini)"]
    AI --> LocalAI["/api/ai-chat & /api/health-analysis"]
    Auth --> SupaDB["Supabase Auth + PostgreSQL (website schema + RLS)"]
    Clinical --> SupaDB
```

---

## Key Features in Detail

### 1. Dual-Atlas 3D Human Body Explorer (`/body-explorer`)
- **Female Atlas (`public/models/female-atlas.json`)**: `3,004` physical meshes (`3,000` female-compatible after sex-specific filtering), `2,557` named concepts, `22` prioritized `.bin.gz` chunks across `16` systems (including `54` female reproductive & mammary structures plus an optional `8`-part **Pregnancy** reference toggle).
- **Male Atlas (`public/models/atlas.json`)**: `2,234` physical meshes, `3,432` named concepts, `15` `.bin.gz` chunks.
- **Central Anatomical Registry (`src/components/anatomy/anatomy.ts`)**: Classifies every structure as `FEMALE`, `MALE`, `SHARED`, or `UNKNOWN` and enforces `resolvePartVisibility` before layer toggles, search, isolation, or exploded views.
- **Prioritized Progressive Streaming (`src/components/anatomy/AnatomyScene.tsx`)**: Loads `integumentary` (Skin) and `skeletal` chunks first so the body renders immediately while internal systems stream in the background.
- **Controls & Modes**: `Surface`, `Muscle`, `Skeletal`, `Organ` (with translucent body framing), `All`, **X-Ray / Skin Opacity slider (`10%–95%`)**, **Age Group (`Child`, `Young Adult`, `Adult`, `Senior`)**, **Front / Back / Left / Right / 3/4** camera views, **Isolate**, **Explode**, and **Consult Specialist** booking link.

### 2. Authentication, Gender Sync & Clinical Governance
- **Role-Based Access**: Dedicated portals for **Patients** (`/dashboard`), **Doctors** (`/doctor-portal`, `/doctor/appointments`, `/doctor/patients`, `/doctor/articles`), and **Admins** (`/admin`).
- **Profile & Gender Persistence**: Captures `gender_identity`, `anatomy_profile`, `age_group`, `dob` (calendar date picker), and `preferred_language` in Supabase Auth `user_metadata`, `website.user_anatomy_profiles` (RLS-protected), and `/api/anatomy-profile`.
- **Clinician Verification & Article Review**: Doctors register via `/register/doctor` with medical document uploads (`/api/doctors/upload-document`) and submit articles (`/doctor/articles`); admins inspect documents and approve/reject clinicians and articles in `/admin`.

### 3. Multilingual Website (7 languages, draft)
- The website is available in English, Hindi, Bengali, Marathi, Telugu, Tamil and Gujarati. The translations are AI-drafted and **not yet reviewed by people**; medical, consent and emergency wording stays in English until it is.
- A language can be chosen before sign-in and is kept in the browser, then in the patient profile. Other listed languages can be saved but do not translate the website. See [docs/LANGUAGE_SUPPORT.md](docs/LANGUAGE_SUPPORT.md) for what is implemented, demo, incomplete and planned.

---

## Project Structure

```text
aethriz-website/
├── public/
│   ├── brand/                 # Official AETHRIZ emblems & logos
│   └── models/                # Male (body-0..14.bin.gz) & Female (female-0..21.bin.gz) atlases
├── scripts/
│   └── validate-anatomy-sex.mjs
├── src/
│   ├── app/                   # Next.js App Router pages & /api/* route handlers
│   ├── components/
│   │   ├── anatomy/           # AnatomyScene, Hero3DAtlas, DashboardBodyMap3D, registry
│   │   ├── ai/                # CreditBadge, UpgradeModal, HealthLifestylePanel
│   │   ├── auth/              # MobileOtpSection, DoctorPendingConfirmation
│   │   ├── i18n/              # LanguagePicker, LanguageNotice, SafetyText
│   │   ├── landing/           # BioNeuralCanvas, ContactSection, simulators
│   │   └── navigation/        # PatientNavbar, DoctorNavbar, FloatingNavbar, Footer
│   ├── context/               # AuthContext
│   └── lib/                   # auth, adminAuth, data, patientStore, supabase helpers
└── supabase/
    ├── functions/             # Deno Edge Functions (ai-chat, food-scan, health-analysis, etc.)
    └── migrations/            # PostgreSQL schema & RLS policies
```

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env` and fill in your Supabase URL, publishable/anon key, and optional secret keys:
```bash
cp .env.example .env
```

### 3. Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Verification & Type Check
```bash
node scripts/validate-anatomy-sex.mjs
npx tsc --noEmit
```

---

## Attribution & Licensing
- **3D Female & Male Anatomical Atlases**: Derived from **Human Reference Atlas (HuBMAP)** (`CC BY 4.0`) and **BodyParts3D (DBCLS)** (`CC BY-SA 2.1 JP`). See [public/models/FEMALE_ATTRIBUTION.md](public/models/FEMALE_ATTRIBUTION.md).
- **Platform**: Aethriz AI Healthcare And Advanced Research Private Limited (`aethriz.ai@gmail.com`).
