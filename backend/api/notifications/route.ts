import { NextRequest, NextResponse } from "next/server";
import { getDoctorProfileByUserId, requireAuthUser } from "@backend/lib/authGuard";
import { getErrorMessage } from "@backend/lib/supabase/config";
import {
  listUserNotifications,
  updateNotificationState,
} from "@backend/lib/consultationNotifications";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId } = auth;
    const doctor = await getDoctorProfileByUserId(supabaseAdmin, userId);
    const role: "doctor" | "patient" = doctor?.user_id === userId ? "doctor" : "patient";

    const notifications = await listUserNotifications(supabaseAdmin, userId, role);
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return NextResponse.json({
      success: true,
      serverNow: new Date().toISOString(),
      unreadCount,
      notifications,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to load notifications.") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const body = (await req.json().catch(() => ({}))) as {
      notificationId?: string;
      action?: "dismiss" | "mark_read";
    };
    const notificationId = String(body.notificationId || "").trim();
    const action = body.action;

    if (!notificationId || (action !== "dismiss" && action !== "mark_read")) {
      return NextResponse.json(
        { success: false, error: "notificationId and valid action ('dismiss' | 'mark_read') are required." },
        { status: 400 }
      );
    }

    const ok = await updateNotificationState(
      auth.supabaseAdmin,
      auth.userId,
      notificationId,
      action
    );
    if (!ok) {
      return NextResponse.json(
        { success: false, error: "Notification not found or access denied." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to update notification.") },
      { status: 500 }
    );
  }
}
