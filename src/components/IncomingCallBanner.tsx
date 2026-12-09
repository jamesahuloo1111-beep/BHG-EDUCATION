import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Headphones, PhoneIncoming, PhoneOff, Users, Video, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { IncomingCallSummary } from '../types/lms';

function playSoftRingChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880.0]; // D5 -> A5 gentle chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.35);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Browser autoplay policies may block sound until user interaction
  }
}

export const IncomingCallBanner: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [calls, setCalls] = useState<IncomingCallSummary[]>([]);
  const [mutedRing, setMutedRing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const chimedKeysRef = useRef<Set<string>>(new Set());

  const currentRoomId = new URLSearchParams(location.search).get('room') || '';
  const isOnMeetingStage =
    location.pathname.startsWith('/meetings') || location.pathname.startsWith('/classroom');

  const pollIncoming = useCallback(async () => {
    if (!user || document.hidden) return;
    try {
      const res = await api.getIncomingCalls();
      const filtered = (res.incomingCalls || []).filter((c) => {
        if (dismissedIdsRef.current.has(`${c.meetingId}:${c.ringStartedAt}`)) return false;
        if (isOnMeetingStage && currentRoomId === c.meetingId) return false;
        return true;
      });
      setCalls(filtered);

      if (!mutedRing && filtered.length > 0) {
        const newest = filtered[0];
        const key = `${newest.meetingId}:${newest.ringStartedAt}`;
        if (!chimedKeysRef.current.has(key)) {
          chimedKeysRef.current.add(key);
          playSoftRingChime();
        }
      }
    } catch {
      // Quietly ignore transient network hiccups
    }
  }, [user, isOnMeetingStage, currentRoomId, mutedRing]);

  useEffect(() => {
    if (!user) {
      setCalls([]);
      return;
    }
    void pollIncoming();
    const interval = window.setInterval(() => {
      void pollIncoming();
    }, 4000);
    return () => window.clearInterval(interval);
  }, [user, pollIncoming]);

  const handleAnswer = async (call: IncomingCallSummary, mode: 'video' | 'audio_only') => {
    setBusyId(call.meetingId);
    try {
      await api.respondToMeeting(call.meetingId, 'accepted');
    } catch {
      // Proceed to room even if RSVP request races with join
    } finally {
      dismissedIdsRef.current.add(`${call.meetingId}:${call.ringStartedAt}`);
      setCalls((prev) => prev.filter((c) => c.meetingId !== call.meetingId));
      setBusyId(null);
      navigate(`/meetings?room=${encodeURIComponent(call.meetingId)}&mode=${mode}`);
    }
  };

  const handleDecline = async (call: IncomingCallSummary) => {
    setBusyId(call.meetingId);
    dismissedIdsRef.current.add(`${call.meetingId}:${call.ringStartedAt}`);
    setCalls((prev) => prev.filter((c) => c.meetingId !== call.meetingId));
    try {
      await api.respondToMeeting(call.meetingId, 'declined');
    } catch {
      // Ignore if call already ended
    } finally {
      setBusyId(null);
    }
  };

  if (!user || calls.length === 0) return null;

  return (
    <div
      className="fixed top-20 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] max-w-sm space-y-3 no-print"
      role="alert"
      aria-live="assertive"
    >
      {calls.slice(0, 2).map((call) => {
        const isBusy = busyId === call.meetingId;
        return (
          <div
            key={`${call.meetingId}:${call.ringStartedAt}`}
            className="bg-brand-navy text-white rounded-2xl border-2 border-brand-gold shadow-2xl p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-brand-gold/20 border border-brand-gold text-brand-gold flex items-center justify-center shrink-0 animate-pulse">
                  <PhoneIncoming className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-gold-light">
                    Incoming {call.sessionKind === 'group_call' ? 'Group Video Call' : 'Live Meeting'}
                  </p>
                  <p className="font-serif font-bold text-base leading-snug truncate">
                    {call.callerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMutedRing((m) => !m)}
                title={mutedRing ? 'Unmute call alert chime' : 'Mute call alert chime'}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                {mutedRing ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 space-y-1">
              <p className="text-sm font-semibold text-white line-clamp-2">{call.topic}</p>
              <p className="text-xs text-white/70 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-brand-gold" />
                <span>
                  {call.meetingPurpose} · {call.invitedCount}{' '}
                  {call.invitedCount === 1 ? 'person invited' : 'people invited'}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleAnswer(call, 'video')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                <Video className="w-3.5 h-3.5" />
                Join Video
              </button>
              {call.allowAudioOnly && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleAnswer(call, 'audio_only')}
                  className="inline-flex items-center justify-center gap-1.5 bg-brand-gold hover:bg-brand-gold-light disabled:opacity-50 text-brand-navy px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  Audio
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDecline(call)}
                className="inline-flex items-center justify-center gap-1.5 bg-red-600/90 hover:bg-red-500 disabled:opacity-50 text-white px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                Decline
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
