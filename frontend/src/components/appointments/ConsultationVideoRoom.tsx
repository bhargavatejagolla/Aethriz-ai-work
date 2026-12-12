"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { PhoneOff, ShieldCheck, ExternalLink } from "lucide-react";

interface ConsultationVideoRoomProps {
  appointmentId: string;
  role: "patient" | "doctor";
  localName: string;
  remoteName: string;
  onClose: () => void;
}

export default function ConsultationVideoRoom({
  appointmentId,
  localName,
  remoteName,
  onClose,
}: ConsultationVideoRoomProps) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, []);

  const safeRoomId = appointmentId.replace(/[^a-zA-Z0-9_-]/g, "");
  const roomName = `AethrizConsult-${safeRoomId}`;
  const encodedName = encodeURIComponent(localName || "Aethriz User");
  const jitsiUrl = `https://meet.jit.si/${roomName}#userInfo.displayName="${encodedName}"&config.prejoinPageEnabled=false&config.startWithAudioMuted=false&config.startWithVideoMuted=false&interfaceConfig.SHOW_JITSI_WATERMARK=false`;

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const secs = String(elapsedSec % 60).padStart(2, "0");

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-5xl h-[88vh] bg-[#0F1115] text-white rounded-[28px] border border-white/10 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Top Bar */}
        <div className="px-5 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              Live HD Video &amp; Audio
            </span>
            <div>
              <p className="text-sm font-bold text-white">{remoteName}</p>
              <p className="text-[11px] text-slate-400">
                Room #{safeRoomId.slice(0, 8)} · {mins}:{secs}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href={jitsiUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open Fullscreen</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End Call</span>
            </button>
          </div>
        </div>

        {/* Live Jitsi Video & Audio Stream */}
        <div className="flex-1 w-full bg-black relative">
          <iframe
            src={jitsiUrl}
            title={`Consultation with ${remoteName}`}
            allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
            className="w-full h-full border-0"
          />
        </div>
      </motion.div>
    </motion.div>
  );
}
