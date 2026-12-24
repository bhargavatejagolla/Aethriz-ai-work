import type { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import {
  parseAppointmentNotes,
  serializeAppointmentNotes,
  shouldTriggerWaitingAlert,
  RESCHEDULED_NOTIFICATION_MESSAGE,
} from "@/lib/appointmentAttendance";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdminClient>;

export interface AppNotification {
  id: string;
  appointmentId: string | null;
  recipientUserId: string;
  recipientRole: "patient" | "doctor" | "admin";
  type:
    | "patient_waiting"
    | "reschedule_requested"
    | "appointment_rescheduled"
    | "appointment_cancelled"
    | "appointment_confirmed"
    | "appointment_completed";
  priority: "high" | "normal" | "low";
  title: string;
  message: string;
  actionUrl: string | null;
  metadata: Record<string, unknown>;
  isRead: boolean;
  isDismissed: boolean;
  isResolved: boolean;
  createdAt: string;
}

const AUDIT_ACTION_NOTIF = "consultation_notification";
const AUDIT_ACTION_STATE = "consultation_notification_state";

async function tableAvailable(supabaseAdmin: SupabaseAdmin): Promise<boolean> {
  const { error } = await supabaseAdmin
    .from("consultation_notifications" as "audit_logs")
    .select("id")
    .limit(1);
  return !error;
}

export async function createConsultationNotification(
  supabaseAdmin: SupabaseAdmin,
  input: {
    appointmentId?: string | null;
    recipientUserId: string;
    recipientRole: "patient" | "doctor" | "admin";
    type: AppNotification["type"];
    priority?: "high" | "normal" | "low";
    title: string;
    message: string;
    dedupeKey?: string;
    actionUrl?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<AppNotification | null> {
  if (!input.recipientUserId) return null;
  const nowIso = new Date().toISOString();

  // Dedupe check via audit_logs fallback or native table
  if (await tableAvailable(supabaseAdmin)) {
    const payload = {
      appointment_id: input.appointmentId || null,
      recipient_user_id: input.recipientUserId,
      recipient_role: input.recipientRole,
      type: input.type,
      priority: input.priority || "high",
      title: input.title,
      message: input.message,
      dedupe_key: input.dedupeKey || null,
      action_url: input.actionUrl || null,
      metadata: input.metadata || {},
      is_read: false,
      is_dismissed: false,
      is_resolved: false,
      created_at: nowIso,
    };
    const { data, error } = await supabaseAdmin
      .from("consultation_notifications" as "audit_logs")
      .upsert(payload as never, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select()
      .maybeSingle();
    if (!error && data) {
      const row = data as unknown as Record<string, unknown>;
      return {
        id: String(row.id),
        appointmentId: row.appointment_id ? String(row.appointment_id) : null,
        recipientUserId: String(row.recipient_user_id),
        recipientRole: row.recipient_role as AppNotification["recipientRole"],
        type: row.type as AppNotification["type"],
        priority: row.priority as AppNotification["priority"],
        title: String(row.title),
        message: String(row.message),
        actionUrl: row.action_url ? String(row.action_url) : null,
        metadata: (row.metadata as Record<string, unknown>) || {},
        isRead: Boolean(row.is_read),
        isDismissed: Boolean(row.is_dismissed),
        isResolved: Boolean(row.is_resolved),
        createdAt: String(row.created_at),
      };
    }
    return null;
  }

  // Fallback: persist in website.audit_logs so it works before migration is run
  if (input.dedupeKey) {
    const { data: existing } = await supabaseAdmin
      .from("audit_logs")
      .select("id, metadata")
      .eq("action", AUDIT_ACTION_NOTIF)
      .eq("target_id", input.dedupeKey)
      .limit(1);
    if (existing && existing.length > 0) return null;
  }

  const { data: inserted, error } = await supabaseAdmin
    .from("audit_logs")
    .insert({
      actor_id: input.recipientUserId,
      actor_role: input.recipientRole,
      action: AUDIT_ACTION_NOTIF,
      target_table: "website.appointments",
      target_id: input.dedupeKey || input.appointmentId || input.recipientUserId,
      metadata: {
        appointmentId: input.appointmentId || null,
        recipientUserId: input.recipientUserId,
        recipientRole: input.recipientRole,
        type: input.type,
        priority: input.priority || "high",
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl || null,
        extra: input.metadata || {},
        dedupeKey: input.dedupeKey || null,
      },
    })
    .select("id, created_at")
    .single();

  if (error || !inserted) return null;

  return {
    id: String(inserted.id),
    appointmentId: input.appointmentId || null,
    recipientUserId: input.recipientUserId,
    recipientRole: input.recipientRole,
    type: input.type,
    priority: input.priority || "high",
    title: input.title,
    message: input.message,
    actionUrl: input.actionUrl || null,
    metadata: input.metadata || {},
    isRead: false,
    isDismissed: false,
    isResolved: false,
    createdAt: String(inserted.created_at),
  };
}

export async function resolveNotificationsForAppointment(
  supabaseAdmin: SupabaseAdmin,
  appointmentId: string,
  types?: AppNotification["type"][]
): Promise<void> {
  if (!appointmentId) return;
  const nowIso = new Date().toISOString();

  if (await tableAvailable(supabaseAdmin)) {
    let query = supabaseAdmin
      .from("consultation_notifications" as "audit_logs")
      .update({ is_resolved: true, resolved_at: nowIso } as never)
      .eq("appointment_id" as "target_id", appointmentId)
      .eq("is_resolved" as "action", false as never);
    if (types && types.length > 0) {
      query = query.in("type" as "action", types as never);
    }
    await query;
    return;
  }

  // Fallback via audit_logs state markers
  const { data: notifs } = await supabaseAdmin
    .from("audit_logs")
    .select("id, metadata")
    .eq("action", AUDIT_ACTION_NOTIF)
    .order("created_at", { ascending: false })
    .limit(100);

  const matching = (notifs || []).filter((n) => {
    const m = (n.metadata || {}) as Record<string, unknown>;
    if (m.appointmentId !== appointmentId) return false;
    if (types && types.length > 0 && !types.includes(m.type as AppNotification["type"])) {
      return false;
    }
    return true;
  });

  if (matching.length === 0) return;

  await supabaseAdmin.from("audit_logs").insert(
    matching.map((n) => ({
      actor_id: "system",
      actor_role: "system",
      action: AUDIT_ACTION_STATE,
      target_table: "website.audit_logs",
      target_id: String(n.id),
      metadata: {
        notificationId: String(n.id),
        isResolved: true,
        resolvedAt: nowIso,
      },
    }))
  );
}

/**
 * Checks all active waiting_for_doctor appointments and fires exactly ONE
 * 10-minute waiting alert per continuous waiting session.
 * Works server-side even when the doctor's dashboard is closed.
 */
export async function processDueWaitingAlerts(
  supabaseAdmin: SupabaseAdmin,
  nowMs: number = Date.now()
): Promise<number> {
  const { data: waitingAppts } = await supabaseAdmin
    .from("appointments")
    .select("id, patient_id, doctor_id, appointment_date, status, notes")
    .eq("status", "waiting_for_doctor");

  if (!waitingAppts || waitingAppts.length === 0) return 0;

  let fired = 0;
  for (const apt of waitingAppts) {
    if (!shouldTriggerWaitingAlert({ status: apt.status, notes: apt.notes, nowMs })) {
      continue;
    }

    const { cleanNotes, meta } = parseAppointmentNotes(apt.notes);
    const nowIso = new Date(nowMs).toISOString();

    const [{ data: patProf }, { data: docProf }] = await Promise.all([
      supabaseAdmin
        .from("user_profiles")
        .select("name")
        .eq("user_id", apt.patient_id)
        .maybeSingle(),
      supabaseAdmin
        .from("doctor_profiles")
        .select("id, user_id, name")
        .or(`id.eq.${apt.doctor_id},user_id.eq.${apt.doctor_id}`)
        .maybeSingle(),
    ]);

    const recipientDoctorUserId = docProf?.user_id || apt.doctor_id;
    const patientName = patProf?.name || "Patient";
    const timeStr = new Date(apt.appointment_date).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    // Lock waitingAlertSentAt first (idempotent guard against duplicate alerts)
    const nextNotes = serializeAppointmentNotes(cleanNotes, {
      ...meta,
      waitingAlertSentAt: nowIso,
    });
    await supabaseAdmin
      .from("appointments")
      .update({ notes: nextNotes, updated_at: nowIso })
      .eq("id", apt.id);

    await createConsultationNotification(supabaseAdmin, {
      appointmentId: apt.id,
      recipientUserId: recipientDoctorUserId,
      recipientRole: "doctor",
      type: "patient_waiting",
      priority: "high",
      title: "Patient Waiting for Consultation",
      message: `${patientName} has been waiting for 10 minutes for your scheduled consultation at ${timeStr}. Please join or request a reschedule.`,
      dedupeKey: `waiting-10m:${apt.id}:${meta.waitingStartedAt}`,
      actionUrl: "/doctor/appointments",
      metadata: {
        appointmentId: apt.id,
        patientName,
        scheduledAt: apt.appointment_date,
        waitingStartedAt: meta.waitingStartedAt,
      },
    });
    fired++;
  }
  return fired;
}

export async function listUserNotifications(
  supabaseAdmin: SupabaseAdmin,
  userId: string,
  role: "patient" | "doctor" | "admin"
): Promise<AppNotification[]> {
  await processDueWaitingAlerts(supabaseAdmin);

  if (await tableAvailable(supabaseAdmin)) {
    const { data } = await supabaseAdmin
      .from("consultation_notifications" as "audit_logs")
      .select("*")
      .eq("recipient_user_id" as "actor_id", userId)
      .eq("is_dismissed" as "action", false as never)
      .eq("is_resolved" as "action", false as never)
      .order("created_at", { ascending: false })
      .limit(20);

    return ((data || []) as unknown as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      appointmentId: row.appointment_id ? String(row.appointment_id) : null,
      recipientUserId: String(row.recipient_user_id),
      recipientRole: row.recipient_role as AppNotification["recipientRole"],
      type: row.type as AppNotification["type"],
      priority: row.priority as AppNotification["priority"],
      title: String(row.title),
      message: String(row.message),
      actionUrl: row.action_url ? String(row.action_url) : null,
      metadata: (row.metadata as Record<string, unknown>) || {},
      isRead: Boolean(row.is_read),
      isDismissed: Boolean(row.is_dismissed),
      isResolved: Boolean(row.is_resolved),
      createdAt: String(row.created_at),
    }));
  }

  // Fallback via audit_logs
  const [{ data: notifs }, { data: states }] = await Promise.all([
    supabaseAdmin
      .from("audit_logs")
      .select("id, created_at, metadata")
      .eq("action", AUDIT_ACTION_NOTIF)
      .eq("actor_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabaseAdmin
      .from("audit_logs")
      .select("target_id, metadata")
      .eq("action", AUDIT_ACTION_STATE)
      .limit(300),
  ]);

  const stateMap = new Map<string, { isRead?: boolean; isDismissed?: boolean; isResolved?: boolean }>();
  for (const s of states || []) {
    const m = (s.metadata || {}) as Record<string, unknown>;
    const key = String(s.target_id || m.notificationId || "");
    if (!key) continue;
    const prev = stateMap.get(key) || {};
    stateMap.set(key, {
      isRead: Boolean(prev.isRead || m.isRead),
      isDismissed: Boolean(prev.isDismissed || m.isDismissed),
      isResolved: Boolean(prev.isResolved || m.isResolved),
    });
  }

  const results: AppNotification[] = [];
  for (const row of notifs || []) {
    const id = String(row.id);
    const st = stateMap.get(id) || {};
    if (st.isDismissed || st.isResolved) continue;
    const m = (row.metadata || {}) as Record<string, unknown>;
    results.push({
      id,
      appointmentId: m.appointmentId ? String(m.appointmentId) : null,
      recipientUserId: userId,
      recipientRole: (m.recipientRole as AppNotification["recipientRole"]) || role,
      type: (m.type as AppNotification["type"]) || "appointment_rescheduled",
      priority: (m.priority as AppNotification["priority"]) || "high",
      title: String(m.title || "Notification"),
      message: String(m.message || RESCHEDULED_NOTIFICATION_MESSAGE),
      actionUrl: m.actionUrl ? String(m.actionUrl) : null,
      metadata: (m.extra as Record<string, unknown>) || {},
      isRead: Boolean(st.isRead),
      isDismissed: false,
      isResolved: false,
      createdAt: String(row.created_at),
    });
  }
  return results;
}

export async function updateNotificationState(
  supabaseAdmin: SupabaseAdmin,
  userId: string,
  notificationId: string,
  action: "dismiss" | "mark_read"
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  if (await tableAvailable(supabaseAdmin)) {
    const updates =
      action === "dismiss"
        ? { is_dismissed: true, dismissed_at: nowIso, is_read: true, read_at: nowIso }
        : { is_read: true, read_at: nowIso };
    const { error } = await supabaseAdmin
      .from("consultation_notifications" as "audit_logs")
      .update(updates as never)
      .eq("id", notificationId)
      .eq("recipient_user_id" as "actor_id", userId);
    return !error;
  }

  // Fallback via audit_logs state marker (scoped to owning user's notification)
  const { data: target } = await supabaseAdmin
    .from("audit_logs")
    .select("id, actor_id")
    .eq("id", notificationId)
    .eq("action", AUDIT_ACTION_NOTIF)
    .maybeSingle();

  if (!target || target.actor_id !== userId) return false;

  const { error } = await supabaseAdmin.from("audit_logs").insert({
    actor_id: userId,
    actor_role: "user",
    action: AUDIT_ACTION_STATE,
    target_table: "website.audit_logs",
    target_id: notificationId,
    metadata:
      action === "dismiss"
        ? { notificationId, isDismissed: true, isRead: true, dismissedAt: nowIso }
        : { notificationId, isRead: true, readAt: nowIso },
  });
  return !error;
}
