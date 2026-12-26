"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CalendarClock, Video, X } from "lucide-react";
import { getAuthHeaders } from "@/lib/auth";
import DoctorRescheduleModal from "@/components/appointments/DoctorRescheduleModal";

interface NotificationItem {
  id: string;
  appointmentId: string | null;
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
  createdAt: string;
}

function formatRelativeTime(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return "";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export default function NotificationBell({ role }: { role: "doctor" | "patient" }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    appointmentId: string;
    patientName: string;
    scheduledAt: string;
  } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      const res = await fetch("/api/notifications", { headers, cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && Array.isArray(json.notifications)) {
        setItems(json.notifications as NotificationItem[]);
        setUnreadCount(
          typeof json.unreadCount === "number"
            ? json.unreadCount
            : (json.notifications as NotificationItem[]).filter((n) => !n.isRead).length
        );
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => void loadNotifications(), 0);
    const interval = window.setInterval(() => void loadNotifications(), 15000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(interval);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const handleDismiss = async (id: string) => {
    const prev = items;
    const target = items.find((i) => i.id === id);
    setItems((list) => list.filter((i) => i.id !== id));
    if (target && !target.isRead) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ notificationId: id, action: "dismiss" }),
      });
      if (!res.ok) {
        setItems(prev);
        if (target && !target.isRead) setUnreadCount((c) => c + 1);
      }
    } catch {
      setItems(prev);
      if (target && !target.isRead) setUnreadCount((c) => c + 1);
    }
  };

  const handleMarkRead = async (id: string) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, isRead: true } : i)));
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      await fetch("/api/notifications", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ notificationId: id, action: "mark_read" }),
      });
    } catch {
      // ignore
    }
  };

  return (
    <>
      <div ref={wrapRef} className="sm:relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title="Notifications"
          aria-label="Notifications"
          className="relative w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <Bell className="w-[17px] h-[17px]" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#E3202B] text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute inset-x-2 sm:left-auto sm:right-0 top-full mt-2 sm:w-96 sm:max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 z-50 text-xs">
            <div className="flex items-center justify-between pb-2.5 px-1 border-b border-slate-100">
              <span className="font-bold text-[#1D1F22]">
                {role === "doctor" ? "Clinical Alerts" : "Notifications"}
              </span>
              <span
                className={`text-[10.5px] font-semibold ${
                  items.length > 0 ? "text-[#C8161F]" : "text-slate-400"
                }`}
              >
                {items.length > 0 ? `${unreadCount} unread` : "All clear"}
              </span>
            </div>

            <div className="py-2 space-y-2 max-h-80 overflow-y-auto">
              {items.length === 0 ? (
                <div className="py-6 text-center text-[#64748B]">
                  <p className="text-xs font-semibold text-[#1D1F22]">No active notifications</p>
                  <p className="text-[11px] text-[#94A3B8] mt-1">
                    {role === "doctor"
                      ? "Patient waiting alerts and reschedules appear here."
                      : "Rescheduling requests and booking updates appear here."}
                  </p>
                </div>
              ) : (
                items.map((n) => {
                  const isWaiting = n.type === "patient_waiting";
                  const isReschedReq = n.type === "reschedule_requested";
                  return (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (!n.isRead) void handleMarkRead(n.id);
                      }}
                      className={`relative rounded-xl border p-3 pr-8 space-y-2 transition-colors ${
                        isWaiting
                          ? "bg-rose-50/90 border-rose-200"
                          : isReschedReq
                          ? "bg-amber-50/90 border-amber-200"
                          : "bg-slate-50/80 border-slate-200/80"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDismiss(n.id);
                        }}
                        aria-label="Dismiss notification"
                        title="Dismiss"
                        className="absolute top-2 right-2 w-6 h-6 rounded-full hover:bg-black/5 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex items-start gap-2">
                        {!n.isRead && (
                          <span className="mt-1.5 w-2 h-2 rounded-full bg-[#E3202B] flex-shrink-0" />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-bold text-[#1D1F22] leading-snug">
                            {n.title}
                          </p>
                          <p className="text-[11px] text-[#475569] leading-relaxed">
                            {n.message}
                          </p>
                          <p className="text-[10px] text-[#94A3B8] pt-0.5">
                            {formatRelativeTime(n.createdAt)}
                          </p>
                        </div>
                      </div>

                      {isWaiting && role === "doctor" && (
                        <div className="flex items-center gap-2 pt-0.5">
                          <Link
                            href="/doctor/appointments"
                            onClick={() => setOpen(false)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-[11px] font-semibold"
                          >
                            <Video className="w-3 h-3" />
                            <span>Join Now</span>
                          </Link>
                          {n.appointmentId && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpen(false);
                                setRescheduleTarget({
                                  appointmentId: n.appointmentId!,
                                  patientName: String(n.metadata?.patientName || "Patient"),
                                  scheduledAt: String(n.metadata?.scheduledAt || ""),
                                });
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-amber-300 text-amber-900 hover:bg-amber-50 text-[11px] font-semibold cursor-pointer"
                            >
                              <CalendarClock className="w-3 h-3" />
                              <span>Reschedule</span>
                            </button>
                          )}
                        </div>
                      )}

                      {(isReschedReq || n.type === "appointment_rescheduled") && (
                        <Link
                          href={n.actionUrl || (role === "doctor" ? "/doctor/appointments" : "/booking")}
                          onClick={() => setOpen(false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1D1F22] hover:bg-black text-white text-[11px] font-semibold"
                        >
                          <CalendarClock className="w-3 h-3" />
                          <span>{isReschedReq ? "Choose New Time" : "View Appointment"}</span>
                        </Link>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 text-center">
              <Link
                href={role === "doctor" ? "/doctor/appointments" : "/booking"}
                onClick={() => setOpen(false)}
                className="text-[11px] font-semibold text-[#C8161F] hover:underline"
              >
                {role === "doctor" ? "Open Appointments →" : "Open My Bookings →"}
              </Link>
            </div>
          </div>
        )}
      </div>

      {role === "doctor" && (
        <DoctorRescheduleModal
          open={Boolean(rescheduleTarget)}
          appointmentId={rescheduleTarget?.appointmentId || ""}
          patientName={rescheduleTarget?.patientName || "Patient"}
          scheduledAt={rescheduleTarget?.scheduledAt || ""}
          onClose={() => setRescheduleTarget(null)}
          onSubmitted={() => void loadNotifications()}
        />
      )}
    </>
  );
}
