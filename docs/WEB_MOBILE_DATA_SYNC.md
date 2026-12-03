# AETHRIZ — Web & Mobile Data Synchronization & Architecture

## 1. Database Isolation & Shared Account Architecture
- **Shared Supabase Account / Project**: Web and Mobile (`Aethriz-mobile-application`) share the same Supabase Auth (`auth.users`) identity layer while isolating web-specific clinical tables inside the `website` PostgreSQL schema (`supabase/website_schema.sql`) and mobile tables in `public`.
- **One Email, One User**: Enforced across `auth.users` and `website.users` (`LOWER(email)` unique index) via `POST /api/auth/check-email`.

## 2. Core Clinical Tables & Perspectives
| Table | Owner / Writer | Readers | Purpose |
| :--- | :--- | :--- | :--- |
| `website.users` | `/api/auth/sync-credentials` | Auth & Admin (`/api/admin/data`) | Role (`patient`, `doctor`, `admin`, `nurse`) and status (`active`, `suspended`). |
| `website.user_profiles` | Patient (`/profile`, `/register`) | Patient, Doctor (via booking), Admin | Name, phone, DOB, gender, address, avatar. |
| `website.doctor_profiles` | Doctor (`/doctor/join`, `/signup`) | Public (`/doctors`, `/booking`) when `verification_status = 'verified'`; Admin | Credentials, registration no., bio, availability, verification status (`pending` / `verified` / `rejected`). |
| `website.health_details` | Patient (`/health-check-in`) | Patient, Food Scanner, Doctor (via booking) | Height, weight, BP, sugar levels, diet preference, activity level, lifestyle JSON. |
| `website.appointments` | Patient (`/booking`) | Patient, Doctor (`/doctor/appointments`, `/doctor-portal`) | Consultation bookings with attached patient details & AI health report summary. |
| `website.articles` & `article_reviews` | Doctor (`/stories`) | Public (`/stories`) when `status = 'published'`; Admin | Clinical articles with `cover_image` photo review and admin approval/rejection. |

## 3. Shared Web ↔ Mobile Data Contracts
1. **Identity (`auth.users`)**: A user registering on Web or Mobile uses the same Supabase Auth UUID (`auth.uid()`).
2. **Appointments & Clinical Bookings**: Both platforms read/write `appointments` using `patient_id`, `doctor_id`, `doctor_name`, `time_slot`, `status`, and `notes`.
3. **AI Credits & Wellness Logs**: Shared via `supabase/migrations/20261127000001_aethriz_ai_backend.sql` (`user_credits`, `health_analyses`, `food_scans`).
