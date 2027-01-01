export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DoctorPublicReview = {
  id: string;
  rating: number;
  feedback: string;
  patientLabel: string;
  createdAt: string;
};

export type DoctorAvailability = {
  daysOff?: number[];
  isAvailable?: boolean;
  doctorPaused?: boolean;
  hospital?: string;
  location?: string;
  languages?: string[];
  videoFee?: number;
  clinicFee?: number;
  scheduleSlots?: string[];
  rating?: number;
  reviewCount?: number;
  reviews?: DoctorPublicReview[];
  document?: string;
  documentPath?: string;
  documentMime?: string;
  documentUrl?: string;
  documentUploadedAt?: string;
  [key: string]: unknown;
};

export type WebsiteUserRow = {
  id: string;
  email: string;
  role: "user" | "patient" | "doctor" | "admin" | "nurse";
  status: string;
  created_at: string;
  updated_at: string;
};

export type UserProfileRow = {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  dob: string | null;
  gender: string;
  address: string;
  profile_image: string | null;
  created_at: string;
  updated_at: string;
};

export type DoctorProfileRow = {
  id: string;
  user_id: string;
  name: string;
  specialization: string;
  qualification: string;
  experience: number;
  registration_no: string;
  bio: string;
  availability: DoctorAvailability | Json;
  profile_image: string | null;
  verification_status: "pending" | "verified" | "rejected";
  created_at: string;
  updated_at: string;
};

export type HealthDetailsRow = {
  id: string;
  user_id: string;
  height: number | null;
  weight: number | null;
  bp: string | null;
  medical_history: string | null;
  allergies: string | null;
  other_details: string | null;
  created_at: string;
  updated_at: string;
};

export type AppointmentRow = {
  id: string;
  patient_id: string;
  doctor_id: string;
  appointment_date: string;
  status:
    | "pending"
    | "confirmed"
    | "waiting_for_doctor"
    | "in_progress"
    | "temporarily_disconnected"
    | "reschedule_requested"
    | "rescheduled"
    | "completed"
    | "cancelled";
  type: "online" | "offline";
  notes: string;
  cancel_reason?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  created_at: string;
  updated_at: string;
};

export type ArticleRow = {
  id: string;
  doctor_id: string | null;
  title: string;
  content: string;
  category: string;
  status: "pending" | "published" | "rejected";
  cover_image: string | null;
  created_at: string;
  updated_at: string;
};

export type ArticleReviewRow = {
  id: string;
  article_id: string;
  reviewer_id: string | null;
  decision: string | null;
  notes: string | null;
  created_at: string;
};

export type AuditLogRow = {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  target_table: string | null;
  target_id: string | null;
  metadata: Json;
  created_at: string;
};

export type DevSmsLogRow = {
  id: string;
  phone: string;
  otp: string;
  created_at: string;
};

export type PatientDbRow = {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  dob: string | null;
  gender: string | null;
  address: string | null;
  age_group: string | null;
  age_cohort: string | null;
  diet: string | null;
  goals: string[];
  activity: string | null;
  sleep_hours: number | null;
  preferred_language: string | null;
  height: number | null;
  weight: number | null;
  bp: string | null;
  medical_history: string | null;
  allergies: string | null;
  profile_image: string | null;
  other_details: Json;
  created_at: string;
  updated_at: string;
};

export type UserAnatomyProfileRow = {
  user_id: string;
  role: "patient" | "doctor" | "admin";
  gender_identity: string | null;
  anatomy_profile: "male" | "female" | null;
  age_group: "child" | "young" | "adult" | "senior";
  anatomy_preferences: Json;
  created_at: string;
  updated_at: string;
};

export type WebsiteDatabase = {
  website: {
    Tables: {
      users: {
        Row: WebsiteUserRow;
        Insert: {
          id: string;
          email: string;
          role?: WebsiteUserRow["role"];
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<WebsiteUserRow>;
        Relationships: [];
      };
      user_profiles: {
        Row: UserProfileRow;
        Insert: {
          id?: string;
          user_id: string;
          name?: string;
          phone?: string;
          dob?: string | null;
          gender?: string;
          address?: string;
          profile_image?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<UserProfileRow>;
        Relationships: [];
      };
      doctor_profiles: {
        Row: DoctorProfileRow;
        Insert: {
          id?: string;
          user_id: string;
          name?: string;
          specialization?: string;
          qualification?: string;
          experience?: number;
          registration_no?: string;
          bio?: string;
          availability?: DoctorAvailability | Json;
          profile_image?: string | null;
          verification_status?: DoctorProfileRow["verification_status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<DoctorProfileRow>;
        Relationships: [];
      };
      health_details: {
        Row: HealthDetailsRow;
        Insert: {
          id?: string;
          user_id: string;
          height?: number | null;
          weight?: number | null;
          bp?: string | null;
          medical_history?: string | null;
          allergies?: string | null;
          other_details?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<HealthDetailsRow>;
        Relationships: [];
      };
      appointments: {
        Row: AppointmentRow;
        Insert: {
          id?: string;
          patient_id: string;
          doctor_id: string;
          appointment_date: string;
          status?: AppointmentRow["status"];
          type?: AppointmentRow["type"];
          notes?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<AppointmentRow>;
        Relationships: [];
      };
      articles: {
        Row: ArticleRow;
        Insert: {
          id?: string;
          doctor_id?: string | null;
          title: string;
          content: string;
          category?: string;
          status?: ArticleRow["status"];
          cover_image?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<ArticleRow>;
        Relationships: [];
      };
      article_reviews: {
        Row: ArticleReviewRow;
        Insert: {
          id?: string;
          article_id: string;
          reviewer_id?: string | null;
          decision?: string | null;
          notes?: string | null;
          created_at?: string;
        };
        Update: Partial<ArticleReviewRow>;
        Relationships: [];
      };
      audit_logs: {
        Row: AuditLogRow;
        Insert: {
          id?: string;
          actor_id?: string | null;
          actor_role?: string | null;
          action: string;
          target_table?: string | null;
          target_id?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: Partial<AuditLogRow>;
        Relationships: [];
      };
      dev_sms_logs: {
        Row: DevSmsLogRow;
        Insert: {
          id?: string;
          phone: string;
          otp: string;
          created_at?: string;
        };
        Update: Partial<DevSmsLogRow>;
        Relationships: [];
      };
      patients: {
        Row: PatientDbRow;
        Insert: {
          id?: string;
          user_id: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          dob?: string | null;
          gender?: string | null;
          address?: string | null;
          age_group?: string | null;
          age_cohort?: string | null;
          diet?: string | null;
          goals?: string[];
          activity?: string | null;
          sleep_hours?: number | null;
          preferred_language?: string | null;
          height?: number | null;
          weight?: number | null;
          bp?: string | null;
          medical_history?: string | null;
          allergies?: string | null;
          profile_image?: string | null;
          other_details?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<PatientDbRow>;
        Relationships: [];
      };
      user_anatomy_profiles: {
        Row: UserAnatomyProfileRow;
        Insert: {
          user_id: string;
          role?: "patient" | "doctor" | "admin";
          gender_identity?: string | null;
          anatomy_profile?: "male" | "female" | null;
          age_group?: "child" | "young" | "adult" | "senior";
          anatomy_preferences?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<UserAnatomyProfileRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};
