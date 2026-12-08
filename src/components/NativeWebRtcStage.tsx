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
} from 'lucide-react';
import { api, getAuthToken } from '../lib/api';
import { formatGhanaDateTime } from '../lib/time';
import type {
  ClassroomAttendanceRecord,
  ClassroomChatMessage,
  ClassroomJoinMode,
  ClassroomMediaStatus,
  PublicUser,
  UserRole,
  VirtualClassroom,
} from '../types/lms';

export interface NativeWebRtcStageProps {
  classroom: VirtualClassroom;
  user: PublicUser | null;
  initialJoinMode?: ClassroomJoinMode;
  mediaStatus: ClassroomMediaStatus | null;
  onClassroomUpdate: (next: VirtualClassroom) => void;
  onChatMessage?: (message: ClassroomChatMessage) => void;
  onWhiteboardSync?: (dataUrl: string) => void;
  broadcastWhiteboardRef?: React.MutableRefObject<((dataUrl: string) => void) | null>;
}

interface RemotePeerInfo {
  userId: string;
  name: string;
  role: UserRole;
  isHost: boolean;
  joinMode: ClassroomJoinMode;
  isMicOn: boolean;
  isCamOn: boolean;
  isScreenSharing: boolean;
  joinedAt: number;
}

interface PeerConnectionEntry {
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
  remoteStream: MediaStream;
}

interface TileParticipant {
  id: string;
  name: string;
  role: UserRole;
  isHost: boolean;
  isLocal: boolean;
  joinMode: ClassroomJoinMode;
  isMicOn: boolean;
  isCamOn: boolean;
  isScreenSharing: boolean;
  stream: MediaStream | null;
}

const StreamVideo: React.FC<{
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}> = ({ stream, muted = false, mirror = false, className = '' }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) {
      el.play().catch(() => {});
    }
    return () => {
      if (el.srcObject === stream) {
        el.srcObject = null;
      }
    };
  }, [stream]);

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

const StreamAudio: React.FC<{
  stream: MediaStream;
  onAutoplayBlocked: () => void;
}> = ({ stream, onAutoplayBlocked }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.srcObject = stream;
    el.play().catch(() => {
      onAutoplayBlocked();
    });
    return () => {
      if (el.srcObject === stream) {
        el.srcObject = null;
      }
    };
  }, [stream, onAutoplayBlocked]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
};

function formatDurationSeconds(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'Active';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function buildSignalingUrl(path: string, token: string, roomId: string, mode: ClassroomJoinMode): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${protocol}//${window.location.host}${cleanPath}?token=${encodeURIComponent(token)}&room=${encodeURIComponent(roomId)}&mode=${encodeURIComponent(mode)}`;
}

export const NativeWebRtcStage: React.FC<NativeWebRtcStageProps> = ({
  classroom,
  user,
  initialJoinMode = 'video',
  mediaStatus,
  onClassroomUpdate,
  onChatMessage,
  onWhiteboardSync,
  broadcastWhiteboardRef,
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

  // Connection & UI State
  const [connStatus, setConnStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'reconnecting'>(
    'disconnected'
  );
  const [joinMode, setJoinMode] = useState<ClassroomJoinMode>(initialJoinMode);
  const [disableIncomingVideo, setDisableIncomingVideo] = useState<boolean>(initialJoinMode === 'audio_only');
  const [stageError, setStageError] = useState('');
  const [stageNotice, setStageNotice] = useState('');
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);

  // Local media state
  const [isMicOn, setIsMicOn] = useState(false);
  const [isCamOn, setIsCamOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [togglingMedia, setTogglingMedia] = useState(false);
  const [localDisplayStream, setLocalDisplayStream] = useState<MediaStream | null>(null);

  // Remote peers & speaking detection
  const [remotePeers, setRemotePeers] = useState<Record<string, RemotePeerInfo>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [speakingIds, setSpeakingIds] = useState<string[]>([]);

  // Gallery / Speaker / Pagination
  const [viewMode, setViewMode] = useState<'gallery' | 'speaker'>('gallery');
  const [pageIndex, setPageIndex] = useState(0);
  const [isCompactViewport, setIsCompactViewport] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  // Host moderation & attendance drawer
  const [showHostDrawer, setShowHostDrawer] = useState(isHost);
  const [hostTab, setHostTab] = useState<'participants' | 'attendance' | 'access'>('participants');
  const [attendance, setAttendance] = useState<ClassroomAttendanceRecord[]>([]);
  const [eligibleStudents, setEligibleStudents] = useState<
    Array<{ id: string; name: string; email: string; gradeLevel: string; isAdmitted: boolean; isRemoved: boolean }>
  >([]);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [startingOrEnding, setStartingOrEnding] = useState(false);

  // Mutable refs for WebRTC / WebSocket / Serverless HTTP signaling lifecycle
  const wsRef = useRef<WebSocket | null>(null);
  const activeTransportRef = useRef<'websocket' | 'http_relay'>('websocket');
  const wsOpenedOnceRef = useRef(false);
  const httpCursorRef = useRef<number>(0);
  const httpPollTimerRef = useRef<number | null>(null);
  const httpPollInFlightRef = useRef(false);
  const httpPollFailCountRef = useRef(0);
  const httpSendChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const peersRef = useRef<Map<string, PeerConnectionEntry>>(new Map());
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ]);
  const signalingPathRef = useRef<string>('/ws/classroom');
  const localAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localCamTrackRef = useRef<MediaStreamTrack | null>(null);
  const localScreenTrackRef = useRef<MediaStreamTrack | null>(null);
  const intentionalCloseRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const joinModeRef = useRef<ClassroomJoinMode>(initialJoinMode);
  const isMicOnRef = useRef(false);
  const isCamOnRef = useRef(false);
  const isScreenSharingRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<Map<string, { analyser: AnalyserNode; source: MediaStreamAudioSourceNode }>>(new Map());

  const isConnected = connStatus === 'connected' || connStatus === 'reconnecting';
  const isHostMutedMe = Boolean(user && !isHost && classroom.mutedParticipantIds.includes(user.id));
  const isHostBlockedMyCam = Boolean(user && !isHost && classroom.cameraBlockedParticipantIds.includes(user.id));
  const isMyHandRaised = Boolean(user && classroom.raisedHandParticipantIds.includes(user.id));
  const pageSize = isCompactViewport ? 4 : 9;

  useEffect(() => {
    setJoinMode(initialJoinMode);
    joinModeRef.current = initialJoinMode;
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

  const sendWs = useCallback(
    (payload: Record<string, unknown>) => {
      if (activeTransportRef.current === 'http_relay') {
        if (intentionalCloseRef.current) return;
        httpSendChainRef.current = httpSendChainRef.current
          .catch(() => {})
          .then(() => api.sendClassroomHttpSignal(classroom.id, payload))
          .catch(() => {});
        return;
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(payload));
        } catch {
          // ignore
        }
      }
    },
    [classroom.id]
  );

  // Expose live whiteboard sync broadcast to LiveClassroomPage (supports both WebSocket & HTTP relay)
  useEffect(() => {
    if (!broadcastWhiteboardRef) return;
    broadcastWhiteboardRef.current = (dataUrl: string) => {
      const canBroadcast =
        isHost &&
        (wsRef.current?.readyState === WebSocket.OPEN ||
          (activeTransportRef.current === 'http_relay' && !intentionalCloseRef.current));
      if (canBroadcast) {
        sendWs({ type: 'whiteboard:sync', dataUrl });
      }
    };
    return () => {
      broadcastWhiteboardRef.current = null;
    };
  }, [broadcastWhiteboardRef, isHost, sendWs]);

  const rebuildLocalDisplayStream = useCallback(() => {
    const tracks: MediaStreamTrack[] = [];
    const activeVideo = localScreenTrackRef.current || localCamTrackRef.current;
    if (activeVideo && activeVideo.readyState === 'live' && activeVideo.enabled) {
      tracks.push(activeVideo);
    }
    if (localAudioTrackRef.current && localAudioTrackRef.current.readyState === 'live') {
      tracks.push(localAudioTrackRef.current);
    }
    setLocalDisplayStream(tracks.length > 0 ? new MediaStream(tracks) : null);
  }, []);

  const broadcastLocalState = useCallback(
    (overrides?: Partial<{ isMicOn: boolean; isCamOn: boolean; isScreenSharing: boolean; joinMode: ClassroomJoinMode }>) => {
      const nextMic = overrides?.isMicOn ?? isMicOnRef.current;
      const nextCam = overrides?.isCamOn ?? isCamOnRef.current;
      const nextScreen = overrides?.isScreenSharing ?? isScreenSharingRef.current;
      const nextMode = overrides?.joinMode ?? joinModeRef.current;
      sendWs({
        type: 'peer:state',
        isMicOn: nextMic,
        isCamOn: nextCam,
        isScreenSharing: nextScreen,
        joinMode: nextMode,
      });
    },
    [sendWs]
  );

  const syncTrackToAllPeers = useCallback(
    async (kind: 'audio' | 'video', track: MediaStreamTrack | null) => {
      for (const entry of peersRef.current.values()) {
        const sender = entry.pc.getSenders().find((s) => s.track?.kind === kind);
        if (sender) {
          try {
            await sender.replaceTrack(track);
          } catch {
            // non-fatal
          }
        } else if (track) {
          try {
            entry.pc.addTrack(track, new MediaStream([track]));
          } catch {
            // non-fatal
          }
        }
      }
    },
    []
  );

  const closePeerConnection = useCallback((remoteUserId: string) => {
    const entry = peersRef.current.get(remoteUserId);
    if (entry) {
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.onnegotiationneeded = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // ignore
      }
      peersRef.current.delete(remoteUserId);
    }
    setRemoteStreams((prev) => {
      if (!(remoteUserId in prev)) return prev;
      const next = { ...prev };
      delete next[remoteUserId];
      return next;
    });
  }, []);

  const teardownAllMediaAndConnections = useCallback(
    (callLeaveApi: boolean) => {
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (httpPollTimerRef.current !== null) {
        window.clearInterval(httpPollTimerRef.current);
        httpPollTimerRef.current = null;
      }
      httpPollInFlightRef.current = false;
      httpPollFailCountRef.current = 0;
      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.onmessage = null;
          wsRef.current.onerror = null;
          wsRef.current.close(1000, 'Left classroom');
        } catch {
          // ignore
        }
        wsRef.current = null;
      }

      for (const remoteId of Array.from(peersRef.current.keys())) {
        closePeerConnection(remoteId);
      }
      peersRef.current.clear();

      for (const trackRef of [localAudioTrackRef, localCamTrackRef, localScreenTrackRef]) {
        if (trackRef.current) {
          try {
            trackRef.current.stop();
          } catch {
            // ignore
          }
          trackRef.current = null;
        }
      }

      for (const item of analysersRef.current.values()) {
        try {
          item.source.disconnect();
        } catch {
          // ignore
        }
      }
      analysersRef.current.clear();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }

      isMicOnRef.current = false;
      isCamOnRef.current = false;
      isScreenSharingRef.current = false;
      setIsMicOn(false);
      setIsCamOn(false);
      setIsScreenSharing(false);
      setLocalDisplayStream(null);
      setRemotePeers({});
      setRemoteStreams({});
      setSpeakingIds([]);
      setConnStatus('disconnected');

      if (callLeaveApi) {
        if (activeTransportRef.current === 'http_relay') {
          api.leaveClassroomHttpSignal(classroom.id).catch(() => {});
        }
        api.leaveVirtualClassroom(classroom.id).catch(() => {});
      }
    },
    [classroom.id, closePeerConnection]
  );

  // Clean up on classroom change or unmount
  useEffect(() => {
    return () => {
      teardownAllMediaAndConnections(true);
    };
  }, [teardownAllMediaAndConnections]);

  const getOrCreatePeerConnection = useCallback(
    (remoteUserId: string): PeerConnectionEntry => {
      const existing = peersRef.current.get(remoteUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 4,
      });
      const remoteStream = new MediaStream();
      const entry: PeerConnectionEntry = {
        pc,
        makingOffer: false,
        ignoreOffer: false,
        pendingIce: [],
        remoteStream,
      };
      peersRef.current.set(remoteUserId, entry);

      // Attach current local audio & active video tracks before negotiation
      if (localAudioTrackRef.current && localAudioTrackRef.current.readyState === 'live') {
        pc.addTrack(localAudioTrackRef.current, new MediaStream([localAudioTrackRef.current]));
      }
      const activeVideoTrack = localScreenTrackRef.current || localCamTrackRef.current;
      if (activeVideoTrack && activeVideoTrack.readyState === 'live') {
        pc.addTrack(activeVideoTrack, new MediaStream([activeVideoTrack]));
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({
            type: 'webrtc:ice',
            targetUserId: remoteUserId,
            payload: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const incomingTrack = ev.track;
        const alreadyHas = entry.remoteStream.getTracks().some((t) => t.id === incomingTrack.id);
        if (!alreadyHas) {
          entry.remoteStream.addTrack(incomingTrack);
        }
        incomingTrack.onended = () => {
          entry.remoteStream.removeTrack(incomingTrack);
          setRemoteStreams((prev) => ({ ...prev, [remoteUserId]: new MediaStream(entry.remoteStream.getTracks()) }));
        };
        setRemoteStreams((prev) => ({
          ...prev,
          [remoteUserId]: new MediaStream(entry.remoteStream.getTracks()),
        }));
      };

      pc.onnegotiationneeded = async () => {
        try {
          entry.makingOffer = true;
          await pc.setLocalDescription();
          if (pc.localDescription) {
            sendWs({
              type: 'webrtc:offer',
              targetUserId: remoteUserId,
              payload: pc.localDescription,
            });
          }
        } catch {
          // ignore transient negotiation errors
        } finally {
          entry.makingOffer = false;
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      return entry;
    },
    [sendWs]
  );

  const handleIncomingSignal = useCallback(
    async (msg: Record<string, unknown>) => {
      if (!user) return;
      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'room:init') {
        if (Array.isArray(msg.iceServers) && msg.iceServers.length > 0) {
          iceServersRef.current = msg.iceServers as RTCIceServer[];
        }
        if (msg.classroom && typeof msg.classroom === 'object') {
          onClassroomUpdate(msg.classroom as VirtualClassroom);
        }
        const peerList = Array.isArray(msg.peers) ? (msg.peers as RemotePeerInfo[]) : [];
        const peerMap: Record<string, RemotePeerInfo> = {};
        for (const p of peerList) {
          peerMap[p.userId] = p;
        }
        setRemotePeers(peerMap);
        broadcastLocalState();

        // Initiate WebRTC connections cleanly for every existing peer in the room
        for (const p of peerList) {
          const entry = getOrCreatePeerConnection(p.userId);
          // Even if joining listen-only (no local tracks), ensure we receive audio/video from peer
          if (entry.pc.getTransceivers().length === 0) {
            entry.pc.addTransceiver('audio', { direction: 'recvonly' });
            entry.pc.addTransceiver('video', { direction: 'recvonly' });
          }
        }
        return;
      }

      if (type === 'peer:joined') {
        const peer = msg.peer as RemotePeerInfo | undefined;
        if (!peer || peer.userId === user.id) return;
        setRemotePeers((prev) => ({ ...prev, [peer.userId]: peer }));
        if (isHost) refreshAttendance();
        return;
      }

      if (type === 'peer:state') {
        const peer = msg.peer as RemotePeerInfo | undefined;
        if (!peer || peer.userId === user.id) return;
        setRemotePeers((prev) => ({ ...prev, [peer.userId]: peer }));
        return;
      }

      if (type === 'peer:left') {
        const leftUserId = typeof msg.userId === 'string' ? msg.userId : '';
        if (!leftUserId) return;
        closePeerConnection(leftUserId);
        setRemotePeers((prev) => {
          if (!(leftUserId in prev)) return prev;
          const next = { ...prev };
          delete next[leftUserId];
          return next;
        });
        if (isHost) refreshAttendance();
        return;
      }

      if (type === 'webrtc:offer' || type === 'webrtc:answer') {
        const fromUserId = typeof msg.fromUserId === 'string' ? msg.fromUserId : '';
        const description = msg.payload as RTCSessionDescriptionInit | undefined;
        if (!fromUserId || !description) return;

        const entry = getOrCreatePeerConnection(fromUserId);
        const pc = entry.pc;
        const polite = user.id > fromUserId;
        const offerCollision =
          description.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');
        entry.ignoreOffer = !polite && offerCollision;
        if (entry.ignoreOffer) return;

        try {
          await pc.setRemoteDescription(description);
          // Flush queued ICE candidates now that remote description is applied
          for (const candidate of entry.pendingIce.splice(0)) {
            await pc.addIceCandidate(candidate).catch(() => {});
          }
          if (description.type === 'offer') {
            await pc.setLocalDescription();
            if (pc.localDescription) {
              sendWs({
                type: 'webrtc:answer',
                targetUserId: fromUserId,
                payload: pc.localDescription,
              });
            }
          }
        } catch {
          // ignore transient SDP negotiation failure
        }
        return;
      }

      if (type === 'webrtc:ice') {
        const fromUserId = typeof msg.fromUserId === 'string' ? msg.fromUserId : '';
        const candidate = msg.payload as RTCIceCandidateInit | undefined;
        if (!fromUserId || !candidate) return;
        const entry = getOrCreatePeerConnection(fromUserId);
        if (!entry.pc.remoteDescription) {
          entry.pendingIce.push(candidate);
        } else {
          await entry.pc.addIceCandidate(candidate).catch(() => {});
        }
        return;
      }

      if (type === 'classroom:updated' || type === 'moderation:applied') {
        const nextClassroom = msg.classroom as VirtualClassroom | undefined;
        if (nextClassroom) {
          onClassroomUpdate(nextClassroom);
          // Enforce instant mute or camera lock on local student tracks
          if (!isHost && nextClassroom.mutedParticipantIds.includes(user.id) && isMicOnRef.current) {
            if (localAudioTrackRef.current) {
              localAudioTrackRef.current.enabled = false;
            }
            isMicOnRef.current = false;
            setIsMicOn(false);
            broadcastLocalState({ isMicOn: false });
            setStageNotice('Your microphone was muted by the classroom teacher/host.');
          }
          if (!isHost && nextClassroom.cameraBlockedParticipantIds.includes(user.id) && isCamOnRef.current) {
            if (localCamTrackRef.current) {
              localCamTrackRef.current.enabled = false;
            }
            isCamOnRef.current = false;
            setIsCamOn(false);
            rebuildLocalDisplayStream();
            broadcastLocalState({ isCamOn: false });
            setStageNotice('Your camera was turned off by the classroom teacher/host.');
          }
        }
        if (isHost) refreshAttendance();
        return;
      }

      if (type === 'chat:new' && msg.message && onChatMessage) {
        onChatMessage(msg.message as ClassroomChatMessage);
        return;
      }

      if (type === 'whiteboard:sync' && typeof msg.dataUrl === 'string' && onWhiteboardSync) {
        onWhiteboardSync(msg.dataUrl);
        return;
      }

      if (type === 'peer:removed') {
        const reason =
          typeof msg.reason === 'string'
            ? msg.reason
            : 'You were removed from this classroom by the teacher or administrator.';
        teardownAllMediaAndConnections(false);
        setStageError(reason);
        api
          .getVirtualClassroom(classroom.id)
          .then((r) => onClassroomUpdate(r.classroom))
          .catch(() => {});
        return;
      }

      if (type === 'classroom:ended') {
        teardownAllMediaAndConnections(false);
        setStageNotice('The classroom teacher has ended this lesson.');
        api
          .getVirtualClassroom(classroom.id)
          .then((r) => onClassroomUpdate(r.classroom))
          .catch(() => {});
      }
    },
    [
      broadcastLocalState,
      classroom.id,
      closePeerConnection,
      getOrCreatePeerConnection,
      isHost,
      onChatMessage,
      onClassroomUpdate,
      onWhiteboardSync,
      rebuildLocalDisplayStream,
      refreshAttendance,
      sendWs,
      teardownAllMediaAndConnections,
      user,
    ]
  );

  const startHttpSignaling = useCallback(
    async (chosenMode: ClassroomJoinMode) => {
      activeTransportRef.current = 'http_relay';
      if (httpPollTimerRef.current !== null) {
        window.clearInterval(httpPollTimerRef.current);
        httpPollTimerRef.current = null;
      }
      try {
        const joined = await api.joinClassroomHttpSignal(classroom.id, chosenMode);
        if (intentionalCloseRef.current) return;
        httpCursorRef.current = joined.cursor;
        httpPollFailCountRef.current = 0;
        setConnStatus('connected');
        setStageError('');
        await handleIncomingSignal(joined.roomInit);

        httpPollTimerRef.current = window.setInterval(async () => {
          if (intentionalCloseRef.current || httpPollInFlightRef.current) return;
          httpPollInFlightRef.current = true;
          try {
            const polled = await api.pollClassroomHttpSignals(classroom.id, httpCursorRef.current);
            if (intentionalCloseRef.current) return;
            httpCursorRef.current = polled.cursor;
            if (httpPollFailCountRef.current > 0) {
              httpPollFailCountRef.current = 0;
              setConnStatus('connected');
              setStageNotice('');
            }
            for (const ev of polled.events) {
              if (intentionalCloseRef.current) break;
              await handleIncomingSignal(ev);
            }
          } catch (pollErr) {
            if (intentionalCloseRef.current) return;
            const msg = pollErr instanceof Error ? pollErr.message : '';
            if (msg.toLowerCase().includes('access denied') || msg.toLowerCase().includes('removed')) {
              teardownAllMediaAndConnections(false);
              setStageError(msg);
              return;
            }
            httpPollFailCountRef.current += 1;
            if (httpPollFailCountRef.current >= 10) {
              teardownAllMediaAndConnections(true);
              setStageError('Classroom connection lost. Please check your internet connection and rejoin.');
            } else if (httpPollFailCountRef.current >= 3) {
              setConnStatus('reconnecting');
              setStageNotice('Connection interrupted — restoring classroom sync...');
            }
          } finally {
            httpPollInFlightRef.current = false;
          }
        }, 750);
      } catch (err) {
        if (intentionalCloseRef.current) return;
        teardownAllMediaAndConnections(false);
        setStageError(err instanceof Error ? err.message : 'Unable to establish classroom signaling.');
      }
    },
    [classroom.id, handleIncomingSignal, teardownAllMediaAndConnections]
  );

  const openSignalingSocket = useCallback(
    (chosenMode: ClassroomJoinMode) => {
      const token = getAuthToken();
      if (!token) {
        setStageError('Your session expired. Please sign in again.');
        setConnStatus('disconnected');
        return;
      }

      activeTransportRef.current = 'websocket';
      wsOpenedOnceRef.current = false;
      const wsUrl = buildSignalingUrl(signalingPathRef.current, token, classroom.id, chosenMode);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        wsOpenedOnceRef.current = true;
        reconnectAttemptRef.current = 0;
        setConnStatus('connected');
        setStageError('');
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as Record<string, unknown>;
          handleIncomingSignal(parsed).catch(() => {});
        } catch {
          // ignore malformed packets
        }
      };

      ws.onerror = () => {
        // handled cleanly in onclose
      };

      ws.onclose = (ev) => {
        if (intentionalCloseRef.current) return;
        if (ev.code === 4001 || ev.code === 4003 || ev.code === 4004 || ev.code === 4008 || ev.code === 4009) {
          teardownAllMediaAndConnections(false);
          setStageError(ev.reason || 'Unable to stay connected to this classroom.');
          return;
        }
        // If WebSocket upgrade was never accepted (e.g. serverless platform or restrictive proxy),
        // seamlessly switch to HTTP real-time signaling relay without disconnecting the user.
        if (!wsOpenedOnceRef.current) {
          wsRef.current = null;
          startHttpSignaling(joinModeRef.current).catch(() => {});
          return;
        }
        // Automatic reconnection with exponential backoff
        const attempt = reconnectAttemptRef.current + 1;
        reconnectAttemptRef.current = attempt;
        if (attempt > 6) {
          teardownAllMediaAndConnections(true);
          setStageError('Classroom connection lost. Please check your internet connection and rejoin.');
          return;
        }
        setConnStatus('reconnecting');
        setStageNotice(`Connection interrupted — reconnecting (attempt ${attempt}/6)...`);
        const delayMs = Math.min(8000, 1000 * Math.pow(1.6, attempt - 1));
        reconnectTimerRef.current = window.setTimeout(() => {
          if (!intentionalCloseRef.current) {
            openSignalingSocket(joinModeRef.current);
          }
        }, delayMs);
      };
    },
    [classroom.id, handleIncomingSignal, startHttpSignaling, teardownAllMediaAndConnections]
  );

  // Speaking level detection across local + remote audio streams
  useEffect(() => {
    if (!isConnected || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioCtxRef.current) {
      try {
        audioCtxRef.current = new AudioCtx();
      } catch {
        return;
      }
    }
    const ctx = audioCtxRef.current;

    const ensureAnalyser = (id: string, stream: MediaStream | null) => {
      const hasAudio = Boolean(stream && stream.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled));
      if (!hasAudio) {
        const existing = analysersRef.current.get(id);
        if (existing) {
          try {
            existing.source.disconnect();
          } catch {
            // ignore
          }
          analysersRef.current.delete(id);
        }
        return;
      }
      if (!analysersRef.current.has(id) && stream) {
        try {
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          analysersRef.current.set(id, { analyser, source });
        } catch {
          // ignore audio graph errors
        }
      }
    };

    if (user) {
      ensureAnalyser(
        user.id,
        localAudioTrackRef.current && isMicOn ? new MediaStream([localAudioTrackRef.current]) : null
      );
    }
    for (const [uid, stream] of Object.entries(remoteStreams) as Array<[string, MediaStream]>) {
      ensureAnalyser(uid, stream);
    }

    const buf = new Uint8Array(128);
    const timer = window.setInterval(() => {
      const active: string[] = [];
      for (const [uid, { analyser }] of analysersRef.current.entries()) {
        analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        if (avg > 14) active.push(uid);
      }
      setSpeakingIds((prev) => (prev.join(',') === active.join(',') ? prev : active));
    }, 250);

    return () => window.clearInterval(timer);
  }, [isConnected, isMicOn, remoteStreams, user]);

  const handleJoinClassroom = async (chosenMode: ClassroomJoinMode) => {
    if (!user) {
      setStageError('Please sign in to join this classroom.');
      return;
    }
    setStageError('');
    setStageNotice('');
    setConnStatus('connecting');
    setJoinMode(chosenMode);
    joinModeRef.current = chosenMode;
    if (chosenMode === 'audio_only') {
      setDisableIncomingVideo(true);
    }

    try {
      const joinRes = await api.joinVirtualClassroomToken(classroom.id, chosenMode);
      onClassroomUpdate(joinRes.classroom);
      if (Array.isArray(joinRes.iceServers) && joinRes.iceServers.length > 0) {
        iceServersRef.current = joinRes.iceServers;
      }
      signalingPathRef.current = joinRes.signalingPath || '/ws/classroom';

      const serverMuted = !isHost && joinRes.classroom.mutedParticipantIds.includes(user.id);
      const serverCamBlocked = !isHost && joinRes.classroom.cameraBlockedParticipantIds.includes(user.id);
      const wantVideo = chosenMode === 'video' && !serverCamBlocked;
      const wantAudio = !serverMuted;

      // Acquire local mic/camera gracefully (never block joining if device lacks camera/mic)
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (wantVideo || wantAudio)) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: wantAudio
              ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
              : false,
            video: wantVideo
              ? { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } }
              : false,
          });
          const aTrack = stream.getAudioTracks()[0] || null;
          const vTrack = stream.getVideoTracks()[0] || null;
          if (aTrack) {
            localAudioTrackRef.current = aTrack;
            isMicOnRef.current = true;
            setIsMicOn(true);
          }
          if (vTrack) {
            localCamTrackRef.current = vTrack;
            isCamOnRef.current = true;
            setIsCamOn(true);
          }
        } catch {
          // Retry audio-only if video failed (e.g. desktop without webcam)
          if (wantAudio) {
            try {
              const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                video: false,
              });
              const aTrack = audioOnlyStream.getAudioTracks()[0] || null;
              if (aTrack) {
                localAudioTrackRef.current = aTrack;
                isMicOnRef.current = true;
                setIsMicOn(true);
              }
              if (wantVideo) {
                setStageNotice('Joined with microphone only (camera unavailable or permission denied).');
              }
            } catch {
              setStageNotice(
                'Joined classroom in listen-only mode (microphone/camera unavailable or browser permission denied).'
              );
            }
          }
        }
      } else if (serverMuted) {
        setStageNotice('Joined classroom with microphone muted by classroom host.');
      }

      rebuildLocalDisplayStream();
      intentionalCloseRef.current = false;
      if (joinRes.signalingTransport === 'http_relay') {
        await startHttpSignaling(chosenMode);
      } else {
        openSignalingSocket(chosenMode);
      }
      if (isHost) {
        refreshAttendance();
      }
    } catch (err) {
      teardownAllMediaAndConnections(false);
      setStageError(err instanceof Error ? err.message : 'Unable to join B.H.G Virtual Classroom.');
    }
  };

  const handleLeaveClassroom = async () => {
    teardownAllMediaAndConnections(true);
    setStageNotice('You have left the live classroom.');
    if (isHost) refreshAttendance();
  };

  const handleToggleMic = async () => {
    if (!isConnected) return;
    if (isHostMutedMe && !isMicOnRef.current) {
      setStageError('The classroom teacher muted your microphone. Raise your hand to request permission to speak.');
      return;
    }
    setStageError('');
    setTogglingMedia(true);
    try {
      if (isMicOnRef.current) {
        if (localAudioTrackRef.current) {
          localAudioTrackRef.current.enabled = false;
        }
        isMicOnRef.current = false;
        setIsMicOn(false);
        broadcastLocalState({ isMicOn: false });
      } else {
        if (localAudioTrackRef.current && localAudioTrackRef.current.readyState === 'live') {
          localAudioTrackRef.current.enabled = true;
        } else {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false,
          });
          const track = stream.getAudioTracks()[0] || null;
          if (!track) throw new Error('Microphone track unavailable.');
          localAudioTrackRef.current = track;
          await syncTrackToAllPeers('audio', track);
        }
        isMicOnRef.current = true;
        setIsMicOn(true);
        rebuildLocalDisplayStream();
        broadcastLocalState({ isMicOn: true });
      }
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to access microphone.');
    } finally {
      setTogglingMedia(false);
    }
  };

  const handleToggleCamera = async () => {
    if (!isConnected) return;
    if (isHostBlockedMyCam && !isCamOnRef.current) {
      setStageError('The classroom teacher disabled your camera. Raise your hand or wait for camera permission.');
      return;
    }
    setStageError('');
    setTogglingMedia(true);
    try {
      if (isCamOnRef.current) {
        if (localCamTrackRef.current) {
          localCamTrackRef.current.enabled = false;
        }
        isCamOnRef.current = false;
        setIsCamOn(false);
        rebuildLocalDisplayStream();
        broadcastLocalState({ isCamOn: false });
      } else {
        if (localCamTrackRef.current && localCamTrackRef.current.readyState === 'live') {
          localCamTrackRef.current.enabled = true;
          if (!localScreenTrackRef.current) {
            await syncTrackToAllPeers('video', localCamTrackRef.current);
          }
        } else {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } },
            audio: false,
          });
          const track = stream.getVideoTracks()[0] || null;
          if (!track) throw new Error('Camera track unavailable.');
          localCamTrackRef.current = track;
          if (!localScreenTrackRef.current) {
            await syncTrackToAllPeers('video', track);
          }
        }
        isCamOnRef.current = true;
        setIsCamOn(true);
        if (joinModeRef.current === 'audio_only') {
          joinModeRef.current = 'video';
          setJoinMode('video');
        }
        rebuildLocalDisplayStream();
        broadcastLocalState({ isCamOn: true, joinMode: 'video' });
      }
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to access camera.');
    } finally {
      setTogglingMedia(false);
    }
  };

  const stopScreenShare = useCallback(async () => {
    if (localScreenTrackRef.current) {
      try {
        localScreenTrackRef.current.stop();
      } catch {
        // ignore
      }
      localScreenTrackRef.current = null;
    }
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    const fallbackCam =
      localCamTrackRef.current && localCamTrackRef.current.readyState === 'live' && isCamOnRef.current
        ? localCamTrackRef.current
        : null;
    await syncTrackToAllPeers('video', fallbackCam);
    rebuildLocalDisplayStream();
    broadcastLocalState({ isScreenSharing: false });
  }, [broadcastLocalState, rebuildLocalDisplayStream, syncTrackToAllPeers]);

  const handleToggleScreenShare = async () => {
    if (!isConnected) return;
    setStageError('');
    setTogglingMedia(true);
    try {
      if (isScreenSharingRef.current) {
        await stopScreenShare();
      } else {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          throw new Error('Screen sharing is not supported on this mobile browser. Use desktop Chrome/Edge/Safari.');
        }
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 15, max: 30 } },
          audio: false,
        });
        const screenTrack = displayStream.getVideoTracks()[0] || null;
        if (!screenTrack) throw new Error('No screen video track captured.');
        localScreenTrackRef.current = screenTrack;
        screenTrack.onended = () => {
          stopScreenShare().catch(() => {});
        };
        isScreenSharingRef.current = true;
        setIsScreenSharing(true);
        await syncTrackToAllPeers('video', screenTrack);
        rebuildLocalDisplayStream();
        broadcastLocalState({ isScreenSharing: true });
      }
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Screen sharing was cancelled or unavailable.');
    } finally {
      setTogglingMedia(false);
    }
  };

  const handleToggleHand = async () => {
    if (!user) return;
    setStageError('');
    try {
      const res = await api.toggleClassroomHand(classroom.id, !isMyHandRaised);
      onClassroomUpdate(res.classroom);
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
      const res = await api.endVirtualClassroom(classroom.id);
      onClassroomUpdate(res.classroom);
      teardownAllMediaAndConnections(false);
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
      refreshAttendance();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Moderation action failed.');
    } finally {
      setModeratingId(null);
    }
  };

  const handleEnableBrowserAudio = () => {
    document.querySelectorAll('audio').forEach((el) => {
      el.play().catch(() => {});
    });
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    setAudioPlaybackBlocked(false);
  };

  // Build ordered participant list (host first, active speakers prioritized, then local & remotes)
  const allParticipants = useMemo<TileParticipant[]>(() => {
    if (!isConnected || !user) return [];
    const localTile: TileParticipant = {
      id: user.id,
      name: user.name,
      role: user.role,
      isHost,
      isLocal: true,
      joinMode,
      isMicOn,
      isCamOn,
      isScreenSharing,
      stream: localDisplayStream,
    };
    const remoteTiles: TileParticipant[] = (Object.values(remotePeers) as RemotePeerInfo[]).map((peer) => ({
      id: peer.userId,
      name: peer.name,
      role: peer.role,
      isHost: peer.isHost,
      isLocal: false,
      joinMode: peer.joinMode,
      isMicOn: peer.isMicOn,
      isCamOn: peer.isCamOn,
      isScreenSharing: peer.isScreenSharing,
      stream: remoteStreams[peer.userId] || null,
    }));

    return [localTile, ...remoteTiles].sort((a, b) => {
      if (a.isHost && !b.isHost) return -1;
      if (!a.isHost && b.isHost) return 1;
      const aSpeak = speakingIds.includes(a.id);
      const bSpeak = speakingIds.includes(b.id);
      if (aSpeak && !bSpeak) return -1;
      if (!aSpeak && bSpeak) return 1;
      if (a.isLocal) return -1;
      if (b.isLocal) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [
    isConnected,
    user,
    isHost,
    joinMode,
    isMicOn,
    isCamOn,
    isScreenSharing,
    localDisplayStream,
    remotePeers,
    remoteStreams,
    speakingIds,
  ]);

  const totalPages = Math.max(1, Math.ceil(allParticipants.length / pageSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);

  useEffect(() => {
    if (pageIndex !== safePageIndex) {
      setPageIndex(safePageIndex);
    }
  }, [pageIndex, safePageIndex]);

  const activeScreenShare = useMemo(() => {
    return allParticipants.find((p) => p.isScreenSharing && p.stream && p.stream.getVideoTracks().length > 0) || null;
  }, [allParticipants]);

  const spotlightParticipant = useMemo(() => {
    if (allParticipants.length === 0) return null;
    for (const id of speakingIds) {
      const match = allParticipants.find((p) => p.id === id);
      if (match) return match;
    }
    return allParticipants.find((p) => p.isHost) || allParticipants[0];
  }, [allParticipants, speakingIds]);

  const visibleParticipants = useMemo(() => {
    if (viewMode === 'speaker') {
      const strip = allParticipants.slice(safePageIndex * pageSize, (safePageIndex + 1) * pageSize);
      if (spotlightParticipant && !strip.some((p) => p.id === spotlightParticipant.id)) {
        return [spotlightParticipant, ...strip.slice(0, Math.max(0, pageSize - 1))];
      }
      return strip;
    }
    return allParticipants.slice(safePageIndex * pageSize, (safePageIndex + 1) * pageSize);
  }, [allParticipants, viewMode, safePageIndex, pageSize, spotlightParticipant]);

  const onAutoplayBlocked = useCallback(() => setAudioPlaybackBlocked(true), []);

  return (
    <div className="space-y-4">
      {/* Remote Audio Playback */}
      {isConnected &&
        (Object.entries(remoteStreams) as Array<[string, MediaStream]>).map(([uid, stream]) =>
          stream.getAudioTracks().length > 0 ? (
            <StreamAudio key={uid} stream={stream} onAutoplayBlocked={onAutoplayBlocked} />
          ) : null
        )}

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

      {/* PRE-JOIN STAGE */}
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
                {formatGhanaDateTime(classroom.startTimeIso)} ({classroom.durationMinutes} mins) · B.H.G Native
                Virtual Classroom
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

          <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-400/30 text-emerald-100 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Wifi className="w-4 h-4 text-emerald-300" />
              B.H.G Built-In Native WebRTC Engine Active — Ready for Live Video, Audio-Only &amp; Screen Sharing
            </span>
            {mediaStatus?.message && isAdmin && (
              <span className="text-[11px] text-emerald-200/80">
                Optional LiveKit SFU can be added anytime for very large classes
              </span>
            )}
          </div>

          {!user ? (
            <div className="p-5 rounded-xl bg-white/10 border border-white/15">
              <p className="text-sm text-white/90">
                Sign in with your verified B.H.G Student, Teacher, or Administrator account to enter this classroom.
              </p>
            </div>
          ) : classroom.status === 'ended' ? (
            <div className="p-5 rounded-xl bg-white/10 border border-white/15 space-y-2">
              <p className="font-semibold text-sm text-white">This classroom lesson has ended.</p>
              <p className="text-xs text-white/75">
                You can review shared materials, whiteboard notes, and class chat below
                {isHost ? ' or start a new session.' : '.'}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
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
                    Join directly in your browser with two-way camera video, microphone audio, screen sharing, and gallery/speaker views.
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
                    Built for low mobile connectivity: join without camera, save data, listen to your teacher, raise hand, and speak when permitted.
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
                  Hide incoming participant video streams (keep audio &amp; screen share only)
                </label>

                <button
                  type="button"
                  disabled={connStatus === 'connecting'}
                  onClick={() => handleJoinClassroom(joinMode)}
                  className="min-h-11 inline-flex items-center gap-2 bg-brand-gold hover:bg-brand-gold-light text-brand-navy font-bold px-6 py-2.5 rounded-lg text-sm transition-colors disabled:opacity-60"
                >
                  {connStatus === 'connecting' ? (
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
          )}
        </div>
      ) : (
        /* LIVE CONNECTED STAGE */
        <div className="bg-brand-navy text-white rounded-2xl border border-brand-gold/30 overflow-hidden">
          {/* Top Bar */}
          <div className="p-3.5 sm:px-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-md ${
                  connStatus === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-200'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                {connStatus === 'connected' ? 'Live Connected' : 'Reconnecting...'}
              </span>
              <div className="min-w-0">
                <p className="font-serif font-bold text-sm sm:text-base text-white truncate">{classroom.topic}</p>
                <p className="text-[11px] text-white/70 tabular-nums">
                  {classroom.subjectName} · {allParticipants.length} active participant
                  {allParticipants.length === 1 ? '' : 's'} ·{' '}
                  {disableIncomingVideo ? 'Incoming Video Hidden (Low Data)' : 'B.H.G Native WebRTC'}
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

          {/* Screen Share Spotlight */}
          {activeScreenShare && (
            <div className="p-4 border-b border-white/10 bg-black/40 space-y-2">
              <div className="flex items-center justify-between text-xs text-brand-gold-light">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <MonitorUp className="w-4 h-4" /> Screen Share — {activeScreenShare.name}
                  {activeScreenShare.isLocal ? ' (You)' : ''}
                </span>
              </div>
              <div className="aspect-[16/9] max-h-[420px] w-full rounded-xl overflow-hidden bg-black border border-white/10">
                <StreamVideo stream={activeScreenShare.stream} muted={true} className="object-contain" />
              </div>
            </div>
          )}

          {/* Speaker Spotlight */}
          {viewMode === 'speaker' && spotlightParticipant && (
            <div className="p-4 border-b border-white/10">
              {(() => {
                const p = spotlightParticipant;
                const hasVideo =
                  Boolean(p.stream && p.stream.getVideoTracks().some((t) => t.readyState === 'live')) &&
                  (p.isCamOn || p.isScreenSharing) &&
                  (p.isLocal || !disableIncomingVideo);
                const isSpeaking = speakingIds.includes(p.id);
                return (
                  <div
                    className={`relative aspect-[16/9] max-h-[380px] w-full rounded-xl overflow-hidden bg-brand-navy-light border ${
                      isSpeaking ? 'ring-2 ring-brand-gold border-brand-gold' : 'border-white/15'
                    }`}
                  >
                    {hasVideo ? (
                      <StreamVideo
                        stream={p.stream}
                        muted={true}
                        mirror={p.isLocal && !p.isScreenSharing}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/80">
                        <div className="w-16 h-16 rounded-full bg-brand-gold/20 border border-brand-gold flex items-center justify-center font-serif text-2xl font-bold text-brand-gold">
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                        <p className="text-sm font-semibold">{p.name}</p>
                        <p className="text-xs text-white/60">
                          {disableIncomingVideo && !p.isLocal ? 'Audio-Only / Low-Data Mode' : 'Camera Off'}
                        </p>
                      </div>
                    )}
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-black/70 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                        {p.isHost && <ShieldCheck className="w-3.5 h-3.5 text-brand-gold" />}
                        {p.name} {p.isLocal ? '(You)' : ''}
                      </span>
                      <span className="px-2 py-1 rounded-md bg-black/70 text-xs inline-flex items-center gap-1">
                        {p.isMicOn ? (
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
              {visibleParticipants.map((p) => {
                const hasVideo =
                  Boolean(p.stream && p.stream.getVideoTracks().some((t) => t.readyState === 'live')) &&
                  (p.isCamOn || p.isScreenSharing) &&
                  (p.isLocal || !disableIncomingVideo);
                const isSpeaking = speakingIds.includes(p.id);
                const handRaised = classroom.raisedHandParticipantIds.includes(p.id);

                return (
                  <div
                    key={p.id}
                    className={`relative aspect-[16/10] rounded-xl overflow-hidden bg-brand-navy-light border transition-all ${
                      isSpeaking ? 'ring-2 ring-brand-gold border-brand-gold' : 'border-white/15'
                    }`}
                  >
                    {hasVideo ? (
                      <StreamVideo
                        stream={p.stream}
                        muted={true}
                        mirror={p.isLocal && !p.isScreenSharing}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center">
                        <div className="w-12 h-12 rounded-full bg-brand-gold/20 border border-brand-gold/60 flex items-center justify-center font-serif text-lg font-bold text-brand-gold">
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                        <p className="text-xs font-semibold text-white truncate max-w-full">{p.name}</p>
                        <p className="text-[11px] text-white/60">
                          {disableIncomingVideo && !p.isLocal
                            ? 'Incoming video hidden'
                            : p.joinMode === 'audio_only'
                              ? 'Audio-only'
                              : 'Camera off'}
                        </p>
                      </div>
                    )}

                    {/* Top badges */}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      {p.isHost ? (
                        <span className="px-2 py-0.5 rounded bg-brand-gold text-brand-navy text-[10px] font-bold uppercase tracking-wider">
                          Teacher
                        </span>
                      ) : (
                        <span />
                      )}
                      {handRaised && (
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-brand-navy text-[10px] font-bold inline-flex items-center gap-1">
                          <Hand className="w-3 h-3" /> Hand Raised
                        </span>
                      )}
                    </div>

                    {/* Bottom overlay */}
                    <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
                      <span className="px-2 py-1 rounded bg-black/70 text-[11px] font-semibold text-white truncate">
                        {p.name} {p.isLocal ? '(You)' : ''}
                      </span>
                      <span className="px-1.5 py-1 rounded bg-black/70 inline-flex items-center gap-1 shrink-0">
                        {p.isMicOn ? (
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

            {totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-white/80 pt-1">
                <span>
                  Page {safePageIndex + 1} of {totalPages} ({allParticipants.length} participants)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePageIndex === 0}
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/20 hover:border-brand-gold disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={safePageIndex >= totalPages - 1}
                    onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/20 hover:border-brand-gold disabled:opacity-40"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Host Controls Drawer */}
          {isHost && showHostDrawer && (
            <div className="border-t border-white/10 bg-black/25 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-0.5 rounded-lg bg-white/10 text-xs">
                  <button
                    type="button"
                    onClick={() => setHostTab('participants')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold ${
                      hostTab === 'participants' ? 'bg-brand-gold text-brand-navy' : 'text-white/80'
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
                      hostTab === 'attendance' ? 'bg-brand-gold text-brand-navy' : 'text-white/80'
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
                      hostTab === 'access' ? 'bg-brand-gold text-brand-navy' : 'text-white/80'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" /> Admit / Access ({eligibleStudents.length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={moderatingId !== null}
                    onClick={() => handleModerate('mute_all')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 text-xs font-semibold disabled:opacity-50"
                  >
                    <MicOff className="w-3.5 h-3.5" /> Mute All Students
                  </button>
                  {classroom.raisedHandParticipantIds.length > 0 && (
                    <button
                      type="button"
                      disabled={moderatingId !== null}
                      onClick={() => handleModerate('clear_hands')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white hover:border-brand-gold text-xs font-semibold disabled:opacity-50"
                    >
                      <Hand className="w-3.5 h-3.5" /> Clear Hands ({classroom.raisedHandParticipantIds.length})
                    </button>
                  )}
                </div>
              </div>

              {hostTab === 'participants' && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {allParticipants.map((p) => {
                    const isMutedByHost = classroom.mutedParticipantIds.includes(p.id);
                    const isCamBlockedByHost = classroom.cameraBlockedParticipantIds.includes(p.id);
                    const handRaised = classroom.raisedHandParticipantIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white/5 border border-white/10 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-white truncate">
                            {p.name} {p.isLocal ? '(You)' : ''}
                          </span>
                          {p.isHost && (
                            <span className="px-1.5 py-0.5 rounded bg-brand-gold text-brand-navy text-[10px] font-bold">
                              Host
                            </span>
                          )}
                          {handRaised && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-brand-navy text-[10px] font-bold">
                              Hand Raised
                            </span>
                          )}
                          {isMutedByHost && (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-200 text-[10px] font-semibold">
                              Mic Locked
                            </span>
                          )}
                          {isCamBlockedByHost && (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-200 text-[10px] font-semibold">
                              Cam Locked
                            </span>
                          )}
                        </div>

                        {!p.isHost && !p.isLocal && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isMutedByHost || !p.isMicOn ? (
                              <button
                                type="button"
                                disabled={moderatingId !== null}
                                onClick={() => handleModerate('allow_speak', p.id)}
                                className="px-2 py-1 rounded bg-emerald-600/80 hover:bg-emerald-600 text-white text-[11px] font-semibold"
                              >
                                Allow Speak
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={moderatingId !== null}
                                onClick={() => handleModerate('mute', p.id)}
                                className="px-2 py-1 rounded bg-amber-600/80 hover:bg-amber-600 text-white text-[11px] font-semibold"
                              >
                                Mute
                              </button>
                            )}
                            {isCamBlockedByHost ? (
                              <button
                                type="button"
                                disabled={moderatingId !== null}
                                onClick={() => handleModerate('allow_camera', p.id)}
                                className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold"
                              >
                                Allow Cam
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={moderatingId !== null}
                                onClick={() => handleModerate('disable_camera', p.id)}
                                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold"
                              >
                                Disable Cam
                              </button>
                            )}
                            {handRaised && (
                              <button
                                type="button"
                                disabled={moderatingId !== null}
                                onClick={() => handleModerate('lower_hand', p.id)}
                                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold"
                              >
                                Lower Hand
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={moderatingId !== null}
                              onClick={() => handleModerate('remove', p.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-600/80 hover:bg-red-600 text-white text-[11px] font-semibold"
                            >
                              <UserMinus className="w-3 h-3" /> Remove
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {hostTab === 'attendance' && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {attendance.length === 0 ? (
                    <p className="text-xs text-white/60">No attendance entries recorded yet.</p>
                  ) : (
                    attendance.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white/5 border border-white/10 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-white">{rec.userName}</p>
                          <p className="text-[11px] text-white/65">
                            {rec.userEmail} · {rec.joinMode === 'audio_only' ? 'Audio-Only' : 'Video'} · Joined{' '}
                            {formatGhanaDateTime(rec.joinedAt)}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            rec.status === 'present'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-white/10 text-white/75'
                          }`}
                        >
                          {rec.status === 'present' ? 'Present' : formatDurationSeconds(rec.durationSeconds)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {hostTab === 'access' && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {eligibleStudents.length === 0 ? (
                    <p className="text-xs text-white/60">No student accounts registered yet.</p>
                  ) : (
                    eligibleStudents.map((st) => (
                      <div
                        key={st.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white/5 border border-white/10 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-white">{st.name}</p>
                          <p className="text-[11px] text-white/65">
                            {st.email} · {st.gradeLevel}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {st.isRemoved ? (
                            <button
                              type="button"
                              disabled={moderatingId !== null}
                              onClick={() => handleModerate('admit', st.id)}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                            >
                              Re-Admit Student
                            </button>
                          ) : st.isAdmitted ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                              Admitted
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={moderatingId !== null}
                              onClick={() => handleModerate('admit', st.id)}
                              className="px-2.5 py-1 rounded bg-brand-gold text-brand-navy hover:bg-brand-gold-light text-[11px] font-bold"
                            >
                              Admit to Class
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Bottom Control Bar */}
          <div className="p-3.5 sm:px-5 border-t border-white/10 bg-black/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={togglingMedia}
                onClick={handleToggleMic}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                  isMicOn
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : 'bg-red-600/85 hover:bg-red-600 text-white'
                }`}
              >
                {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{isMicOn ? 'Mute Mic' : isHostMutedMe ? 'Muted by Host' : 'Unmute Mic'}</span>
              </button>

              <button
                type="button"
                disabled={togglingMedia}
                onClick={handleToggleCamera}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                  isCamOn
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white/80'
                }`}
              >
                {isCamOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                <span>{isCamOn ? 'Turn Cam Off' : isHostBlockedMyCam ? 'Cam Locked' : 'Turn Cam On'}</span>
              </button>

              <button
                type="button"
                disabled={togglingMedia}
                onClick={handleToggleScreenShare}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                  isScreenSharing
                    ? 'bg-brand-gold text-brand-navy'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <MonitorUp className="w-4 h-4" />
                <span>{isScreenSharing ? 'Stop Share' : 'Share Screen'}</span>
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
                <span>{isMyHandRaised ? 'Lower Hand' : 'Raise Hand'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDisableIncomingVideo((v) => !v)}
                className={`min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  disableIncomingVideo
                    ? 'bg-emerald-600/80 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {disableIncomingVideo ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                <span>{disableIncomingVideo ? 'Low Data: Video Off' : 'Low Data Mode'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLeaveClassroom}
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold"
              >
                <LogOut className="w-4 h-4" /> Leave Class
              </button>

              {isHost && (
                <button
                  type="button"
                  disabled={startingOrEnding}
                  onClick={handleEndLessonForAll}
                  className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-60"
                >
                  <Square className="w-3.5 h-3.5 fill-current" /> End Lesson for All
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
