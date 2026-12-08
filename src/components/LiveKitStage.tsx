import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Hand,
  Headphones,
  LayoutGrid,
  LogOut,
  Mic,
  MicOff,
  MonitorUp,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  UserCheck,
  UserMinus,
  Users,
  Video,
  VideoOff,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ConnectionState,
  LocalParticipant,
  Participant,
  RemoteParticipant,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from 'livekit-client';
import { api } from '../lib/api';
import { formatGhanaDateTime } from '../lib/time';
import type {
  ClassroomAttendanceRecord,
  ClassroomJoinMode,
  ClassroomMediaStatus,
  PublicUser,
  VirtualClassroom,
} from '../types/lms';

interface LiveKitStageProps {
  classroom: VirtualClassroom;
  user: PublicUser | null;
  initialJoinMode?: ClassroomJoinMode;
  mediaStatus: ClassroomMediaStatus | null;
  onClassroomUpdate: (next: VirtualClassroom) => void;
  onRealtimeSignal?: (payload: { type: string; senderId?: string; message?: string }) => void;
}

interface ParsedMeta {
  userId?: string;
  role?: string;
  isHost?: boolean;
  joinMode?: ClassroomJoinMode;
}

function parseParticipantMeta(participant: Participant): ParsedMeta {
  try {
    if (participant.metadata) {
      return JSON.parse(participant.metadata) as ParsedMeta;
    }
  } catch {
    // ignore malformed metadata
  }
  return {};
}

interface TrackVideoElementProps {
  track?: Track | null;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}

const TrackVideoElement: React.FC<TrackVideoElementProps> = ({ track, muted = false, mirror = false, className = '' }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !track) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={`w-full h-full object-cover ${mirror ? 'scale-x-[-1]' : ''} ${className}`}
    />
  );
};

interface TrackAudioPlayerProps {
  track: Track;
}

const TrackAudioPlayer: React.FC<TrackAudioPlayerProps> = ({ track }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
};

function formatDurationSeconds(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'Active';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export const LiveKitStage: React.FC<LiveKitStageProps> = ({
  classroom,
  user,
  initialJoinMode = 'video',
  mediaStatus,
  onClassroomUpdate,
  onRealtimeSignal,
}) => {
  const isAdmin = user?.role === 'admin';
  const isVerifiedTeacher =
    user?.role === 'instructor' && user.teacherStatus === 'Verified' && !user.isSuspended;
  const isHost = Boolean(
    user &&
      (isAdmin ||
        classroom.createdByUserId === user.id ||
        classroom.assignedTeacherIds.includes(user.id) ||
        isVerifiedTeacher)
  );

  // Room & Media UI State
  const roomRef = useRef<Room | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [joinMode, setJoinMode] = useState<ClassroomJoinMode>(initialJoinMode);
  const [disableIncomingVideo, setDisableIncomingVideo] = useState<boolean>(initialJoinMode === 'audio_only');
  const [joining, setJoining] = useState(false);
  const [stageError, setStageError] = useState('');
  const [stageNotice, setStageNotice] = useState('');
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);

  // Local media track toggles
  const [isMicOn, setIsMicOn] = useState(false);
  const [isCamOn, setIsCamOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [togglingMedia, setTogglingMedia] = useState(false);

  // Gallery / Speaker View + Pagination (selective subscription keeps bandwidth efficient)
  const [viewMode, setViewMode] = useState<'gallery' | 'speaker'>('gallery');
  const [pageIndex, setPageIndex] = useState(0);
  const [isCompactViewport, setIsCompactViewport] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  // LiveKit state snapshots triggered via render tick
  const [roomTick, setRoomTick] = useState(0);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<string[]>([]);
  const [showHostDrawer, setShowHostDrawer] = useState(isHost);
  const [hostTab, setHostTab] = useState<'participants' | 'attendance' | 'access'>('participants');
  const [attendance, setAttendance] = useState<ClassroomAttendanceRecord[]>([]);
  const [eligibleStudents, setEligibleStudents] = useState<
    Array<{ id: string; name: string; email: string; gradeLevel: string; isAdmitted: boolean; isRemoved: boolean }>
  >([]);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [startingOrEnding, setStartingOrEnding] = useState(false);

  const isConnected =
    connectionState === ConnectionState.Connected ||
    connectionState === ConnectionState.Reconnecting ||
    connectionState === ConnectionState.SignalReconnecting;

  const isHostMutedMe = Boolean(user && !isHost && classroom.mutedParticipantIds.includes(user.id));
  const isHostBlockedMyCam = Boolean(user && !isHost && classroom.cameraBlockedParticipantIds.includes(user.id));
  const isMyHandRaised = Boolean(user && classroom.raisedHandParticipantIds.includes(user.id));

  // Responsive page size: 4 video tiles on mobile, 9 on desktop (only visible page subscribes to camera video)
  const pageSize = isCompactViewport ? 4 : 9;

  useEffect(() => {
    setJoinMode(initialJoinMode);
    if (initialJoinMode === 'audio_only') {
      setDisableIncomingVideo(true);
    }
  }, [initialJoinMode]);

  useEffect(() => {
    const onResize = () => setIsCompactViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const refreshAttendance = useCallback(async () => {
    if (!isHost) return;
    try {
      const res = await api.getClassroomAttendance(classroom.id);
      setAttendance(Array.isArray(res.attendance) ? res.attendance : []);
      if (Array.isArray(res.eligibleStudents)) {
        setEligibleStudents(res.eligibleStudents);
      }
    } catch {
      // non-fatal
    }
  }, [classroom.id, isHost]);

  useEffect(() => {
    refreshAttendance();
  }, [refreshAttendance, classroom.status]);

  // Periodically refresh classroom moderation/hand state when connected
  useEffect(() => {
    if (!isConnected) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.getVirtualClassroom(classroom.id);
        onClassroomUpdate(res.classroom);
        if (isHost) {
          refreshAttendance();
        }
      } catch {
        // silent poll
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [classroom.id, isConnected, isHost, onClassroomUpdate, refreshAttendance]);

  // Disconnect on classroom change or unmount
  useEffect(() => {
    return () => {
      if (roomRef.current) {
        roomRef.current.disconnect().catch(() => {});
        roomRef.current = null;
        api.leaveVirtualClassroom(classroom.id).catch(() => {});
      }
    };
  }, [classroom.id]);

  // Build ordered participant list (local + remotes, host first, active speakers prioritized)
  const allParticipants = useMemo(() => {
    const room = roomRef.current;
    if (!room || connectionState === ConnectionState.Disconnected) return [] as Participant[];
    const remotes = Array.from(room.remoteParticipants.values());
    const combined: Participant[] = [room.localParticipant, ...remotes];
    return combined.sort((a, b) => {
      const aMeta = parseParticipantMeta(a);
      const bMeta = parseParticipantMeta(b);
      if (aMeta.isHost && !bMeta.isHost) return -1;
      if (!aMeta.isHost && bMeta.isHost) return 1;
      const aSpeaking = activeSpeakerIds.includes(a.identity) || a.isSpeaking;
      const bSpeaking = activeSpeakerIds.includes(b.identity) || b.isSpeaking;
      if (aSpeaking && !bSpeaking) return -1;
      if (!aSpeaking && bSpeaking) return 1;
      if (a instanceof LocalParticipant) return -1;
      if (b instanceof LocalParticipant) return 1;
      return (a.name || a.identity).localeCompare(b.name || b.identity);
    });
  }, [connectionState, roomTick, activeSpeakerIds]);

  const totalPages = Math.max(1, Math.ceil(allParticipants.length / pageSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);

  useEffect(() => {
    if (pageIndex !== safePageIndex) {
      setPageIndex(safePageIndex);
    }
  }, [pageIndex, safePageIndex]);

  // Active Screen Share publication (from any participant)
  const activeScreenShare = useMemo(() => {
    for (const p of allParticipants) {
      const pub = p.getTrackPublication(Track.Source.ScreenShare);
      if (pub?.track && !pub.isMuted) {
        return { participant: p, track: pub.track };
      }
      if (p instanceof RemoteParticipant && pub && pub.isSubscribed && pub.videoTrack) {
        return { participant: p, track: pub.videoTrack };
      }
    }
    return null;
  }, [allParticipants, roomTick]);

  // Primary speaker for Speaker View
  const spotlightParticipant = useMemo(() => {
    if (allParticipants.length === 0) return null;
    for (const id of activeSpeakerIds) {
      const match = allParticipants.find((p) => p.identity === id);
      if (match) return match;
    }
    const hostParticipant = allParticipants.find((p) => parseParticipantMeta(p).isHost);
    return hostParticipant || allParticipants[0];
  }, [allParticipants, activeSpeakerIds]);

  // Visible participants on current page (Gallery) or spotlight + mini strip (Speaker View)
  const visibleCameraParticipants = useMemo(() => {
    if (viewMode === 'speaker') {
      const strip = allParticipants.slice(safePageIndex * pageSize, (safePageIndex + 1) * pageSize);
      if (spotlightParticipant && !strip.some((p) => p.identity === spotlightParticipant.identity)) {
        return [spotlightParticipant, ...strip.slice(0, Math.max(0, pageSize - 1))];
      }
      return strip;
    }
    return allParticipants.slice(safePageIndex * pageSize, (safePageIndex + 1) * pageSize);
  }, [allParticipants, viewMode, safePageIndex, pageSize, spotlightParticipant]);

  // Bandwidth Protection: Only subscribe to camera video tracks for currently visible participants!
  useEffect(() => {
    const room = roomRef.current;
    if (!room || !isConnected) return;

    const visibleCameraIds = new Set(visibleCameraParticipants.map((p) => p.identity));
    if (spotlightParticipant && viewMode === 'speaker') {
      visibleCameraIds.add(spotlightParticipant.identity);
    }

    for (const remote of room.remoteParticipants.values()) {
      for (const pub of remote.trackPublications.values()) {
        if (!(pub instanceof RemoteTrackPublication)) continue;
        if (pub.source === Track.Source.Microphone || pub.source === Track.Source.ScreenShareAudio) {
          if (!pub.isSubscribed) pub.setSubscribed(true);
        } else if (pub.source === Track.Source.ScreenShare) {
          if (!pub.isSubscribed) pub.setSubscribed(true);
        } else if (pub.source === Track.Source.Camera) {
          const shouldSubscribeVideo = !disableIncomingVideo && visibleCameraIds.has(remote.identity);
          if (pub.isSubscribed !== shouldSubscribeVideo) {
            pub.setSubscribed(shouldSubscribeVideo);
          }
        }
      }
    }
  }, [isConnected, visibleCameraParticipants, spotlightParticipant, viewMode, disableIncomingVideo, roomTick]);

  // Enforced host mute & camera lock synchronization when server restricts participant
  useEffect(() => {
    const room = roomRef.current;
    if (!room || !isConnected) return;
    if (isHostMutedMe && isMicOn) {
      room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
      setIsMicOn(false);
      setStageNotice('Your microphone was muted by the classroom teacher/host.');
    }
    if (isHostBlockedMyCam && isCamOn) {
      room.localParticipant.setCameraEnabled(false).catch(() => {});
      setIsCamOn(false);
      setStageNotice('Your camera was turned off by the classroom teacher/host.');
    }
  }, [isHostMutedMe, isHostBlockedMyCam, isMicOn, isCamOn, isConnected]);

  const handleJoinClassroom = async (chosenMode: ClassroomJoinMode) => {
    if (!user) {
      setStageError('Please sign in to join this classroom.');
      return;
    }
    setStageError('');
    setStageNotice('');
    setJoining(true);
    setJoinMode(chosenMode);
    if (chosenMode === 'audio_only') {
      setDisableIncomingVideo(true);
    }

    try {
      const tokenRes = await api.joinVirtualClassroomToken(classroom.id, chosenMode);
      onClassroomUpdate(tokenRes.classroom);
      if (tokenRes.mode !== 'livekit' || !tokenRes.wsUrl || !tokenRes.token) {
        throw new Error('LiveKit SFU token unavailable. Refresh the classroom to use the Built-In WebRTC engine.');
      }

      if (roomRef.current) {
        await roomRef.current.disconnect().catch(() => {});
      }

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        disconnectOnPageLeave: true,
        publishDefaults: {
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360, VideoPresets.h720],
        },
      });

      const bump = () => setRoomTick((t) => t + 1);

      room
        .on(RoomEvent.ConnectionStateChanged, (state) => {
          setConnectionState(state);
          bump();
        })
        .on(RoomEvent.Reconnecting, () => {
          setStageNotice('Connection interrupted — reconnecting to B.H.G Virtual Classroom...');
          bump();
        })
        .on(RoomEvent.Reconnected, () => {
          setStageNotice('Connection restored.');
          bump();
        })
        .on(RoomEvent.ParticipantConnected, bump)
        .on(RoomEvent.ParticipantDisconnected, bump)
        .on(RoomEvent.TrackPublished, bump)
        .on(RoomEvent.TrackUnpublished, bump)
        .on(RoomEvent.TrackSubscribed, bump)
        .on(RoomEvent.TrackUnsubscribed, bump)
        .on(RoomEvent.TrackMuted, () => {
          setIsMicOn(room.localParticipant.isMicrophoneEnabled);
          setIsCamOn(room.localParticipant.isCameraEnabled);
          setIsScreenSharing(room.localParticipant.isScreenShareEnabled);
          bump();
        })
        .on(RoomEvent.TrackUnmuted, () => {
          setIsMicOn(room.localParticipant.isMicrophoneEnabled);
          setIsCamOn(room.localParticipant.isCameraEnabled);
          setIsScreenSharing(room.localParticipant.isScreenShareEnabled);
          bump();
        })
        .on(RoomEvent.LocalTrackPublished, () => {
          setIsMicOn(room.localParticipant.isMicrophoneEnabled);
          setIsCamOn(room.localParticipant.isCameraEnabled);
          setIsScreenSharing(room.localParticipant.isScreenShareEnabled);
          bump();
        })
        .on(RoomEvent.LocalTrackUnpublished, () => {
          setIsMicOn(room.localParticipant.isMicrophoneEnabled);
          setIsCamOn(room.localParticipant.isCameraEnabled);
          setIsScreenSharing(room.localParticipant.isScreenShareEnabled);
          bump();
        })
        .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          setActiveSpeakerIds(speakers.map((s) => s.identity));
          bump();
        })
        .on(RoomEvent.ParticipantPermissionsChanged, (prev, participant) => {
          if (participant.identity === room.localParticipant.identity) {
            const allowedMic = room.localParticipant.permissions?.canPublish ?? false;
            if (!allowedMic) {
              setIsMicOn(false);
              setStageNotice('Your microphone permission was paused by the teacher.');
            }
          }
          bump();
        })
        .on(RoomEvent.DataReceived, (payload) => {
          try {
            const decoded = JSON.parse(new TextDecoder().decode(payload)) as {
              type: string;
              senderId?: string;
              message?: string;
            };
            onRealtimeSignal?.(decoded);
            if (decoded.type === 'hand_raise' || decoded.type === 'moderation' || decoded.type === 'classroom_ended') {
              api
                .getVirtualClassroom(classroom.id)
                .then((r) => onClassroomUpdate(r.classroom))
                .catch(() => {});
            }
          } catch {
            // ignore binary/non-json packets
          }
        })
        .on(RoomEvent.Disconnected, () => {
          setConnectionState(ConnectionState.Disconnected);
          setIsMicOn(false);
          setIsCamOn(false);
          setIsScreenSharing(false);
          bump();
        });

      roomRef.current = room;
      await room.connect(tokenRes.wsUrl, tokenRes.token, { autoSubscribe: false });
      setConnectionState(room.state);

      // Start browser audio cleanly (handles Safari/Android autoplay guardrails)
      try {
        await room.startAudio();
        setAudioPlaybackBlocked(false);
      } catch {
        setAudioPlaybackBlocked(true);
      }

      // Apply chosen join mode cleanly without crashing if camera/mic blocked by OS/browser
      const serverMuted = tokenRes.classroom.mutedParticipantIds.includes(user.id);
      if (chosenMode === 'video') {
        try {
          await room.localParticipant.setCameraEnabled(true);
          setIsCamOn(true);
        } catch {
          setStageNotice('Joined classroom without camera (camera unavailable or permission denied).');
        }
      } else {
        await room.localParticipant.setCameraEnabled(false).catch(() => {});
        setIsCamOn(false);
      }

      if (!serverMuted) {
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
          setIsMicOn(true);
        } catch {
          setIsMicOn(false);
        }
      } else {
        setIsMicOn(false);
        setStageNotice('Joined classroom with microphone muted by classroom host.');
      }

      if (isHost) {
        refreshAttendance();
      }
      bump();
    } catch (err) {
      setConnectionState(ConnectionState.Disconnected);
      setStageError(err instanceof Error ? err.message : 'Unable to connect to B.H.G Virtual Classroom.');
    } finally {
      setJoining(false);
    }
  };

  const handleLeaveClassroom = async () => {
    try {
      if (roomRef.current) {
        await roomRef.current.disconnect();
        roomRef.current = null;
      }
      await api.leaveVirtualClassroom(classroom.id).catch(() => {});
      setConnectionState(ConnectionState.Disconnected);
      setIsMicOn(false);
      setIsCamOn(false);
      setIsScreenSharing(false);
      setStageNotice('You have left the live classroom.');
      if (isHost) refreshAttendance();
    } catch {
      // ignore
    }
  };

  const handleToggleMic = async () => {
    const room = roomRef.current;
    if (!room || !isConnected) return;
    if (isHostMutedMe && !isMicOn) {
      setStageError('The classroom teacher muted your microphone. Raise your hand to request permission to speak.');
      return;
    }
    setStageError('');
    setTogglingMedia(true);
    try {
      const next = !room.localParticipant.isMicrophoneEnabled;
      await room.localParticipant.setMicrophoneEnabled(next);
      setIsMicOn(next);
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to toggle microphone.');
    } finally {
      setTogglingMedia(false);
    }
  };

  const handleToggleCamera = async () => {
    const room = roomRef.current;
    if (!room || !isConnected) return;
    if (isHostBlockedMyCam && !isCamOn) {
      setStageError('The classroom teacher disabled your camera. Raise your hand or wait for camera permission.');
      return;
    }
    setStageError('');
    setTogglingMedia(true);
    try {
      const next = !room.localParticipant.isCameraEnabled;
      await room.localParticipant.setCameraEnabled(next);
      setIsCamOn(next);
      if (next && joinMode === 'audio_only') {
        setJoinMode('video');
      }
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to access camera.');
    } finally {
      setTogglingMedia(false);
    }
  };

  const handleToggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room || !isConnected) return;
    setStageError('');
    setTogglingMedia(true);
    try {
      const next = !room.localParticipant.isScreenShareEnabled;
      await room.localParticipant.setScreenShareEnabled(next, { audio: false });
      setIsScreenSharing(next);
      setRoomTick((t) => t + 1);
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Screen sharing was cancelled or unavailable on this device.');
    } finally {
      setTogglingMedia(false);
    }
  };

  const handleToggleHand = async () => {
    if (!user) return;
    setStageError('');
    try {
      const nextRaised = !isMyHandRaised;
      const res = await api.toggleClassroomHand(classroom.id, nextRaised);
      onClassroomUpdate(res.classroom);
      if (roomRef.current && isConnected) {
        const bytes = new TextEncoder().encode(
          JSON.stringify({ type: 'hand_raise', senderId: user.id, raised: nextRaised })
        );
        roomRef.current.localParticipant.publishData(bytes, { reliable: true }).catch(() => {});
      }
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to update hand status.');
    }
  };

  const handleStartLesson = async () => {
    setStartingOrEnding(true);
    setStageError('');
    try {
      const res = await api.startVirtualClassroom(classroom.id);
      onClassroomUpdate(res.classroom);
      setStageNotice('Classroom started! Students can now join the live session.');
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to start classroom.');
    } finally {
      setStartingOrEnding(false);
    }
  };

  const handleEndLessonForAll = async () => {
    setStartingOrEnding(true);
    setStageError('');
    try {
      if (roomRef.current && isConnected) {
        const bytes = new TextEncoder().encode(JSON.stringify({ type: 'classroom_ended' }));
        await roomRef.current.localParticipant.publishData(bytes, { reliable: true }).catch(() => {});
        await roomRef.current.disconnect().catch(() => {});
        roomRef.current = null;
      }
      const res = await api.endVirtualClassroom(classroom.id);
      onClassroomUpdate(res.classroom);
      setConnectionState(ConnectionState.Disconnected);
      setStageNotice('Lesson ended for all participants and attendance finalized.');
      refreshAttendance();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to end classroom.');
    } finally {
      setStartingOrEnding(false);
    }
  };

  const handleModerate = async (
    action:
      | 'mute'
      | 'unmute'
      | 'allow_speak'
      | 'mute_all'
      | 'disable_camera'
      | 'allow_camera'
      | 'admit'
      | 'lower_hand'
      | 'clear_hands'
      | 'remove',
    targetUserId?: string
  ) => {
    setModeratingId(targetUserId || action);
    setStageError('');
    try {
      const res = await api.moderateClassroom(classroom.id, { action, targetUserId });
      onClassroomUpdate(res.classroom);
      if (roomRef.current && isConnected) {
        const bytes = new TextEncoder().encode(
          JSON.stringify({ type: 'moderation', action, targetUserId })
        );
        roomRef.current.localParticipant.publishData(bytes, { reliable: true }).catch(() => {});
      }
      refreshAttendance();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Moderation action failed.');
    } finally {
      setModeratingId(null);
    }
  };

  const handleEnableBrowserAudio = async () => {
    if (!roomRef.current) return;
    try {
      await roomRef.current.startAudio();
      setAudioPlaybackBlocked(false);
    } catch {
      setStageError('Please allow audio playback in your browser settings.');
    }
  };

  // All subscribed remote audio tracks (Microphone + ScreenShareAudio) rendered invisibly
  const subscribedAudioTracks = useMemo(() => {
    const room = roomRef.current;
    if (!room || !isConnected) return [] as Array<{ sid: string; track: Track }>;
    const items: Array<{ sid: string; track: Track }> = [];
    for (const remote of room.remoteParticipants.values()) {
      for (const pub of remote.trackPublications.values()) {
        if (
          (pub.source === Track.Source.Microphone || pub.source === Track.Source.ScreenShareAudio) &&
          pub.track
        ) {
          items.push({ sid: pub.trackSid || `${remote.identity}-${pub.source}`, track: pub.track });
        }
      }
    }
    return items;
  }, [isConnected, roomTick]);

  return (
    <div className="space-y-4">
      {/* Audio Elements for Connected Remote Audio Streams */}
      {subscribedAudioTracks.map((item) => (
        <TrackAudioPlayer key={item.sid} track={item.track} />
      ))}

      {/* Notices & Errors */}
      {stageError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
          <span>{stageError}</span>
        </div>
      )}
      {stageNotice && (
        <div className="p-3 rounded-xl bg-brand-offwhite border border-brand-gold/50 text-brand-navy text-xs flex items-center justify-between gap-2">
          <span>{stageNotice}</span>
          <button
            type="button"
            onClick={() => setStageNotice('')}
            className="text-brand-navy/60 hover:text-brand-navy font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Audio Autoplay Fallback Banner */}
      {isConnected && audioPlaybackBlocked && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-3">
          <span className="font-medium">
            Your browser paused classroom audio playback. Tap below to hear the teacher and participants.
          </span>
          <button
            type="button"
            onClick={handleEnableBrowserAudio}
            className="inline-flex items-center gap-1.5 bg-brand-navy text-white px-3.5 py-1.5 rounded-lg font-semibold"
          >
            <Volume2 className="w-3.5 h-3.5" /> Enable Classroom Audio
          </button>
        </div>
      )}

      {/* PRE-JOIN STAGE (Before WebRTC Connection) */}
      {!isConnected ? (
        <div className="bg-brand-navy text-white rounded-2xl border border-brand-gold/30 p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1 font-semibold uppercase tracking-wider ${
                    classroom.status === 'live'
                      ? 'text-emerald-300'
                      : classroom.status === 'ended'
                        ? 'text-white/60'
                        : 'text-brand-gold-light'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  {classroom.status === 'live'
                    ? 'LIVE CLASSROOM ACTIVE'
                    : classroom.status === 'ended'
                      ? 'LESSON ENDED'
                      : 'SCHEDULED CLASSROOM'}
                </span>
                <span className="text-white/40">·</span>
                <span className="text-white/80">
                  {classroom.level} {classroom.className ? `· ${classroom.className}` : ''} · {classroom.subjectName}
                </span>
              </div>
              <h2 className="font-serif text-2xl md:text-3xl font-bold text-white">{classroom.topic}</h2>
              <p className="text-xs text-white/75">
                Host Faculty: {classroom.teacherNames.join(', ') || 'B.H.G Assigned Tutor'} ·{' '}
                {formatGhanaDateTime(classroom.startTimeIso)} ({classroom.durationMinutes} mins) · B.H.G Live Virtual
                Classroom
              </p>
            </div>

            {isHost && (
              <div className="flex flex-wrap items-center gap-2">
                {classroom.status !== 'live' && (
                  <button
                    type="button"
                    disabled={startingOrEnding}
                    onClick={handleStartLesson}
                    className="min-h-11 inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <Play className="w-3.5 h-3.5" /> Start Lesson Now
                  </button>
                )}
                {classroom.status === 'live' && (
                  <button
                    type="button"
                    disabled={startingOrEnding}
                    onClick={handleEndLessonForAll}
                    className="min-h-11 inline-flex items-center gap-2 bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" /> End Lesson
                  </button>
                )}
              </div>
            )}
          </div>

          {!mediaStatus?.configured && (
            <div className="p-4 rounded-xl bg-amber-950/60 border border-amber-400/40 text-amber-100 text-xs space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <WifiOff className="w-4 h-4 text-amber-300" />
                LiveKit WebRTC Media Server Configuration Required
              </p>
              <p className="text-amber-100/85 leading-relaxed">
                {mediaStatus?.message ||
                  'Configure LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in server environment secrets to establish live WebRTC video and audio streams. Classroom schedules, whiteboard, chat, attendance, and shared materials remain active.'}
              </p>
            </div>
          )}

          {!user ? (
            <div className="p-5 rounded-xl bg-white/10 border border-white/15 flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm text-white/90">
                Sign in with your verified B.H.G Student, Teacher, or Administrator account to enter this classroom.
              </p>
            </div>
          ) : classroom.status === 'ended' ? (
            <div className="p-5 rounded-xl bg-white/10 border border-white/15 space-y-2">
              <p className="font-semibold text-sm text-white">This classroom lesson has ended.</p>
              <p className="text-xs text-white/75">
                You can review shared materials, whiteboard notes, and class chat below{isHost ? ' or restart the lesson.' : '.'}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Participation Mode Cards */}
              <div className="grid sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setJoinMode('video');
                    setDisableIncomingVideo(false);
                  }}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    joinMode === 'video'
                      ? 'bg-white text-brand-navy border-brand-gold'
                      : 'bg-white/5 text-white border-white/15 hover:border-brand-gold/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-2 font-serif font-bold text-base">
                      <Video className="w-4 h-4 text-brand-gold" /> Video &amp; Audio Class
                    </span>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                      Standard
                    </span>
                  </div>
                  <p className={`text-xs leading-relaxed ${joinMode === 'video' ? 'text-brand-navy/75' : 'text-white/75'}`}>
                    Join with adaptive HD/simulcast video, gallery &amp; speaker views, and two-way voice participation.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setJoinMode('audio_only');
                    setDisableIncomingVideo(true);
                  }}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    joinMode === 'audio_only'
                      ? 'bg-white text-brand-navy border-brand-gold'
                      : 'bg-white/5 text-white border-white/15 hover:border-brand-gold/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-2 font-serif font-bold text-base">
                      <Headphones className="w-4 h-4 text-brand-gold" /> Audio-Only Mode
                    </span>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                      Low Data
                    </span>
                  </div>
                  <p
                    className={`text-xs leading-relaxed ${
                      joinMode === 'audio_only' ? 'text-brand-navy/75' : 'text-white/75'
                    }`}
                  >
                    Built for low bandwidth: join without camera, save mobile data, listen to your teacher, raise hand,
                    and speak when permitted.
                  </p>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <label className="inline-flex items-center gap-2 text-xs text-white/90 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={disableIncomingVideo}
                    onChange={(e) => setDisableIncomingVideo(e.target.checked)}
                    className="rounded border-white/30"
                  />
                  Disable incoming participant video streams (keep audio &amp; screen share only)
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={joining}
                    onClick={() => handleJoinClassroom(joinMode)}
                    className="min-h-11 inline-flex items-center gap-2 bg-brand-gold hover:bg-brand-gold-light text-brand-navy font-bold px-6 py-2.5 rounded-lg text-sm transition-colors disabled:opacity-60"
                  >
                    {joining ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Connecting...
                      </>
                    ) : (
                      <>
                        {joinMode === 'audio_only' ? <Headphones className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                        {joinMode === 'audio_only' ? 'Join Audio-Only Classroom' : 'Join Live Classroom'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* LIVE CONNECTED STAGE */
        <div className="bg-brand-navy text-white rounded-2xl border border-brand-gold/30 overflow-hidden">
          {/* Top Status & View Mode Bar */}
          <div className="p-3.5 sm:px-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-md ${
                  connectionState === ConnectionState.Connected
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-200'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                {connectionState === ConnectionState.Connected ? 'Connected' : 'Reconnecting...'}
              </span>
              <div className="min-w-0">
                <p className="font-serif font-bold text-sm sm:text-base text-white truncate">{classroom.topic}</p>
                <p className="text-[11px] text-white/70 tabular-nums">
                  {classroom.subjectName} · {allParticipants.length} active participant
                  {allParticipants.length === 1 ? '' : 's'} ·{' '}
                  {disableIncomingVideo ? 'Incoming Video Off (Low Data)' : 'Adaptive Video Active'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-lg bg-white/10 border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('gallery')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md font-semibold ${
                    viewMode === 'gallery' ? 'bg-brand-gold text-brand-navy' : 'text-white/80 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" /> Gallery
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('speaker')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md font-semibold ${
                    viewMode === 'speaker' ? 'bg-brand-gold text-brand-navy' : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" /> Speaker
                </button>
              </div>

              {isHost && (
                <button
                  type="button"
                  onClick={() => setShowHostDrawer((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    showHostDrawer
                      ? 'bg-brand-gold text-brand-navy border-brand-gold'
                      : 'border-white/20 text-white hover:border-brand-gold'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> Host Controls ({allParticipants.length})
                </button>
              )}
            </div>
          </div>

          {/* Active Screen Share Stage */}
          {activeScreenShare && (
            <div className="p-4 border-b border-white/10 bg-black/40 space-y-2">
              <div className="flex items-center justify-between text-xs text-brand-gold-light">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <MonitorUp className="w-4 h-4" /> Screen Share — {activeScreenShare.participant.name || 'Host'}
                </span>
              </div>
              <div className="aspect-[16/9] max-h-[420px] w-full rounded-xl overflow-hidden bg-black border border-white/10">
                <TrackVideoElement
                  track={activeScreenShare.track}
                  muted={true}
                  className="object-contain"
                />
              </div>
            </div>
          )}

          {/* Speaker Spotlight (When in Speaker View) */}
          {viewMode === 'speaker' && spotlightParticipant && (
            <div className="p-4 border-b border-white/10">
              {(() => {
                const p = spotlightParticipant;
                const camPub = p.getTrackPublication(Track.Source.Camera);
                const hasVideo =
                  !disableIncomingVideo && Boolean(camPub?.track) && !camPub?.isMuted && (p instanceof LocalParticipant || camPub?.isSubscribed);
                const isSpeaking = activeSpeakerIds.includes(p.identity) || p.isSpeaking;
                const meta = parseParticipantMeta(p);
                return (
                  <div
                    className={`relative aspect-[16/9] max-h-[380px] w-full rounded-xl overflow-hidden bg-brand-navy-light border ${
                      isSpeaking ? 'ring-2 ring-brand-gold border-brand-gold' : 'border-white/15'
                    }`}
                  >
                    {hasVideo && camPub?.track ? (
                      <TrackVideoElement
                        track={camPub.track}
                        muted={p instanceof LocalParticipant}
                        mirror={p instanceof LocalParticipant}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/80">
                        <div className="w-16 h-16 rounded-full bg-brand-gold/20 border border-brand-gold flex items-center justify-center font-serif text-2xl font-bold text-brand-gold">
                          {(p.name || p.identity).charAt(0).toUpperCase()}
                        </div>
                        <p className="text-sm font-semibold">{p.name || p.identity}</p>
                        <p className="text-xs text-white/60">
                          {disableIncomingVideo ? 'Audio-Only / Low-Data Mode' : 'Camera Off'}
                        </p>
                      </div>
                    )}
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-black/70 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                        {meta.isHost && <ShieldCheck className="w-3.5 h-3.5 text-brand-gold" />}
                        {p.name || p.identity} {p instanceof LocalParticipant ? '(You)' : ''}
                      </span>
                      <span className="px-2 py-1 rounded-md bg-black/70 text-xs inline-flex items-center gap-1">
                        {p.isMicrophoneEnabled ? (
                          <Mic className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <MicOff className="w-3.5 h-3.5 text-red-400" />
                        )}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Paginated Responsive Video Gallery */}
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleCameraParticipants.map((p) => {
                const isLocal = p instanceof LocalParticipant;
                const camPub = p.getTrackPublication(Track.Source.Camera);
                const hasVideo =
                  !disableIncomingVideo && Boolean(camPub?.track) && !camPub?.isMuted && (isLocal || camPub?.isSubscribed);
                const isSpeaking = activeSpeakerIds.includes(p.identity) || p.isSpeaking;
                const handRaised = classroom.raisedHandParticipantIds.includes(p.identity);
                const meta = parseParticipantMeta(p);

                return (
                  <div
                    key={p.identity}
                    className={`relative aspect-[16/10] rounded-xl overflow-hidden bg-brand-navy-light border transition-all ${
                      isSpeaking ? 'ring-2 ring-brand-gold border-brand-gold' : 'border-white/15'
                    }`}
                  >
                    {hasVideo && camPub?.track ? (
                      <TrackVideoElement track={camPub.track} muted={isLocal} mirror={isLocal} />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center">
                        <div className="w-12 h-12 rounded-full bg-brand-gold/20 border border-brand-gold/60 flex items-center justify-center font-serif text-lg font-bold text-brand-gold">
                          {(p.name || p.identity).charAt(0).toUpperCase()}
                        </div>
                        <p className="text-xs font-semibold text-white truncate max-w-full">{p.name || p.identity}</p>
                        <p className="text-[11px] text-white/60">
                          {disableIncomingVideo && !isLocal
                            ? 'Incoming video off'
                            : meta.joinMode === 'audio_only'
                              ? 'Audio-only'
                              : 'Camera off'}
                        </p>
                      </div>
                    )}

                    {/* Top badges */}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      {meta.isHost ? (
                        <span className="px-2 py-0.5 rounded bg-brand-gold text-brand-navy text-[10px] font-bold uppercase tracking-wider">
                          Teacher
                        </span>
                      ) : (
                        <span />
                      )}
                      {handRaised && (
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-brand-navy text-[11px] font-bold inline-flex items-center gap-1">
                          <Hand className="w-3 h-3" /> Hand Raised
                        </span>
                      )}
                    </div>

                    {/* Bottom Nameplate */}
                    <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-black/75 text-white text-xs font-medium truncate">
                        {p.name || p.identity} {isLocal ? '(You)' : ''}
                      </span>
                      <span className="p-1 rounded bg-black/75">
                        {p.isMicrophoneEnabled ? (
                          <Mic className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <MicOff className="w-3.5 h-3.5 text-red-400" />
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Gallery Pagination Bar */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-3 pt-1 text-xs">
                <span className="text-white/70 tabular-nums">
                  Showing page {safePageIndex + 1} of {totalPages} ({allParticipants.length} participants · only active
                  page video streams downloaded)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePageIndex === 0}
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/20 hover:border-brand-gold disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={safePageIndex >= totalPages - 1}
                    onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/20 hover:border-brand-gold disabled:opacity-40"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Control Dock (Mobile & Desktop Friendly) */}
          <div className="p-3.5 sm:px-5 border-t border-white/10 bg-black/25 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={togglingMedia}
                onClick={handleToggleMic}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  isMicOn
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : isHostMutedMe
                      ? 'bg-red-700/80 text-white cursor-not-allowed'
                      : 'bg-red-600 hover:bg-red-500 text-white'
                }`}
              >
                {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                {isMicOn ? 'Mute Mic' : isHostMutedMe ? 'Muted by Host' : 'Unmute Mic'}
              </button>

              <button
                type="button"
                disabled={togglingMedia}
                onClick={handleToggleCamera}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  isCamOn
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : isHostBlockedMyCam
                      ? 'bg-red-700/80 text-white cursor-not-allowed'
                      : 'bg-white/10 hover:bg-white/20 text-white/80'
                }`}
              >
                {isCamOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                {isCamOn ? 'Camera Off' : isHostBlockedMyCam ? 'Camera Disabled by Host' : 'Camera On'}
              </button>

              {isHost && (
                <button
                  type="button"
                  disabled={togglingMedia}
                  onClick={handleToggleScreenShare}
                  className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    isScreenSharing
                      ? 'bg-brand-gold text-brand-navy'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  <MonitorUp className="w-4 h-4" />
                  {isScreenSharing ? 'Stop Share' : 'Share Screen'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setDisableIncomingVideo((v) => !v)}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  disableIncomingVideo
                    ? 'bg-amber-400 text-brand-navy'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {disableIncomingVideo ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                {disableIncomingVideo ? 'Video Off (Data Saver)' : 'Disable Incoming Video'}
              </button>

              <button
                type="button"
                onClick={handleToggleHand}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  isMyHandRaised
                    ? 'bg-amber-400 text-brand-navy'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <Hand className="w-4 h-4" />
                {isMyHandRaised ? 'Lower Hand' : 'Raise Hand'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLeaveClassroom}
                className="min-h-11 inline-flex items-center gap-2 bg-white/15 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
              >
                <LogOut className="w-4 h-4" /> Leave Class
              </button>

              {isHost && (
                <button
                  type="button"
                  disabled={startingOrEnding}
                  onClick={handleEndLessonForAll}
                  className="min-h-11 inline-flex items-center gap-2 bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  <Square className="w-3.5 h-3.5 fill-current" /> End Lesson
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TEACHER / ADMIN HOST MODERATION & ATTENDANCE DRAWER */}
      {isHost && (isConnected || showHostDrawer) && (
        <div className="bg-white rounded-xl border border-brand-navy/15 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-brand-gold" />
              <div>
                <h3 className="font-serif text-lg font-bold text-brand-navy">
                  Teacher &amp; Admin Classroom Moderation
                </h3>
                <p className="text-xs text-brand-navy/65">
                  Manage microphones, raised hands, speaking permissions, and attendance logs.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={moderatingId === 'mute_all'}
                onClick={() => handleModerate('mute_all')}
                className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <MicOff className="w-3.5 h-3.5" /> Mute All Students
              </button>
              {classroom.raisedHandParticipantIds.length > 0 && (
                <button
                  type="button"
                  disabled={moderatingId === 'clear_hands'}
                  onClick={() => handleModerate('clear_hands')}
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy"
                >
                  Clear All Hands ({classroom.raisedHandParticipantIds.length})
                </button>
              )}
            </div>
          </div>

          <div className="inline-flex flex-wrap gap-1 p-1 bg-brand-offwhite rounded-lg border border-brand-navy/10 text-xs">
            <button
              type="button"
              onClick={() => setHostTab('participants')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold ${
                hostTab === 'participants' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Live Participants ({allParticipants.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setHostTab('attendance');
                refreshAttendance();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold ${
                hostTab === 'attendance' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" /> Attendance ({attendance.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setHostTab('access');
                refreshAttendance();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold ${
                hostTab === 'access' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" /> Admit / Access ({eligibleStudents.length})
            </button>
          </div>

          {hostTab === 'participants' ? (
            allParticipants.length === 0 ? (
              <p className="text-xs text-brand-navy/65">
                No participants connected right now. Join the live stage above to view and manage live participants.
              </p>
            ) : (
              <div className="divide-y divide-brand-navy/10">
                {allParticipants.map((p) => {
                  const meta = parseParticipantMeta(p);
                  const isMutedServer = classroom.mutedParticipantIds.includes(p.identity);
                  const isCamBlockedServer = classroom.cameraBlockedParticipantIds.includes(p.identity);
                  const handRaised = classroom.raisedHandParticipantIds.includes(p.identity);
                  const isSelf = p.identity === user?.id;

                  return (
                    <div
                      key={p.identity}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-semibold text-brand-navy truncate">
                          {p.name || p.identity} {isSelf ? '(You)' : ''}
                        </span>
                        {meta.isHost && (
                          <span className="text-[11px] font-semibold text-brand-gold uppercase">Host</span>
                        )}
                        {handRaised && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                            <Hand className="w-3 h-3" /> Hand Raised
                          </span>
                        )}
                        {isMutedServer && <span className="text-red-700 font-semibold">Mic Muted</span>}
                        {isCamBlockedServer && <span className="text-amber-700 font-semibold">Camera Off</span>}
                      </div>

                      {!isSelf && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isMutedServer ? (
                            <button
                              type="button"
                              disabled={moderatingId === p.identity}
                              onClick={() => handleModerate('allow_speak', p.identity)}
                              className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                            >
                              Allow Speak
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={moderatingId === p.identity}
                              onClick={() => handleModerate('mute', p.identity)}
                              className="px-2.5 py-1.5 rounded-md border border-brand-navy/20 hover:border-red-400 text-brand-navy font-semibold"
                            >
                              Mute Mic
                            </button>
                          )}

                          {!meta.isHost &&
                            (isCamBlockedServer ? (
                              <button
                                type="button"
                                disabled={moderatingId === p.identity}
                                onClick={() => handleModerate('allow_camera', p.identity)}
                                className="px-2.5 py-1.5 rounded-md bg-brand-navy hover:bg-brand-gold text-white font-semibold"
                              >
                                Allow Camera
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={moderatingId === p.identity}
                                onClick={() => handleModerate('disable_camera', p.identity)}
                                className="px-2.5 py-1.5 rounded-md border border-brand-navy/20 hover:border-amber-500 text-brand-navy font-semibold"
                              >
                                Disable Camera
                              </button>
                            ))}

                          {handRaised && (
                            <button
                              type="button"
                              disabled={moderatingId === p.identity}
                              onClick={() => handleModerate('lower_hand', p.identity)}
                              className="px-2.5 py-1.5 rounded-md border border-brand-navy/20 text-brand-navy font-semibold"
                            >
                              Lower Hand
                            </button>
                          )}

                          {!meta.isHost && (
                            <button
                              type="button"
                              disabled={moderatingId === p.identity}
                              onClick={() => handleModerate('remove', p.identity)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-200 text-red-700 hover:bg-red-50 font-semibold"
                            >
                              <UserMinus className="w-3 h-3" /> Remove
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : hostTab === 'attendance' ? (
            attendance.length === 0 ? (
              <p className="text-xs text-brand-navy/65">No attendance records recorded for this classroom yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-brand-navy/10 text-brand-navy/60">
                      <th className="py-2 pr-3 font-semibold">Participant</th>
                      <th className="py-2 pr-3 font-semibold">Role</th>
                      <th className="py-2 pr-3 font-semibold">Mode</th>
                      <th className="py-2 pr-3 font-semibold">Joined</th>
                      <th className="py-2 pr-3 font-semibold">Duration</th>
                      <th className="py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-navy/10">
                    {attendance.map((rec) => (
                      <tr key={rec.id}>
                        <td className="py-2.5 pr-3 font-semibold text-brand-navy">{rec.userName}</td>
                        <td className="py-2.5 pr-3 capitalize text-brand-navy/75">
                          {rec.userRole === 'instructor' ? 'Teacher' : rec.userRole}
                        </td>
                        <td className="py-2.5 pr-3">
                          {rec.joinMode === 'audio_only' ? 'Audio-Only' : 'Video & Audio'}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums text-brand-navy/75">
                          {formatGhanaDateTime(rec.joinedAt)}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums text-brand-navy/75">
                          {formatDurationSeconds(rec.durationSeconds)}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`font-semibold ${
                              rec.status === 'present' ? 'text-emerald-700' : 'text-brand-navy/60'
                            }`}
                          >
                            {rec.status === 'present' ? 'Present' : 'Left'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : eligibleStudents.length === 0 ? (
            <p className="text-xs text-brand-navy/65">No registered student accounts found yet.</p>
          ) : (
            <div className="divide-y divide-brand-navy/10">
              {eligibleStudents.map((st) => (
                <div key={st.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-brand-navy">{st.name}</p>
                    <p className="text-[11px] text-brand-navy/60">
                      {st.gradeLevel} · {st.email}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {st.isRemoved ? (
                      <button
                        type="button"
                        disabled={moderatingId === st.id}
                        onClick={() => handleModerate('admit', st.id)}
                        className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                      >
                        Re-Admit Student
                      </button>
                    ) : st.isAdmitted ? (
                      <>
                        <span className="text-emerald-700 font-semibold">Authorized</span>
                        <button
                          type="button"
                          disabled={moderatingId === st.id}
                          onClick={() => handleModerate('remove', st.id)}
                          className="px-2.5 py-1.5 rounded-md border border-red-200 text-red-700 hover:bg-red-50 font-semibold"
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={moderatingId === st.id}
                        onClick={() => handleModerate('admit', st.id)}
                        className="px-2.5 py-1.5 rounded-md bg-brand-navy hover:bg-brand-gold text-white font-semibold"
                      >
                        Admit to Class
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
