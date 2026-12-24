"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Video,
  VideoOff,
  AlertTriangle,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { VideoSignalingState } from "@/lib/appointmentAttendance";
import { DoctorFeedbackForm } from "./DoctorFeedbackModal";
import DoctorRescheduleModal from "./DoctorRescheduleModal";

interface ConsultationVideoRoomProps {
  appointmentId: string;
  role: "patient" | "doctor";
  localName: string;
  remoteName: string;
  onClose: () => void;
  onCallUpdated?: () => void;
}

type CallStatus =
  | "authorizing"
  | "waiting"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

interface VideoSessionConfig {
  appointmentId: string;
  role: "patient" | "doctor";
  roomChannel: string;
  localDisplayName: string;
  remoteDisplayName: string;
  remoteSpecialty?: string | null;
  iceServers: RTCIceServer[];
}

type SignalPayload =
  | { type: "ready"; from: "patient" | "doctor"; renegotiate?: boolean }
  | { type: "doctor-ready"; from: "doctor" }
  | { type: "approved"; from: "doctor" }
  | {
    type: "offer";
    from: "patient" | "doctor";
    sdp: RTCSessionDescriptionInit;
    nonce?: string;
  }
  | {
    type: "answer";
    from: "patient" | "doctor";
    sdp: RTCSessionDescriptionInit;
    nonce?: string;
  }
  | {
    type: "ice-candidate";
    from: "patient" | "doctor";
    candidate: RTCIceCandidateInit;
  }
  | { type: "hangup"; from: "patient" | "doctor"; completed?: boolean }
  | { type: "doctor-temp-left"; from: "doctor" }
  | { type: "meeting-completed"; from: "doctor" }
  | { type: "reschedule-requested"; from: "doctor"; reason: string; category?: string };

export default function ConsultationVideoRoom({
  appointmentId,
  role,
  localName,
  remoteName,
  onClose,
  onCallUpdated,
}: ConsultationVideoRoomProps) {
  const [callStatus, setCallStatus] = useState<CallStatus>("authorizing");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [remoteHasVideo, setRemoteHasVideo] = useState(false);
  const [approved, setApproved] = useState(false);
  const [patientInLobby, setPatientInLobby] = useState(role === "patient");
  const [approving, setApproving] = useState(false);
  const [sessionConfig, setSessionConfig] = useState<VideoSessionConfig | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [ending, setEnding] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [scheduledAtIso, setScheduledAtIso] = useState<string>("");
  const [waitingStartedAtIso, setWaitingStartedAtIso] = useState<string | null>(null);
  const [waitingSec, setWaitingSec] = useState(0);
  const [doctorTempLeft, setDoctorTempLeft] = useState(false);
  const [showDoctorExitDialog, setShowDoctorExitDialog] = useState(false);
  const [showConfirmEndMeeting, setShowConfirmEndMeeting] = useState(false);
  const [showDoctorRescheduleModal, setShowDoctorRescheduleModal] = useState(false);
  const [rescheduleAlert, setRescheduleAlert] = useState<{
    reason: string;
    category?: string;
  } | null>(null);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const reportedConnectedRef = useRef(false);
  const offerStartedAtRef = useRef(0);
  const closingRef = useRef(false);
  const configRef = useRef<VideoSessionConfig | null>(null);
  const approvedRef = useRef(false);
  const patientInLobbyRef = useRef(role === "patient");
  const currentNonceRef = useRef("");
  const appliedOfferKeyRef = useRef("");
  const appliedAnswerKeyRef = useRef("");
  const appliedIceKeysRef = useRef<Set<string>>(new Set());

  const onCallUpdatedRef = useRef(onCallUpdated);
  const onCloseRef = useRef(onClose);
  const localNameRef = useRef(localName);
  const remoteNameRef = useRef(remoteName);
  // Runs before the call effects below, so they always read the latest values.
  useLayoutEffect(() => {
    onCallUpdatedRef.current = onCallUpdated;
    onCloseRef.current = onClose;
    localNameRef.current = localName;
    remoteNameRef.current = remoteName;
  });

  const attachLocalStream = useCallback(() => {
    const el = localVideoRef.current;
    const stream = localStreamRef.current;
    if (el && stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      void el.play().catch(() => { });
    }
  }, []);

  const attachRemoteStream = useCallback(() => {
    const el = remoteVideoRef.current;
    const stream = remoteStreamRef.current;
    if (el && stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      void el.play().catch(() => { });
    }
  }, []);

  const sendSignal = useCallback((payload: SignalPayload) => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({
      type: "broadcast",
      event: "signal",
      payload,
    });
  }, []);

  const postRestSignal = useCallback(
    async (
      signalType: "offer" | "answer" | "ice",
      data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; nonce?: string }
    ) => {
      try {
        const headers = await getAuthHeaders({ "Content-Type": "application/json" });
        await fetch("/api/appointments/video-session", {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            appointmentId,
            action: "signal",
            signalType,
            ...data,
          }),
        });
      } catch {
        // non-fatal REST relay fallback
      }
    },
    [appointmentId]
  );

  const cleanupPeerOnly = useCallback(() => {
    if (peerRef.current) {
      try {
        peerRef.current.onicecandidate = null;
        peerRef.current.ontrack = null;
        peerRef.current.onconnectionstatechange = null;
        peerRef.current.oniceconnectionstatechange = null;
        peerRef.current.close();
      } catch {
        // ignore close errors
      }
      peerRef.current = null;
    }
    pendingCandidatesRef.current = [];
    remoteStreamRef.current = null;
    setRemoteConnected(false);
    setRemoteHasVideo(false);
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
  }, []);

  const cleanupAll = useCallback(() => {
    cleanupPeerOnly();

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }

    const ch = channelRef.current;
    channelRef.current = null;
    if (ch) {
      const sb = getSupabaseClient();
      if (sb) {
        void sb.removeChannel(ch);
      } else {
        void ch.unsubscribe();
      }
    }
  }, [cleanupPeerOnly]);

  const reportCallConnected = useCallback(async () => {
    if (reportedConnectedRef.current) return;
    reportedConnectedRef.current = true;
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      await fetch("/api/appointments", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          appointmentId,
          action: "call_connected",
        }),
      });
      onCallUpdatedRef.current?.();
    } catch {
      // non-fatal background telemetry
    }
  }, [appointmentId]);

  const createPeerConnection = useCallback(
    (cfg: VideoSessionConfig) => {
      cleanupPeerOnly();

      const pc = new RTCPeerConnection({
        iceServers: cfg.iceServers,
      });

      const remoteMedia = new MediaStream();
      remoteStreamRef.current = remoteMedia;

      if (localStreamRef.current) {
        const activeScreenTrack = screenStreamRef.current?.getVideoTracks()[0];
        localStreamRef.current.getTracks().forEach((track) => {
          if (track.kind === "video" && activeScreenTrack) {
            pc.addTrack(activeScreenTrack, screenStreamRef.current!);
          } else {
            pc.addTrack(track, localStreamRef.current!);
          }
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          const candJson = event.candidate.toJSON();
          sendSignal({
            type: "ice-candidate",
            from: cfg.role,
            candidate: candJson,
          });
          void postRestSignal("ice", {
            candidate: candJson,
            nonce: currentNonceRef.current || undefined,
          });
        }
      };

      pc.ontrack = (event) => {
        console.info("[WebRTC] Remote track received:", event.track.kind, event.track.readyState);
        const updateRemoteVideoFlag = () => {
          setRemoteHasVideo(
            remoteMedia.getVideoTracks().some((t) => t.readyState === "live" && !t.muted) ||
            remoteMedia.getVideoTracks().length > 0
          );
        };

        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((t) => {
            if (!remoteMedia.getTracks().some((existing) => existing.id === t.id)) {
              remoteMedia.addTrack(t);
            }
          });
        } else if (event.track) {
          if (!remoteMedia.getTracks().some((existing) => existing.id === event.track.id)) {
            remoteMedia.addTrack(event.track);
          }
        }

        event.track.onunmute = () => {
          updateRemoteVideoFlag();
          attachRemoteStream();
        };
        event.track.onended = () => {
          updateRemoteVideoFlag();
        };

        updateRemoteVideoFlag();
        attachRemoteStream();
      };

      const handleStateSync = () => {
        const connState = pc.connectionState;
        const iceState = pc.iceConnectionState;
        console.info("[WebRTC] State:", {
          connState,
          iceState,
          signalingState: pc.signalingState,
        });

        if (connState === "connected" || iceState === "connected" || iceState === "completed") {
          setCallStatus("connected");
          setRemoteConnected(true);
          attachRemoteStream();
          void reportCallConnected();
        } else if (connState === "connecting" || iceState === "checking") {
          setCallStatus("connecting");
        } else if (
          connState === "disconnected" ||
          connState === "failed" ||
          iceState === "disconnected" ||
          iceState === "failed"
        ) {
          setCallStatus("reconnecting");
          setRemoteConnected(false);
        }
      };

      pc.onconnectionstatechange = handleStateSync;
      pc.oniceconnectionstatechange = handleStateSync;

      peerRef.current = pc;
      return pc;
    },
    [attachRemoteStream, cleanupPeerOnly, postRestSignal, reportCallConnected, sendSignal]
  );

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const addIceCandidateSafe = useCallback(async (cand: RTCIceCandidateInit) => {
    const key = `${cand.candidate || ""}|${cand.sdpMid || ""}|${cand.sdpMLineIndex ?? ""}`;
    if (!cand.candidate || appliedIceKeysRef.current.has(key)) return;
    appliedIceKeysRef.current.add(key);

    const pc = peerRef.current;
    if (pc && pc.remoteDescription) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale ICE candidate
      }
    } else {
      pendingCandidatesRef.current.push(cand);
    }
  }, []);

  const startOffer = useCallback(
    async (cfg: VideoSessionConfig, force = false) => {
      if (closingRef.current || !approvedRef.current) return;
      const existingPc = peerRef.current;
      const withinNegotiationWindow = Date.now() - offerStartedAtRef.current < 4000;
      if (
        !force &&
        existingPc &&
        (existingPc.connectionState === "connected" ||
          existingPc.iceConnectionState === "connected" ||
          existingPc.iceConnectionState === "completed" ||
          (existingPc.signalingState === "have-local-offer" && withinNegotiationWindow))
      ) {
        return;
      }

      try {
        offerStartedAtRef.current = Date.now();
        setCallStatus("connecting");
        appliedIceKeysRef.current.clear();
        const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        currentNonceRef.current = nonce;
        const pc = createPeerConnection(cfg);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        console.info("[WebRTC] Doctor sending offer", { nonce });
        sendSignal({
          type: "offer",
          from: cfg.role,
          sdp: offer,
          nonce,
        });
        void postRestSignal("offer", { sdp: offer, nonce });
      } catch (err) {
        console.warn("[WebRTC] Failed to create offer:", err);
        setCallStatus("reconnecting");
      }
    },
    [createPeerConnection, postRestSignal, sendSignal]
  );

  const handleIncomingOffer = useCallback(
    async (cfg: VideoSessionConfig, sdp: RTCSessionDescriptionInit, nonce?: string) => {
      if (closingRef.current || !approvedRef.current || cfg.role !== "patient") return;
      const key = nonce || (sdp.sdp ? sdp.sdp.slice(0, 80) : "");
      if (key && appliedOfferKeyRef.current === key) return;
      appliedOfferKeyRef.current = key;
      if (nonce) currentNonceRef.current = nonce;
      appliedIceKeysRef.current.clear();

      try {
        console.info("[WebRTC] Patient received offer", { nonce });
        setCallStatus("connecting");
        const pc = createPeerConnection(cfg);
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushPendingCandidates(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        console.info("[WebRTC] Patient sending answer");
        sendSignal({
          type: "answer",
          from: cfg.role,
          sdp: answer,
          nonce,
        });
        void postRestSignal("answer", { sdp: answer, nonce });
      } catch (err) {
        console.warn("[WebRTC] Failed to handle offer:", err);
        appliedOfferKeyRef.current = "";
        setCallStatus("reconnecting");
      }
    },
    [createPeerConnection, flushPendingCandidates, postRestSignal, sendSignal]
  );

  const handleIncomingAnswer = useCallback(
    async (cfg: VideoSessionConfig, sdp: RTCSessionDescriptionInit, nonce?: string) => {
      if (closingRef.current || cfg.role !== "doctor") return;
      const key = nonce || (sdp.sdp ? sdp.sdp.slice(0, 80) : "");
      if (key && appliedAnswerKeyRef.current === key) return;
      const pc = peerRef.current;
      if (!pc || pc.signalingState !== "have-local-offer") return;
      appliedAnswerKeyRef.current = key;

      try {
        console.info("[WebRTC] Doctor received answer", { nonce });
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushPendingCandidates(pc);
      } catch (err) {
        console.warn("[WebRTC] Failed to set remote answer:", err);
        appliedAnswerKeyRef.current = "";
      }
    },
    [flushPendingCandidates]
  );

  const completeForPatientWithFeedback = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    cleanupAll();
    onCallUpdatedRef.current?.();
    setShowFeedback(true);
  }, [cleanupAll]);

  // Elapsed timer runs once approved & active
  useEffect(() => {
    if (!approved || callStatus === "authorizing" || callStatus === "error" || showFeedback) {
      return;
    }
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [approved, callStatus, showFeedback]);

  // Waiting room duration timer anchored to server waitingStartedAt (survives refreshes!)
  useEffect(() => {
    if (!waitingStartedAtIso || approved || callStatus === "error" || rescheduleAlert) {
      return;
    }
    const startMs = new Date(waitingStartedAtIso).getTime();
    if (Number.isNaN(startMs)) return;
    const tick = () => setWaitingSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [waitingStartedAtIso, approved, callStatus, rescheduleAlert]);

  useEffect(() => {
    attachLocalStream();
  }, [attachLocalStream, approved, callStatus, camOff, screenSharing]);

  useEffect(() => {
    attachRemoteStream();
  }, [attachRemoteStream, remoteConnected, remoteHasVideo]);

  useEffect(() => {
    let cancelled = false;
    let pollId: number | null = null;
    closingRef.current = false;
    reportedConnectedRef.current = false;
    approvedRef.current = false;
    appliedOfferKeyRef.current = "";
    appliedAnswerKeyRef.current = "";
    appliedIceKeysRef.current.clear();

    async function initRoom() {
      setCallStatus("authorizing");
      setErrorMsg(null);
      setMediaNotice(null);

      // 1. Authorize room + retrieve signed Realtime channel & approval state
      let cfg: VideoSessionConfig;
      let initialApproved = false;
      let initialPatientJoined = false;
      let initialSignaling: VideoSignalingState | null = null;

      try {
        const headers = await getAuthHeaders({ "Content-Type": "application/json" });
        const res = await fetch("/api/appointments/video-session", {
          method: "POST",
          headers,
          body: JSON.stringify({ appointmentId }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Unable to authorize consultation video room.");
        }
        cfg = {
          appointmentId: json.appointmentId,
          role: json.role === "doctor" ? "doctor" : "patient",
          roomChannel: json.roomChannel,
          localDisplayName: json.localDisplayName || localNameRef.current,
          remoteDisplayName: json.remoteDisplayName || remoteNameRef.current,
          remoteSpecialty: json.remoteSpecialty || null,
          iceServers: Array.isArray(json.iceServers)
            ? json.iceServers
            : [{ urls: "stun:stun.l.google.com:19302" }],
        };
        initialApproved = Boolean(json.approved);
        initialPatientJoined = Boolean(json.patientJoined);
        initialSignaling = (json.videoSignaling as VideoSignalingState) || null;
        if (!cancelled) {
          setScheduledAtIso(String(json.scheduledAt || ""));
          if (typeof json.waitingStartedAt === "string" && json.waitingStartedAt) {
            setWaitingStartedAtIso(json.waitingStartedAt);
          }
          setDoctorTempLeft(json.status === "temporarily_disconnected");
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setCallStatus("error");
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Could not start authorized video session."
          );
        }
        return;
      }

      if (cancelled) return;
      configRef.current = cfg;
      approvedRef.current = initialApproved;
      patientInLobbyRef.current = cfg.role === "patient" || initialPatientJoined;
      setApproved(initialApproved);
      setPatientInLobby(patientInLobbyRef.current);
      setSessionConfig(cfg);
      setCallStatus("waiting");

      // 2. Acquire local camera & microphone (try HD -> standard -> audio-only)
      const describeMediaError = (err: unknown): string => {
        const name =
          err && typeof err === "object" && "name" in err
            ? String((err as { name?: unknown }).name || "")
            : "";
        if (name === "NotReadableError" || name === "TrackStartError") {
          return "Camera is already in use by another tab or app. Close the other camera or use a second device, then click the camera button.";
        }
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          return "Camera permission is blocked in your browser. Allow camera access and click the camera button.";
        }
        if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          return "No camera device was detected on this system.";
        }
        return "Camera unavailable — connected with audio only. Click the camera button to retry.";
      };

      if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        let acquiredStream: MediaStream | null = null;
        let lastCamErr: unknown = null;

        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: "user",
            },
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
            },
          });
        } catch (err1) {
          lastCamErr = err1;
          try {
            acquiredStream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: true,
            });
          } catch (err2) {
            lastCamErr = err2;
          }
        }

        if (acquiredStream) {
          if (cancelled) {
            acquiredStream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = acquiredStream;
          setCamOff(acquiredStream.getVideoTracks().length === 0);
          setMicMuted(acquiredStream.getAudioTracks().length === 0);
          attachLocalStream();
        } else {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: true,
            });
            if (cancelled) {
              audioOnly.getTracks().forEach((t) => t.stop());
              return;
            }
            localStreamRef.current = audioOnly;
            setCamOff(true);
            setMicMuted(audioOnly.getAudioTracks().length === 0);
            setMediaNotice(describeMediaError(lastCamErr));
          } catch {
            setCamOff(true);
            setMicMuted(true);
            setMediaNotice(
              "Camera and microphone permissions are blocked or unavailable."
            );
          }
        }
      } else {
        setCamOff(true);
        setMicMuted(true);
        setMediaNotice("Browser media devices unavailable (HTTPS/localhost required).");
      }

      if (cancelled) return;

      // 3. Connect to Supabase Realtime Broadcast + Presence channel (fast signaling path)
      setCallStatus("waiting");
      const supabase = getSupabaseClient();
      if (supabase) {
        const channel = supabase.channel(cfg.roomChannel, {
          config: {
            broadcast: { self: false },
            presence: { key: cfg.role },
          },
        });
        channelRef.current = channel;

        channel
          .on("presence", { event: "sync" }, () => {
            const state = channel.presenceState();
            if (cfg.role === "doctor" && state.patient?.length) {
              patientInLobbyRef.current = true;
              setPatientInLobby(true);
              if (approvedRef.current) {
                void startOffer(cfg, false);
              }
            }
          })
          .on("presence", { event: "leave" }, ({ key }) => {
            const otherRole = cfg.role === "doctor" ? "patient" : "doctor";
            if (key === otherRole) {
              cleanupPeerOnly();
              setCallStatus("waiting");
            }
          })
          .on("broadcast", { event: "signal" }, async ({ payload }) => {
            const sig = payload as SignalPayload;
            if (!sig || sig.from === cfg.role || closingRef.current) return;

            if (sig.type === "approved" && cfg.role === "patient") {
              approvedRef.current = true;
              setApproved(true);
              sendSignal({ type: "ready", from: "patient" });
              return;
            }

            if (sig.type === "doctor-ready" && cfg.role === "patient") {
              sendSignal({ type: "ready", from: "patient" });
              return;
            }

            if (sig.type === "ready" && cfg.role === "doctor") {
              patientInLobbyRef.current = true;
              setPatientInLobby(true);
              if (approvedRef.current) {
                await startOffer(cfg, Boolean(sig.renegotiate));
              }
              return;
            }

            if (sig.type === "offer" && cfg.role === "patient") {
              await handleIncomingOffer(cfg, sig.sdp, sig.nonce);
              return;
            }

            if (sig.type === "answer" && cfg.role === "doctor") {
              await handleIncomingAnswer(cfg, sig.sdp, sig.nonce);
              return;
            }

            if (sig.type === "ice-candidate") {
              await addIceCandidateSafe(sig.candidate);
              return;
            }

            if (sig.type === "doctor-temp-left" && cfg.role === "patient") {
              cleanupPeerOnly();
              setDoctorTempLeft(true);
              setCallStatus("waiting");
              return;
            }

            if (sig.type === "meeting-completed") {
              cleanupPeerOnly();
              if (cfg.role === "patient") {
                setCompletionBanner("Your consultation has been completed successfully.");
                completeForPatientWithFeedback();
              }
              return;
            }

            if (sig.type === "reschedule-requested" && cfg.role === "patient") {
              cleanupPeerOnly();
              setRescheduleAlert({
                reason: sig.reason,
                category: sig.category,
              });
              return;
            }

            if (sig.type === "hangup") {
              cleanupPeerOnly();
              if (cfg.role === "patient" && sig.completed) {
                setCompletionBanner("Your consultation has been completed successfully.");
                completeForPatientWithFeedback();
              } else {
                setCallStatus("waiting");
              }
            }
          })
          .subscribe(async (status, err) => {
            console.info("[WebRTC] Channel status:", status, cfg.roomChannel, err?.message || "");
            if (status === "SUBSCRIBED" && !cancelled) {
              await channel.track({
                role: cfg.role,
                name: cfg.localDisplayName,
                joinedAt: new Date().toISOString(),
              });
              if (cfg.role === "patient") {
                sendSignal({ type: "ready", from: "patient" });
              } else {
                sendSignal({ type: "doctor-ready", from: "doctor" });
              }
            }
          });
      }

      // If already approved and signaling exists, kick off handshake immediately
      if (initialApproved && initialSignaling?.offer && cfg.role === "patient") {
        await handleIncomingOffer(
          cfg,
          initialSignaling.offer as RTCSessionDescriptionInit,
          initialSignaling.nonce
        );
      }

      // 4. Guaranteed DB-backed polling sync (handles lobby approval, WebRTC relay, & Complete & End)
      const syncFromServer = async () => {
        if (cancelled || closingRef.current) return;
        try {
          const headers = await getAuthHeaders();
          const pollRes = await fetch(
            `/api/appointments/video-session?appointmentId=${encodeURIComponent(appointmentId)}`,
            { headers, cache: "no-store" }
          );
          const pollJson = await pollRes.json().catch(() => null);
          if (!pollRes.ok || !pollJson?.success || cancelled || closingRef.current) return;

          if (pollJson.status === "completed") {
            if (cfg.role === "patient") {
              setCompletionBanner("Your consultation has been completed successfully.");
              completeForPatientWithFeedback();
            } else {
              closingRef.current = true;
              cleanupAll();
              onCloseRef.current();
            }
            return;
          }

          if (pollJson.status === "reschedule_requested" && cfg.role === "patient") {
            cleanupPeerOnly();
            setRescheduleAlert({
              reason:
                String(pollJson.rescheduleReason || "").trim() ||
                "Your doctor is currently unavailable and has requested that you select another appointment time.",
              category: pollJson.rescheduleReasonCategory || undefined,
            });
            return;
          }

          if (pollJson.status === "temporarily_disconnected" && cfg.role === "patient") {
            setDoctorTempLeft(true);
          } else if (pollJson.status === "in_progress") {
            setDoctorTempLeft(false);
          }

          if (typeof pollJson.waitingStartedAt === "string" && pollJson.waitingStartedAt) {
            setWaitingStartedAtIso(pollJson.waitingStartedAt);
          }

          if (cfg.role === "doctor" && pollJson.patientJoined) {
            patientInLobbyRef.current = true;
            setPatientInLobby(true);
          }

          if (pollJson.approved && !approvedRef.current) {
            approvedRef.current = true;
            setApproved(true);
            if (cfg.role === "patient") {
              sendSignal({ type: "ready", from: "patient" });
            }
          }

          const vs = pollJson.videoSignaling as VideoSignalingState | null;
          if (!approvedRef.current || !vs) return;

          const pcState = peerRef.current?.connectionState;
          const iceState = peerRef.current?.iceConnectionState;
          const isConnected =
            pcState === "connected" ||
            iceState === "connected" ||
            iceState === "completed";

          if (!isConnected) {
            if (cfg.role === "doctor" && !peerRef.current && (pollJson.patientJoined || patientInLobbyRef.current)) {
              void startOffer(cfg, false);
            }

            if (cfg.role === "patient" && vs.offer) {
              await handleIncomingOffer(
                cfg,
                vs.offer as RTCSessionDescriptionInit,
                vs.nonce
              );
            }

            if (cfg.role === "doctor" && vs.answer) {
              await handleIncomingAnswer(
                cfg,
                vs.answer as RTCSessionDescriptionInit,
                vs.nonce
              );
            }

            const remoteIceList =
              cfg.role === "doctor" ? vs.patientIce : vs.doctorIce;
            if (Array.isArray(remoteIceList)) {
              for (const cand of remoteIceList) {
                await addIceCandidateSafe(cand as RTCIceCandidateInit);
              }
            }
          }
        } catch {
          // ignore transient poll error
        }
      };

      if (!cancelled) {
        pollId = window.setInterval(() => {
          void syncFromServer();
        }, 1200);
      }
    }

    void initRoom();

    return () => {
      cancelled = true;
      closingRef.current = true;
      if (pollId !== null) {
        window.clearInterval(pollId);
      }
      cleanupAll();
    };
  }, [
    addIceCandidateSafe,
    appointmentId,
    attachLocalStream,
    cleanupAll,
    cleanupPeerOnly,
    completeForPatientWithFeedback,
    handleIncomingAnswer,
    handleIncomingOffer,
    retryCounter,
    sendSignal,
    startOffer,
  ]);

  const handleApprovePatient = async () => {
    const cfg = configRef.current;
    if (!cfg || cfg.role !== "doctor" || approving) return;
    setApproving(true);
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/appointments/video-session", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          appointmentId,
          action: "approve_patient",
        }),
      });
      if (res.ok) {
        approvedRef.current = true;
        setApproved(true);
        sendSignal({ type: "approved", from: "doctor" });
        await startOffer(cfg, true);
      }
    } finally {
      setApproving(false);
    }
  };

  const renegotiateAfterNewTrack = useCallback(() => {
    const cfg = configRef.current;
    if (!cfg || !peerRef.current || !approvedRef.current) return;
    if (cfg.role === "doctor") {
      void startOffer(cfg, true);
    } else {
      sendSignal({ type: "ready", from: "patient", renegotiate: true });
    }
  }, [sendSignal, startOffer]);

  const toggleMic = async () => {
    const tracks = (localStreamRef.current?.getAudioTracks() || []).filter(
      (t) => t.readyState === "live"
    );
    if (tracks.length > 0) {
      const nextMuted = !micMuted;
      tracks.forEach((t) => {
        t.enabled = !nextMuted;
      });
      setMicMuted(nextMuted);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMediaNotice("Microphone is not supported in this browser context.");
      return;
    }
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioTrack = audioStream.getAudioTracks()[0];
      if (!audioTrack) return;

      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.addTrack(audioTrack);

      const pc = peerRef.current;
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "audio");
        if (sender) {
          await sender.replaceTrack(audioTrack);
        } else {
          pc.addTrack(audioTrack, localStreamRef.current);
          renegotiateAfterNewTrack();
        }
      }
      setMicMuted(false);
    } catch {
      setMediaNotice("Unable to turn on microphone. Check browser mic permissions.");
    }
  };

  const toggleCamera = async () => {
    if (screenSharing) {
      await stopScreenShare();
    }

    const liveTracks = (localStreamRef.current?.getVideoTracks() || []).filter(
      (t) => t.readyState === "live"
    );

    if (liveTracks.length > 0) {
      const nextOff = !camOff;
      liveTracks.forEach((t) => {
        t.enabled = !nextOff;
      });
      setCamOff(nextOff);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMediaNotice("Camera is not supported in this browser context.");
      return;
    }

    try {
      let camStream: MediaStream;
      try {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        });
      } catch {
        camStream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      const videoTrack = camStream.getVideoTracks()[0];
      if (!videoTrack) return;

      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.addTrack(videoTrack);
      setMediaNotice(null);
      setCamOff(false);
      attachLocalStream();

      const pc = peerRef.current;
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(videoTrack);
        } else {
          pc.addTrack(videoTrack, localStreamRef.current);
          renegotiateAfterNewTrack();
        }
      }
    } catch (err: unknown) {
      const name =
        err && typeof err === "object" && "name" in err
          ? String((err as { name?: unknown }).name || "")
          : "";
      if (name === "NotReadableError" || name === "TrackStartError") {
        setMediaNotice(
          "Camera is busy in another browser tab or app. Turn off the other tab's camera (or use two devices) and click the camera button again."
        );
      } else if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setMediaNotice(
          "Camera permission is blocked. Allow camera access in your browser bar and click the camera button again."
        );
      } else {
        setMediaNotice("Could not access camera. Check browser permissions or connected webcam.");
      }
    }
  };

  const stopScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    const sender = peerRef.current
      ?.getSenders()
      .find((s) => s.track?.kind === "video");
    if (sender && camTrack) {
      await sender.replaceTrack(camTrack).catch(() => { });
    }
    setScreenSharing(false);
    attachLocalStream();
  }, [attachLocalStream]);

  const toggleScreenShare = async () => {
    if (!approved) return;
    if (screenSharing) {
      await stopScreenShare();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice("Screen sharing is not supported in this browser.");
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      const sender = peerRef.current
        ?.getSenders()
        .find((s) => s.track?.kind === "video");
      if (sender) {
        await sender.replaceTrack(screenTrack);
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = displayStream;
      }
      setScreenSharing(true);

      screenTrack.onended = () => {
        void stopScreenShare();
      };
    } catch {
      // user cancelled screen share picker
    }
  };

  const handleReconnect = () => {
    const cfg = configRef.current;
    if (!cfg) {
      setRetryCounter((c) => c + 1);
      return;
    }
    if (!approvedRef.current) return;
    if (cfg.role === "doctor") {
      void startOffer(cfg, true);
    } else {
      sendSignal({ type: "ready", from: "patient", renegotiate: true });
    }
  };

  const handleDoctorTempExit = async () => {
    if (ending) return;
    setEnding(true);
    setShowDoctorExitDialog(false);
    closingRef.current = true;
    sendSignal({ type: "doctor-temp-left", from: "doctor" });
    cleanupAll();
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      await fetch("/api/appointments", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          appointmentId,
          action: "doctor_end_call",
        }),
      });
      onCallUpdatedRef.current?.();
    } catch {
      // non-fatal
    } finally {
      onClose();
    }
  };

  const handleDoctorPermanentEndMeeting = async () => {
    if (ending) return;
    setEnding(true);
    setShowConfirmEndMeeting(false);
    setShowDoctorExitDialog(false);
    closingRef.current = true;
    sendSignal({ type: "meeting-completed", from: "doctor" });
    sendSignal({ type: "hangup", from: "doctor", completed: true });
    cleanupAll();
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          appointmentId,
          action: "doctor_end_meeting",
          durationSec: elapsedSec,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEnding(false);
        closingRef.current = false;
        setCallStatus("error");
        setErrorMsg(
          json?.error ||
            "Cannot complete meeting unless both patient and doctor have attended."
        );
        return;
      }
      onCallUpdatedRef.current?.();
      setCompletionBanner("Consultation completed successfully.");
      window.setTimeout(() => onClose(), 900);
    } catch {
      onClose();
    }
  };

  const handleEndCall = async (markCompleted = false) => {
    if (ending) return;
    const activeRole = configRef.current?.role || role;
    if (activeRole === "doctor" && !markCompleted) {
      setShowDoctorExitDialog(true);
      return;
    }
    if (activeRole === "doctor" && markCompleted) {
      setShowConfirmEndMeeting(true);
      return;
    }

    setEnding(true);
    closingRef.current = true;
    const wasConnected =
      reportedConnectedRef.current || remoteConnected || callStatus === "connected";
    sendSignal({ type: "hangup", from: activeRole, completed: false });
    cleanupAll();

    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      await fetch("/api/appointments", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          appointmentId,
          action: approvedRef.current ? "end_call" : "patient_leave_call",
          durationSec: elapsedSec,
          markCompleted: false,
        }),
      });
      onCallUpdatedRef.current?.();
    } catch {
      // non-fatal close telemetry
    } finally {
      if (activeRole === "patient" && wasConnected) {
        setEnding(false);
        setShowFeedback(true);
      } else {
        onClose();
      }
    }
  };

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const secs = String(elapsedSec % 60).padStart(2, "0");
  const waitMins = String(Math.floor(waitingSec / 60)).padStart(2, "0");
  const waitSecs = String(waitingSec % 60).padStart(2, "0");
  const displayRemoteName = sessionConfig?.remoteDisplayName || remoteName;
  const effectiveRole = sessionConfig?.role || role;
  const isWaitingForApproval = callStatus !== "authorizing" && callStatus !== "error" && !approved;

  const statusBadge = (() => {
    if (callStatus === "error") {
      return {
        text: "Session Blocked",
        cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
      };
    }
    if (callStatus === "authorizing") {
      return {
        text: "Authorizing Room…",
        cls: "bg-white/10 text-slate-300 border-white/15",
      };
    }
    if (!approved) {
      return effectiveRole === "patient"
        ? {
          text: "Waiting for doctor to approve",
          cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        }
        : {
          text: patientInLobby ? "Patient Waiting Approval" : "Waiting for Patient",
          cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
        };
    }
    switch (callStatus) {
      case "connected":
        return {
          text: "Live Encrypted P2P",
          cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        };
      case "connecting":
      case "reconnecting":
        return {
          text: callStatus === "reconnecting" ? "Reconnecting…" : "Establishing P2P…",
          cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        };
      default:
        return {
          text: `Waiting for ${effectiveRole === "doctor" ? "Patient" : "Doctor"}`,
          cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
        };
    }
  })();

  const modalContent = (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9999] bg-slate-950/90 backdrop-blur-md flex items-center justify-center drawer-safe sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Video consultation"
    >
      <DialogBehavior />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-5xl h-full sm:max-h-[56rem] bg-[#0F1115] text-white sm:rounded-[28px] sm:border border-white/10 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Top Bar */}
        <div className="px-4 sm:px-5 py-2.5 sm:py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 flex-shrink-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${statusBadge.cls}`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {statusBadge.text}
            </span>
            <div>
              <p className="text-sm font-bold text-white">{displayRemoteName}</p>
              <p className="text-[11px] text-slate-400">
                Room #{appointmentId.slice(0, 8)} · {mins}:{secs}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {effectiveRole === "doctor" && isWaitingForApproval && (
              <button
                type="button"
                disabled={approving}
                onClick={() => void handleApprovePatient()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{approving ? "Approving…" : "Approve Patient"}</span>
              </button>
            )}

            {approved && (callStatus === "reconnecting" || callStatus === "waiting") && (
              <button
                type="button"
                onClick={handleReconnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="sr-only sm:not-sr-only">Reconnect</span>
              </button>
            )}

            {effectiveRole === "doctor" && callStatus !== "error" && !completionBanner && (
              <button
                type="button"
                onClick={() => setShowDoctorRescheduleModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Reschedule</span>
              </button>
            )}

            {effectiveRole === "doctor" && approved && callStatus !== "error" && !completionBanner && (
              <button
                type="button"
                disabled={ending}
                onClick={() => setShowConfirmEndMeeting(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>End Meeting</span>
              </button>
            )}

            {!showFeedback && !completionBanner && (
              <button
                type="button"
                disabled={ending}
                onClick={() => void handleEndCall(false)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>
                  {effectiveRole === "patient" && !approved
                    ? "Leave Call"
                    : effectiveRole === "doctor"
                      ? "End Call"
                      : "Leave Call"}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Video Canvas */}
        <div className="flex-1 min-h-0 w-full bg-[#090B0E] relative overflow-hidden flex items-center justify-center">
          {showFeedback ? (
            <div className="w-full h-full overflow-y-auto overscroll-contain p-4 flex">
              <div className="w-full max-w-md m-auto p-5 sm:p-6 bg-white/5 border border-white/10 rounded-[24px] backdrop-blur-md">
              <DoctorFeedbackForm
                appointmentId={appointmentId}
                doctorName={displayRemoteName}
                dark
                onSubmitted={() => {
                  onCallUpdatedRef.current?.();
                }}
                onCancel={onClose}
              />
              </div>
            </div>
          ) : callStatus === "error" ? (
            <div className="max-w-md mx-auto p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white">Unable to Join Video Call</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{errorMsg}</p>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRetryCounter((c) => c + 1)}
                  className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-xs font-semibold text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Remote Participant Stream */}
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={`w-full h-full object-cover ${remoteConnected && remoteHasVideo ? "opacity-100" : "opacity-0"
                  } transition-opacity duration-300`}
              />

              {/* Waiting / Lobby / Audio-Only Remote Placeholder */}
              {(!remoteConnected || !remoteHasVideo) && (
                <div className="absolute inset-0 overflow-y-auto flex flex-col items-center justify-center-safe text-center px-6 pt-6 pb-44 sm:pb-24 [@media(max-height:30rem)]:pb-20 [@media(max-height:30rem)]:pr-44">
                  <div className="w-20 h-20 [@media(max-height:30rem)]:w-12 [@media(max-height:30rem)]:h-12 flex-shrink-0 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-2xl font-bold text-white mb-4">
                    {(displayRemoteName || "A")
                      .replace(/^Dr\.\s*/i, "")
                      .charAt(0)
                      .toUpperCase()}
                  </div>
                  <p className="text-base font-semibold text-white">{displayRemoteName}</p>

                  {isWaitingForApproval ? (
                    effectiveRole === "patient" ? (
                      <div className="mt-2 space-y-2 max-w-sm">
                        <p className="text-sm font-semibold text-amber-300">
                          Waiting for your doctor to join...
                        </p>
                        {scheduledAtIso && (
                          <p className="text-xs text-slate-300">
                            Scheduled:{" "}
                            {new Date(scheduledAtIso).toLocaleTimeString("en-IN", {
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            })}
                          </p>
                        )}
                        {waitingStartedAtIso && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-mono text-amber-200">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Waiting: {waitMins}:{waitSecs}</span>
                          </span>
                        )}
                        <p className="text-xs text-slate-400">
                          Your consultation will begin as soon as {displayRemoteName} joins. You can keep your mic or camera ready below.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-3 max-w-sm">
                        <p className="text-xs text-slate-300">
                          {patientInLobby
                            ? `${displayRemoteName} has joined the waiting lobby and is ready for approval.`
                            : `Waiting for ${displayRemoteName} to enter the waiting room…`}
                        </p>
                        <button
                          type="button"
                          disabled={approving}
                          onClick={() => void handleApprovePatient()}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold shadow-lg transition-colors cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                          <span>
                            {approving
                              ? "Approving…"
                              : patientInLobby
                                ? `Approve ${displayRemoteName} to Join`
                                : "Approve & Open Room"}
                          </span>
                        </button>
                      </div>
                    )
                  ) : doctorTempLeft && effectiveRole === "patient" ? (
                    <div className="mt-2 space-y-1.5 max-w-sm">
                      <p className="text-sm font-semibold text-amber-300">
                        Your doctor has temporarily left the call. Please wait for them to reconnect.
                      </p>
                      <p className="text-xs text-slate-400">
                        Stay on this screen — your consultation will resume automatically when {displayRemoteName} rejoins.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 mt-1 max-w-sm">
                      {remoteConnected
                        ? "Audio connected — participant camera is currently off."
                        : callStatus === "authorizing"
                          ? "Verifying appointment access and creating secure signaling room…"
                          : callStatus === "connecting" || callStatus === "reconnecting"
                            ? "Negotiating peer-to-peer WebRTC media connection…"
                            : `Approved! Waiting for ${displayRemoteName} media stream…`}
                    </p>
                  )}
                </div>
              )}

              {/* Media Permission Notice */}
              {mediaNotice && (
                <div className="absolute top-4 left-4 right-4 sm:right-auto sm:max-w-md px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-[11px] text-amber-200 backdrop-blur-md">
                  {mediaNotice}
                </div>
              )}

              {/* Local Picture-in-Picture Stream */}
              <div className="absolute bottom-20 right-4 w-32 sm:w-52 [@media(max-height:30rem)]:w-36 aspect-video rounded-2xl overflow-hidden bg-[#151821] border border-white/15 shadow-2xl">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${camOff && !screenSharing ? "hidden" : "block"
                    }`}
                />
                {camOff && !screenSharing && (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                    <VideoOff className="w-5 h-5" />
                    <span className="text-[11px] font-medium">Camera Off</span>
                  </div>
                )}
                <div className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded-md bg-black/60 max-w-[calc(100%-1rem)] truncate text-[11px] font-medium text-white">
                  {screenSharing
                    ? "Your Screen"
                    : `${sessionConfig?.localDisplayName || localName} (You)`}
                </div>
              </div>

              {/* Bottom In-Call Controls */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2.5 px-3 sm:px-4 py-2 rounded-full bg-black/70 border border-white/15 backdrop-blur-md shadow-xl">
                <button
                  type="button"
                  onClick={() => void toggleMic()}
                  title={micMuted ? "Unmute microphone" : "Mute microphone"}
                  className={`tap w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${micMuted
                    ? "bg-rose-500/90 hover:bg-rose-500 text-white"
                    : "bg-white/10 hover:bg-white/20 text-white"
                    }`}
                >
                  {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  title={camOff ? "Turn camera on" : "Turn camera off"}
                  className={`tap w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${camOff
                    ? "bg-rose-500/90 hover:bg-rose-500 text-white"
                    : "bg-white/10 hover:bg-white/20 text-white"
                    }`}
                >
                  {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                </button>

                {approved && (
                  <>
                    <button
                      type="button"
                      onClick={() => void toggleScreenShare()}
                      title={screenSharing ? "Stop sharing screen" : "Share screen"}
                      className={`tap w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${screenSharing
                        ? "bg-emerald-500/90 hover:bg-emerald-500 text-white"
                        : "bg-white/10 hover:bg-white/20 text-white"
                        }`}
                    >
                      {screenSharing ? (
                        <MonitorOff className="w-4 h-4" />
                      ) : (
                        <MonitorUp className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={ending}
                      onClick={() => void handleEndCall(false)}
                      title="End call"
                      aria-label="End call"
                      className="h-10 px-4 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <PhoneOff className="w-4 h-4" />
                      <span className="hidden sm:inline">End</span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>

      {/* Completion Confirmation Banner */}
      {completionBanner && !showFeedback && (
        <div className="fixed inset-0 z-[10001] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-[#1D1F22] rounded-3xl p-6 max-w-sm w-full text-center space-y-3 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold">{completionBanner}</h3>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full bg-[#1D1F22] text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Doctor Exit Dialog — Option 1: End Call vs Option 2: End Meeting */}
      {showDoctorExitDialog && (
        <div
          className="fixed inset-0 z-[10001] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="How would you like to leave the consultation?"
        >
          <div className="bg-white text-[#1D1F22] rounded-[28px] max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold">
              How would you like to leave the consultation?
            </h3>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => void handleDoctorTempExit()}
                className="w-full text-left p-4 rounded-2xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/60 transition-colors cursor-pointer space-y-1"
              >
                <p className="text-sm font-bold text-[#1D1F22]">End Call</p>
                <p className="text-xs text-[#64748B]">
                  Leave the call temporarily. You can rejoin this consultation.
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDoctorExitDialog(false);
                  setShowConfirmEndMeeting(true);
                }}
                className="w-full text-left p-4 rounded-2xl border border-rose-200 hover:bg-rose-50/80 transition-colors cursor-pointer space-y-1"
              >
                <p className="text-sm font-bold text-[#C8161F]">End Meeting</p>
                <p className="text-xs text-[#64748B]">
                  End the consultation for everyone and mark the appointment as completed.
                </p>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowDoctorExitDialog(false)}
              className="w-full py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1D1F22] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Final Confirmation for Permanent End Meeting */}
      {showConfirmEndMeeting && (
        <div
          className="fixed inset-0 z-[10002] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm End Meeting"
        >
          <div className="bg-white text-[#1D1F22] rounded-[28px] max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold">End Meeting Permanently?</h3>
            <p className="text-xs text-[#545B61] leading-relaxed">
              Are you sure you want to end this consultation? This action will complete the appointment and disconnect all participants.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmEndMeeting(false)}
                className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1D1F22] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={ending}
                onClick={() => void handleDoctorPermanentEndMeeting()}
                className="px-5 py-2.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {ending ? "Ending…" : "Confirm End Meeting"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Patient Modal when Doctor Requests Emergency Reschedule */}
      {rescheduleAlert && effectiveRole === "patient" && (
        <div
          className="fixed inset-0 z-[10002] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Your Doctor Has Requested a Reschedule"
        >
          <div className="bg-white text-[#1D1F22] rounded-[28px] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                <CalendarClock className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold">
                  Your Doctor Has Requested a Reschedule
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Your doctor is currently unavailable and has requested that you select another appointment time.
                </p>
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1">
              {rescheduleAlert.category && (
                <p className="text-[10px] font-bold uppercase tracking-wide text-amber-800">
                  {rescheduleAlert.category}
                </p>
              )}
              <p className="text-[#1D1F22] font-medium leading-relaxed">
                &ldquo;{rescheduleAlert.reason}&rdquo;
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onCallUpdatedRef.current?.();
                  onClose();
                }}
                className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1D1F22] cursor-pointer"
              >
                Reschedule Later
              </button>
              <a
                href="/booking"
                className="px-5 py-2.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-semibold"
              >
                Choose New Time
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Doctor Emergency Reschedule Modal right inside the room */}
      <DoctorRescheduleModal
        open={showDoctorRescheduleModal}
        appointmentId={appointmentId}
        patientName={displayRemoteName}
        scheduledAt={scheduledAtIso}
        onClose={() => setShowDoctorRescheduleModal(false)}
        onSubmitted={(reason, category) => {
          sendSignal({
            type: "reschedule-requested",
            from: "doctor",
            reason,
            category,
          });
          cleanupAll();
          onCallUpdatedRef.current?.();
          onClose();
        }}
      />
    </motion.div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
