import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";
import type { DoctorAvailability, Json } from "@backend/lib/supabase/database.types";
import type { ParsedPatientOtherDetails } from "@backend/lib/data";

interface AdminUserRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  gender: string;
  dob: string | null;
  address: string;
  diet: string;
  goals: string[];
  language: string;
  medicalHistory: string;
  bp: string;
  status: string;
  createdAt: string | null;
}

interface AdminDoctorRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  specialization: string;
  qualification: string;
  experience: number;
  registrationNo: string;
  bio: string;
  hospital: string;
  location: string;
  languages: string[];
  videoFee: number;
  clinicFee: number;
  documentName: string;
  documentPath: string;
  documentMime: string;
  documentUploadedAt: string | null;
  isAvailable: boolean;
  verificationStatus: "pending" | "verified" | "rejected";
  statusLabel: "Unverified" | "Verified" | "Declined";
  createdAt: string | null;
}

interface AdminArticleRow {
  id: string;
  doctorId: string;
  authorName: string;
  authorEmail: string;
  authorSpecialization: string;
  authorRegNo: string;
  authorVerificationStatus: "pending" | "verified" | "rejected";
  title: string;
  content: string;
  category: string;
  status: "pending" | "published" | "rejected";
  coverImage: string | null;
  createdAt: string;
  updatedAt: string;
  latestReview: {
    decision: string | null;
    notes: string | null;
    createdAt: string;
  } | null;
}

interface AdminAuditRow {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetTable: string;
  targetId: string;
  createdAt: string;
}

interface AdminAppointmentRow {
  id: string;
  patientName: string;
  patientEmail: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string;
  scheduledAt: string;
  status: string;
  notes: string;
  createdAt: string;
}

interface AdminTeamApplicationRow {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  licenseNo: string;
  hospitalAffiliation: string;
  yearsExperience: string;
  cvFileName: string;
  statement: string;
  createdAt: string;
}

interface AdminContactInquiryRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  createdAt: string;
}

interface TrialMonitorRow {
  phone: string;
  otpRequests: number;
  lastRequestedAt: string;
}

function getMetadataString(meta: Record<string, unknown> | undefined, key: string): string {
  const val = meta?.[key];
  return typeof val === "string" ? val : "";
}

function parseAvailability(avail: DoctorAvailability | Json): DoctorAvailability {
  if (typeof avail === "object" && avail !== null && !Array.isArray(avail)) {
    return avail as DoctorAvailability;
  }
  return {};
}

export async function GET(req: NextRequest) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in as Administrator." },
      { status: 401 }
    );
  }

  try {
    const supabaseAdmin = getSupabaseAdminClient();

    const [
      usersRes,
      userProfilesRes,
      healthRes,
      doctorProfilesRes,
      authUsersRes,
      articlesRes,
      reviewsRes,
      auditRes,
      appointmentsRes,
      smsLogsRes,
      patientsRes,
      submissionsRes,
    ] = await Promise.all([
      supabaseAdmin
        .from("users")
        .select("id, email, role, status, created_at")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("user_profiles")
        .select("id, user_id, name, phone, dob, gender, address, profile_image, created_at")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("health_details")
        .select("user_id, height, weight, bp, medical_history, allergies, other_details, updated_at"),
      supabaseAdmin
        .from("doctor_profiles")
        .select(
          "id, user_id, name, specialization, qualification, experience, registration_no, bio, availability, profile_image, verification_status, created_at"
        )
        .order("created_at", { ascending: false }),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 }).catch(() => ({ data: { users: [] } })),
      supabaseAdmin
        .from("articles")
        .select("id, doctor_id, title, content, category, status, cover_image, created_at, updated_at")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("article_reviews")
        .select("id, article_id, decision, notes, created_at")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("audit_logs")
        .select("id, actor_id, actor_role, action, target_table, target_id, metadata, created_at")
        .order("created_at", { ascending: false })
        .limit(60),
      supabaseAdmin
        .from("appointments")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1000),
      supabaseAdmin
        .from("dev_sms_logs")
        .select("id, phone, created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("patients")
        .select("*")
        .order("updated_at", { ascending: false }),
      // Fetched on their own, so newer log entries can never push an enquiry out of view.
      supabaseAdmin
        .from("audit_logs")
        .select("id, actor_id, action, target_id, metadata, created_at")
        .in("action", ["team_application_submitted", "contact_inquiry_submitted"])
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);

    if (doctorProfilesRes.error) {
      throw new Error(doctorProfilesRes.error.message);
    }
    if (userProfilesRes.error) {
      throw new Error(userProfilesRes.error.message);
    }

    const dbUsers = usersRes.data || [];
    const authUsers = authUsersRes?.data?.users || [];
    const userMap = new Map(dbUsers.map((u) => [u.id, u]));
    const authUserMap = new Map(authUsers.map((au) => [au.id, au]));
    const healthMap = new Map((healthRes.data || []).map((h) => [h.user_id, h]));
    const patientsMap = new Map(
      ((patientsRes.data || []) as Array<Record<string, unknown>>).map((p) => [
        String(p.user_id || p.id),
        p,
      ])
    );

    const doctorUserIds = new Set(
      (doctorProfilesRes.data || []).map((d) => d.user_id).filter(Boolean)
    );

    // 1. Build User (Patients) Directory from user_profiles + users + health_details
    const seenUserIds = new Set<string>();
    const formattedUsers: AdminUserRow[] = [];

    (userProfilesRes.data || []).forEach((up) => {
      if (up.user_id) seenUserIds.add(up.user_id);
      const uRec = userMap.get(up.user_id);
      const auRec = authUserMap.get(up.user_id);
      const hd = healthMap.get(up.user_id);

      let parsedOther: ParsedPatientOtherDetails = {};
      if (hd?.other_details) {
        try {
          parsedOther =
            typeof hd.other_details === "string"
              ? (JSON.parse(hd.other_details) as ParsedPatientOtherDetails)
              : (hd.other_details as ParsedPatientOtherDetails);
        } catch {
          parsedOther = {};
        }
      }

      const pRec = patientsMap.get(up.user_id);
      formattedUsers.push({
        id: up.id,
        userId: up.user_id,
        name: String(pRec?.full_name || up.name || getMetadataString(auRec?.user_metadata, "name") || "Registered User"),
        email: String(pRec?.email || uRec?.email || auRec?.email || getMetadataString(auRec?.user_metadata, "email") || "—"),
        phone: String(pRec?.phone || up.phone || auRec?.phone || "—"),
        gender: String(pRec?.gender || up.gender || "—"),
        dob: (pRec?.dob as string | null) || up.dob || null,
        address: String(pRec?.address || up.address || "—"),
        diet: String(pRec?.diet || parsedOther.diet || "—"),
        goals: Array.isArray(pRec?.goals) && (pRec.goals as string[]).length > 0
          ? (pRec.goals as string[])
          : Array.isArray(parsedOther.goals)
            ? parsedOther.goals
            : [],
        language: String(pRec?.preferred_language || parsedOther.language || "English"),
        medicalHistory: String(pRec?.medical_history || hd?.medical_history || ""),
        bp: String(pRec?.bp || hd?.bp || ""),
        status: uRec?.status || "active",
        createdAt: up.created_at || uRec?.created_at || null,
      });
    });

    // Also include any role='user' accounts in website.users that lack a user_profiles row
    dbUsers.forEach((u) => {
      if (
        u.role === "user" &&
        !seenUserIds.has(u.id) &&
        !doctorUserIds.has(u.id)
      ) {
        const auRec = authUserMap.get(u.id);
        formattedUsers.push({
          id: u.id,
          userId: u.id,
          name: getMetadataString(auRec?.user_metadata, "name") || u.email?.split("@")[0] || "User",
          email: u.email || "—",
          phone: auRec?.phone || "—",
          gender: "—",
          dob: null,
          address: "—",
          diet: "—",
          goals: [],
          language: "English",
          medicalHistory: "",
          bp: "",
          status: u.status || "active",
          createdAt: u.created_at,
        });
      }
    });

    // 2. Build Doctor Directory from doctor_profiles + users
    const formattedDoctors: AdminDoctorRow[] = (doctorProfilesRes.data || []).map((doc) => {
      const uRec = userMap.get(doc.user_id);
      const auRec = authUserMap.get(doc.user_id);
      const avail = parseAvailability(doc.availability);

      const rawStatus = doc.verification_status || "pending";
      const uiStatus =
        rawStatus === "verified"
          ? "Verified"
          : rawStatus === "rejected"
            ? "Declined"
            : "Unverified";

      return {
        id: doc.id,
        userId: doc.user_id,
        name: doc.name || "Clinician",
        email: uRec?.email || auRec?.email || getMetadataString(auRec?.user_metadata, "email") || "—",
        phone: auRec?.phone || getMetadataString(auRec?.user_metadata, "phone") || "—",
        specialization: doc.specialization || "General Medicine",
        qualification: doc.qualification || "MBBS",
        experience: doc.experience || 0,
        registrationNo: doc.registration_no || "—",
        bio: doc.bio || "",
        hospital: avail.hospital || avail.location || "Teleconsult & Clinic",
        location: avail.location || avail.hospital || "India",
        languages: Array.isArray(avail.languages) ? avail.languages : ["English"],
        videoFee: avail.videoFee ?? 800,
        clinicFee: avail.clinicFee ?? 1000,
        documentName: avail.document || "",
        documentPath: avail.documentPath || "",
        documentMime: avail.documentMime || "",
        documentUploadedAt: avail.documentUploadedAt || null,
        isAvailable:
          typeof (avail as Record<string, unknown>).isAvailable === "boolean"
            ? Boolean((avail as Record<string, unknown>).isAvailable)
            : rawStatus === "verified",
        verificationStatus: rawStatus, // 'pending' | 'verified' | 'rejected'
        statusLabel: uiStatus, // 'Unverified' | 'Verified' | 'Declined'
        createdAt: doc.created_at,
      };
    });

    // 3. Doctor Requests = unverified doctors awaiting review ('pending')
    const doctorRequests = formattedDoctors.filter(
      (d) => d.verificationStatus === "pending"
    );

    const verifiedDoctorsCount = formattedDoctors.filter(
      (d) => d.verificationStatus === "verified"
    ).length;
    const unverifiedDoctorsCount = doctorRequests.length;
    const declinedDoctorsCount = formattedDoctors.filter(
      (d) => d.verificationStatus === "rejected"
    ).length;

    // 4. Build Articles Directory & Review Queue
    const doctorLookup = new Map<string, AdminDoctorRow>();
    formattedDoctors.forEach((doc) => {
      doctorLookup.set(doc.id, doc);
      if (doc.userId) doctorLookup.set(doc.userId, doc);
    });

    const latestReviewMap = new Map<
      string,
      { decision: string | null; notes: string | null; createdAt: string }
    >();
    (reviewsRes.data || []).forEach((rev) => {
      if (!latestReviewMap.has(rev.article_id)) {
        latestReviewMap.set(rev.article_id, {
          decision: rev.decision,
          notes: rev.notes,
          createdAt: rev.created_at,
        });
      }
    });

    const formattedArticles: AdminArticleRow[] = (articlesRes.data || []).map((art) => {
      const author = art.doctor_id ? doctorLookup.get(art.doctor_id) : undefined;
      return {
        id: art.id,
        doctorId: art.doctor_id || "",
        authorName: author?.name || "AETHRIZ Clinician",
        authorEmail: author?.email || "—",
        authorSpecialization: author?.specialization || "Clinical Contributor",
        authorRegNo: author?.registrationNo || "—",
        authorVerificationStatus: author?.verificationStatus || "pending",
        title: art.title,
        content: art.content,
        category: art.category || "General health",
        status: art.status || "pending",
        coverImage: art.cover_image || null,
        createdAt: art.created_at,
        updatedAt: art.updated_at,
        latestReview: latestReviewMap.get(art.id) || null,
      };
    });

    const pendingArticles = formattedArticles.filter((a) => a.status === "pending");
    const publishedArticlesCount = formattedArticles.filter((a) => a.status === "published").length;
    const rejectedArticlesCount = formattedArticles.filter((a) => a.status === "rejected").length;

    const auditLogs: AdminAuditRow[] = (auditRes.data || []).map((log) => ({
      id: log.id,
      actorId: log.actor_id || "system",
      actorRole: log.actor_role || "admin",
      action: log.action,
      targetTable: log.target_table || "",
      targetId: log.target_id || "",
      createdAt: log.created_at,
    }));

    const teamApplications: AdminTeamApplicationRow[] = [];
    const contactInquiries: AdminContactInquiryRow[] = [];
    (submissionsRes.data || []).forEach((log) => {
      const meta =
        typeof log.metadata === "object" &&
        log.metadata !== null &&
        !Array.isArray(log.metadata)
          ? (log.metadata as Record<string, unknown>)
          : {};
      if (log.action === "team_application_submitted") {
        teamApplications.push({
          id: log.id,
          fullName: getMetadataString(meta, "fullName") || log.actor_id || "Applicant",
          email: getMetadataString(meta, "email") || log.actor_id || "—",
          phone: getMetadataString(meta, "phone") || "—",
          role: getMetadataString(meta, "role") || "Clinical Specialist",
          licenseNo: getMetadataString(meta, "licenseNo") || log.target_id || "—",
          hospitalAffiliation: getMetadataString(meta, "hospitalAffiliation") || "—",
          yearsExperience: getMetadataString(meta, "yearsExperience") || "—",
          cvFileName: getMetadataString(meta, "cvFileName") || "",
          statement: getMetadataString(meta, "statement") || "",
          createdAt: log.created_at,
        });
      } else if (log.action === "contact_inquiry_submitted") {
        contactInquiries.push({
          id: log.id,
          name: getMetadataString(meta, "name") || log.actor_id || "Visitor",
          email: getMetadataString(meta, "email") || log.actor_id || "—",
          phone: getMetadataString(meta, "phone") || "—",
          subject: getMetadataString(meta, "subject") || "General Inquiry",
          message: getMetadataString(meta, "message") || "",
          createdAt: log.created_at,
        });
      }
    });

    const userLookup = new Map<string, AdminUserRow>();
    formattedUsers.forEach((u) => {
      userLookup.set(u.userId, u);
      userLookup.set(u.id, u);
    });

    const appointments: AdminAppointmentRow[] = ((appointmentsRes.data || []) as Array<Record<string, unknown>>).map((appt) => {
      const pid = String(appt.patient_id || appt.user_id || "");
      const docId = String(appt.doctor_id || "");
      const pat = pid ? userLookup.get(pid) : undefined;
      const doc = docId ? doctorLookup.get(docId) : undefined;
      return {
        id: String(appt.id || ""),
        patientName: pat?.name || "Patient",
        patientEmail: pat?.email || "—",
        doctorId: docId,
        doctorName: doc?.name || "Assigned Clinician",
        doctorSpecialization: doc?.specialization || "Consultation",
        scheduledAt: String(appt.appointment_date || appt.scheduled_at || appt.created_at || ""),
        status: String(appt.status || "scheduled"),
        notes: String(appt.notes || ""),
        createdAt: String(appt.created_at || ""),
      };
    });

    const smsCounts = new Map<string, { count: number; lastRequestedAt: string }>();
    (smsLogsRes.data || []).forEach((row) => {
      const key = row.phone || "unknown";
      const existing = smsCounts.get(key);
      if (!existing) {
        smsCounts.set(key, { count: 1, lastRequestedAt: row.created_at });
      } else {
        existing.count += 1;
      }
    });
    const trialAbuseSignals: TrialMonitorRow[] = Array.from(smsCounts.entries())
      .map(([phone, info]) => ({
        phone,
        otpRequests: info.count,
        lastRequestedAt: info.lastRequestedAt,
      }))
      .sort((a, b) => b.otpRequests - a.otpRequests)
      .slice(0, 15);

    return NextResponse.json({
      success: true,
      users: formattedUsers,
      doctors: formattedDoctors,
      doctorRequests,
      articles: formattedArticles,
      pendingArticles,
      auditLogs,
      appointments,
      teamApplications,
      contactInquiries,
      trialAbuseSignals,
      stats: {
        totalUsers: formattedUsers.length,
        totalDoctors: formattedDoctors.length,
        verifiedDoctors: verifiedDoctorsCount,
        unverifiedDoctors: unverifiedDoctorsCount,
        declinedDoctors: declinedDoctorsCount,
        totalArticles: formattedArticles.length,
        pendingArticles: pendingArticles.length,
        publishedArticles: publishedArticlesCount,
        rejectedArticles: rejectedArticlesCount,
        totalAppointments: appointments.length,
        totalTeamApplications: teamApplications.length,
        totalContactInquiries: contactInquiries.length,
      },
    });
  } catch (err: unknown) {
    console.error("[Admin Data API Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to fetch admin data.") },
      { status: 500 }
    );
  }
}

