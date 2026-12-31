/** Seed data for the fake Supabase server. Long names and values are deliberate: they stress the layout. */
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (days, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const stamp = (days = -20) => ({ created_at: at(days), updated_at: at(days) });

export const ACCOUNTS = {
  patient: { id: uid(1), phone: "910000000000", email: "patient@example.test", password: "e2e-patient-pass", role: "patient", name: "Venkatanarasimharajuvaripeta Subramaniam" },
  doctor: { id: uid(2), email: "doctor@example.test", password: "e2e-doctor-pass", role: "doctor", name: "Dr. Anneliese Wolfeschlegelstein" },
  // A patient nothing else uses, for tests that suspend an account.
  sparePatient: { id: uid(405), email: "averylongpatientmailbox.number5@longdomain.example.test", password: "e2e-spare-pass", role: "patient", name: "Test Patient 6" },
  leavingDoctor: { id: uid(203), email: "doctor3@example.test", password: "e2e-spare-pass", role: "doctor", name: "Dr. Test Clinician 4" },
  // A second clinician, for tests that change a doctor's own settings.
  spareDoctor: { id: uid(204), email: "spare.doctor@example.test", password: "e2e-spare-pass", role: "doctor", name: "Dr. Test Clinician 5" },
};
export const ADMIN = { email: "admin@example.test", password: "e2e-admin-pass" };

const long = "Averyveryverylongunbrokenclinicalidentifierthatmustwrapinsteadofoverflowing";
const specialties = ["Cardiology", "Obstetrics & Gynaecology", "Dermatology", "General Medicine", "Neurology", "Paediatrics"];

const doctors = specialties.map((specialization, i) => ({
  id: uid(100 + i),
  user_id: i === 0 ? ACCOUNTS.doctor.id : uid(200 + i),
  name: i === 0 ? ACCOUNTS.doctor.name : `Dr. Test Clinician ${i + 1}`,
  specialization,
  qualification: "MBBS, MD (Internal Medicine), DM, Fellowship in Interventional Care",
  experience: 6 + i,
  registration_no: `E2E-REG-2019-00${i}`,
  bio: "Focuses on preventive care, long-term condition management and clear communication with patients and families.",
  availability: {
    hospital: "Test Institute of Medical Sciences and Research Centre",
    location: "Bhubaneswar, Odisha",
    languages: ["English", "हिन्दी", "ଓଡ଼ିଆ", "தமிழ்"],
    videoFee: 800,
    clinicFee: 1200,
    scheduleSlots: ["09:00 AM", "10:00 AM", "11:30 AM", "02:00 PM", "04:30 PM", "06:00 PM"],
    rating: 4.8,
    reviewCount: 2,
    reviews: [{ id: `r${i}`, rating: 5, feedback: "Listened carefully and explained every step.", patientLabel: "Patient", createdAt: at(-4) }],
  },
  profile_image: null,
  verification_status: i === 5 ? "pending" : "verified",
  ...stamp(),
}));

const patients = Array.from({ length: 6 }, (_, i) => ({
  id: uid(300 + i),
  user_id: i === 0 ? ACCOUNTS.patient.id : uid(400 + i),
  name: i === 0 ? ACCOUNTS.patient.name : `Test Patient ${i + 1}`,
  email: i === 0 ? ACCOUNTS.patient.email : `averylongpatientmailbox.number${i}@longdomain.example.test`,
}));
const other = { diet: "Vegetarian", goals: ["Improve sleep quality", "Manage blood pressure", "Lose weight"], ageGroup: "adult", activity: "Moderate", sleepHours: 7, language: "English" };

export const tables = {
  users: [
    ...patients.map((p) => ({ id: p.user_id, email: p.email, role: "user", status: "active", ...stamp() })),
    ...doctors.map((d, i) => ({ id: d.user_id, email: i ? `doctor${i}@example.test` : ACCOUNTS.doctor.email, role: "doctor", status: "active", ...stamp() })),
  ],
  user_profiles: patients.map((p) => ({ id: p.id, user_id: p.user_id, name: p.name, phone: "+910000000000", dob: "1990-04-12", gender: "Female", address: `Flat 12, ${long}, Cuttack`, profile_image: null, ...stamp() })),
  health_details: patients.map((p, i) => ({ id: uid(500 + i), user_id: p.user_id, height: 165, weight: 64, bp: i % 2 ? "148/96" : "118/76", medical_history: `Hypertension, seasonal asthma, ${long}`, allergies: "Penicillin, peanuts", other_details: JSON.stringify(other), ...stamp() })),
  patients: patients.map((p, i) => ({ id: uid(600 + i), user_id: p.user_id, full_name: p.name, email: p.email, phone: "+910000000000", dob: "1990-04-12", gender: "Female", address: "Cuttack", age_group: "adult", age_cohort: "Adult", diet: other.diet, goals: other.goals, activity: other.activity, sleep_hours: 7, preferred_language: "English", height: 165, weight: 64, bp: i % 2 ? "148/96" : "118/76", medical_history: "Hypertension", allergies: "Penicillin", profile_image: null, other_details: other, ...stamp() })),
  doctor_profiles: doctors,
  appointments: Array.from({ length: 12 }, (_, i) => ({
    id: uid(700 + i),
    patient_id: patients[i % 3].user_id,
    doctor_id: doctors[i % 2].id,
    appointment_date: at(i - 3, 9 + (i % 8)),
    status: ["confirmed", "completed", "pending", "cancelled"][i % 4],
    type: i % 3 ? "online" : "offline",
    notes: i % 2 ? `Follow-up on ${long}` : "Intermittent chest tightness after exercise",
    ...stamp(-6),
  })),
  articles: Array.from({ length: 8 }, (_, i) => ({
    id: uid(800 + i),
    doctor_id: doctors[i % 3].id,
    title: i ? `Understanding blood pressure, part ${i}` : `A long guide to ${long} and everyday heart health`,
    content: "Regular movement, sleep and a balanced diet all contribute to healthier readings.\n\n".repeat(8),
    category: ["Heart", "Nutrition", "Sleep"][i % 3],
    status: ["published", "published", "pending", "rejected"][i % 4],
    cover_image: null,
    ...stamp(-i - 1),
  })),
  article_reviews: [],
  audit_logs: Array.from({ length: 10 }, (_, i) => ({ id: uid(900 + i), actor_id: uid(9), actor_role: "admin", action: "doctor_verification_updated", target_table: "doctor_profiles", target_id: uid(100 + i), metadata: {}, created_at: at(-i) })),
  dev_sms_logs: [{ id: uid(950), phone: "+910000000000", created_at: at(-1) }],
  user_anatomy_profiles: [],
};
