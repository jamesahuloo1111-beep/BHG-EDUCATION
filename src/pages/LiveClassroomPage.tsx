import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Circle,
  Clock,
  Cloud,
  Download,
  Eraser,
  FileText,
  Hand,
  Highlighter,
  Minus,
  PenTool,
  Plus,
  Radio,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { NativeWebRtcStage } from '../components/NativeWebRtcStage';
import { WeeklyRoutinePanel } from '../components/WeeklyRoutinePanel';
import { useAuth } from '../context/AuthContext';
import { useFirebase } from '../context/FirebaseContext';
import { api } from '../lib/api';
import {
  ensureFirestoreClassroomRosterMember,
  syncClassroomToFirestore,
  syncMaterialToFirestore,
  syncMessageToFirestore,
} from '../lib/firestoreSync';
import { MEDIA_ASSETS } from '../lib/media';
import { formatGhanaDateTime } from '../lib/time';
import type {
  ClassroomChatMessage,
  ClassroomJoinMode,
  ClassroomMaterial,
  ClassroomMediaStatus,
  LiveChatMessage,
  LiveSession,
  VirtualClassroom,
} from '../types/lms';

const LiveKitStage = lazy(() =>
  import('../components/LiveKitStage').then((m) => ({ default: m.LiveKitStage }))
);

type DrawTool = 'pen' | 'highlighter' | 'line' | 'rect' | 'circle' | 'eraser';
type PaperStyle = 'grid' | 'ruled' | 'blank';

const INK_COLORS = [
  { label: 'Navy', value: '#001F3F' },
  { label: 'Gold', value: '#C5A059' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Emerald', value: '#059669' },
] as const;

export const LiveClassroomPage: React.FC = () => {
  const { user, authLoading, sessionExpiredNotice } = useAuth();
  const { firebaseUser, isFirebaseConfigured, connectGoogleSync, disconnectGoogleSync, syncError } = useFirebase();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedRoomId = searchParams.get('room') || '';
  const requestedMode: ClassroomJoinMode = searchParams.get('mode') === 'audio_only' ? 'audio_only' : 'video';
  const requestedSessionId = searchParams.get('session') || '';

  // Virtual Classroom state
  const [mediaStatus, setMediaStatus] = useState<ClassroomMediaStatus | null>(null);
  const [classrooms, setClassrooms] = useState<VirtualClassroom[]>([]);
  const [activeClassroomId, setActiveClassroomId] = useState<string>(requestedRoomId);
  const [classroomMessages, setClassroomMessages] = useState<ClassroomChatMessage[]>([]);
  const [materials, setMaterials] = useState<ClassroomMaterial[]>([]);
  const [classroomLoadError, setClassroomLoadError] = useState('');

  // Shared materials upload state (Teachers / Admin)
  const [showMaterialForm, setShowMaterialForm] = useState(false);
  const [matTitle, setMatTitle] = useState('');
  const [matKind, setMatKind] = useState<ClassroomMaterial['kind']>('document');
  const [matDescription, setMatDescription] = useState('');
  const [matNoteContent, setMatNoteContent] = useState('');
  const [matFile, setMatFile] = useState<{ name: string; mimeType: string; base64Data: string } | null>(null);
  const [uploadingMat, setUploadingMat] = useState(false);
  const [matError, setMatError] = useState('');

  // Legacy interactive whiteboard studio sessions (preserved)
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [legacyMessages, setLegacyMessages] = useState<LiveChatMessage[]>([]);

  // Chat composer
  const [chatText, setChatText] = useState('');
  const [chatKind, setChatKind] = useState<'message' | 'question'>('message');
  const [chatError, setChatError] = useState('');

  // Whiteboard Canvas State
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState<string>('#001F3F');
  const [paper, setPaper] = useState<PaperStyle>('grid');
  const [isDrawing, setIsDrawing] = useState(false);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const snapshotBeforeShapeRef = useRef<ImageData | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const broadcastWhiteboardRef = useRef<((dataUrl: string) => void) | null>(null);

  const isStaff = Boolean(
    user && (user.role === 'admin' || (user.role === 'instructor' && user.teacherStatus === 'Verified' && !user.isSuspended))
  );

  // Load media status + virtual classrooms + whiteboard studio sessions
  useEffect(() => {
    api
      .getClassroomMediaStatus()
      .then((res) => setMediaStatus(res.status))
      .catch(() => {});

    api
      .getLiveSessions()
      .then((res) => {
        const list = Array.isArray(res?.sessions) ? res.sessions : [];
        setSessions(list);
        if (list.length > 0) {
          const matched = requestedSessionId ? list.find((s) => s.id === requestedSessionId) : undefined;
          setActiveSessionId(matched ? matched.id : list[0].id);
        }
      })
      .catch(() => {});
  }, [requestedSessionId]);

  const loadClassrooms = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      setClassrooms([]);
      setClassroomLoadError('');
      return;
    }
    try {
      const res = await api.getVirtualClassrooms();
      const rawList = Array.isArray(res.classrooms) ? res.classrooms : [];
      const list = rawList.filter(
        (c) => (c.sessionKind !== 'meeting' && c.sessionKind !== 'group_call') || c.id === requestedRoomId
      );
      setClassrooms(list);
      setClassroomLoadError('');
      if (requestedRoomId) {
        const found = list.find((c) => c.id === requestedRoomId);
        if (found) {
          setActiveClassroomId(found.id);
        } else {
          // Try fetching directly in case teacher/student was just admitted
          api
            .getVirtualClassroom(requestedRoomId)
            .then((single) => {
              setClassrooms((prev) =>
                prev.some((c) => c.id === single.classroom.id) ? prev : [single.classroom, ...prev]
              );
              setActiveClassroomId(single.classroom.id);
            })
            .catch((err) => {
              setClassroomLoadError(
                err instanceof Error ? err.message : 'Unable to open the requested classroom.'
              );
            });
        }
      } else if (list.length > 0) {
        setActiveClassroomId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0].id));
      }
    } catch (err) {
      setClassroomLoadError(err instanceof Error ? err.message : 'Unable to load classrooms.');
    }
  }, [authLoading, user, requestedRoomId]);

  useEffect(() => {
    loadClassrooms();
  }, [loadClassrooms]);

  const activeClassroom = classrooms.find((c) => c.id === activeClassroomId) || classrooms[0] || null;
  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

  // Load classroom chat & materials when active classroom changes
  useEffect(() => {
    if (!user || !activeClassroom) {
      setClassroomMessages([]);
      setMaterials([]);
      return;
    }
    api
      .getClassroomMessages(activeClassroom.id)
      .then((res) => setClassroomMessages(Array.isArray(res?.messages) ? res.messages : []))
      .catch(() => setClassroomMessages([]));
    api
      .getClassroomMaterials(activeClassroom.id)
      .then((res) => setMaterials(Array.isArray(res?.materials) ? res.materials : []))
      .catch(() => setMaterials([]));

    if (firebaseUser) {
      syncClassroomToFirestore(activeClassroom, user)
        .then(() => ensureFirestoreClassroomRosterMember(activeClassroom, user))
        .catch(() => {});
    }
  }, [user, activeClassroom?.id, firebaseUser]);

  // Legacy whiteboard messages fallback when no virtual classroom is active
  useEffect(() => {
    if (!user || activeClassroom || !activeSessionId) {
      setLegacyMessages([]);
      return;
    }
    api
      .getLiveMessages(activeSessionId)
      .then((res) => setLegacyMessages(Array.isArray(res?.messages) ? res.messages : []))
      .catch(() => setLegacyMessages([]));
  }, [user, activeClassroom, activeSessionId]);

  // Initialize whiteboard canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  }, [activeClassroom?.id, activeSessionId]);

  const handleSelectClassroom = (classroomId: string) => {
    setActiveClassroomId(classroomId);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('room', classroomId);
    setSearchParams(nextParams, { replace: true });
  };

  const handleClassroomUpdated = useCallback((updated: VirtualClassroom) => {
    setClassrooms((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    if (firebaseUser && user) {
      syncClassroomToFirestore(updated, user).catch(() => {});
    }
  }, [firebaseUser, user]);

  const handleIncomingChatMessage = useCallback((incoming: ClassroomChatMessage) => {
    setClassroomMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
  }, []);

  const handleRemoteWhiteboardSync = useCallback((dataUrl: string) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = dataUrl;
  }, []);

  const pushWhiteboardToClass = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !broadcastWhiteboardRef.current) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length < 110_000) {
        broadcastWhiteboardRef.current(dataUrl);
      }
    } catch {
      // ignore oversized canvas sync
    }
  }, []);

  // Whiteboard drawing handlers
  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    const pos = getPointerPos(e);
    startPointRef.current = pos;
    setIsDrawing(true);
    snapshotBeforeShapeRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = tool === 'highlighter' ? 0.3 : 1;
      ctx.strokeStyle = tool === 'eraser' ? '#FFFFFF' : color;
      ctx.lineWidth = tool === 'eraser' ? 22 : tool === 'highlighter' ? 14 : 3;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !startPointRef.current) return;

    const pos = getPointerPos(e);

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      return;
    }

    if (snapshotBeforeShapeRef.current) {
      ctx.putImageData(snapshotBeforeShapeRef.current, 0, 0);
    }

    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();

    const sx = startPointRef.current.x;
    const sy = startPointRef.current.y;

    if (tool === 'line') {
      ctx.moveTo(sx, sy);
      ctx.lineTo(pos.x, pos.y);
    } else if (tool === 'rect') {
      ctx.rect(sx, sy, pos.x - sx, pos.y - sy);
    } else if (tool === 'circle') {
      const rx = Math.abs(pos.x - sx) / 2;
      const ry = Math.abs(pos.y - sy) / 2;
      const cx = (sx + pos.x) / 2;
      const cy = (sy + pos.y) / 2;
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    }
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.globalAlpha = 1;
    historyRef.current = [...historyRef.current.slice(-19), ctx.getImageData(0, 0, canvas.width, canvas.height)];
    pushWhiteboardToClass();
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length <= 1) return;
    const next = historyRef.current.slice(0, -1);
    historyRef.current = next;
    ctx.putImageData(next[next.length - 1], 0, 0);
    pushWhiteboardToClass();
  };

  const handleClearBoard = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
    pushWhiteboardToClass();
  };

  const handleDownloadBoard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `bhg-whiteboard-${activeClassroom?.id || activeSessionId || 'session'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    setChatError('');
    try {
      if (activeClassroom && user) {
        const res = await api.postClassroomMessage(activeClassroom.id, chatText, chatKind);
        setClassroomMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
        if (firebaseUser) {
          syncMessageToFirestore(activeClassroom.id, res.message, user).catch(() => {});
        }
        setChatText('');
      } else if (activeSession) {
        const res = await api.postLiveMessage(activeSession.id, chatText, chatKind);
        setLegacyMessages((prev) => [...prev, res.message]);
        setChatText('');
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Sign in to participate in classroom chat.');
    }
  };

  const handleRaiseHandChat = async () => {
    setChatError('');
    try {
      if (activeClassroom && user) {
        const isRaised = activeClassroom.raisedHandParticipantIds.includes(user.id);
        const res = await api.toggleClassroomHand(activeClassroom.id, !isRaised);
        handleClassroomUpdated(res.classroom);
        if (!isRaised) {
          const msgRes = await api.postClassroomMessage(
            activeClassroom.id,
            'Raised hand to request speaking permission.',
            'hand_raise'
          );
          setClassroomMessages((prev) => [...prev, msgRes.message]);
        }
      } else if (activeSession) {
        const res = await api.postLiveMessage(
          activeSession.id,
          'Raised hand to request mic / ask a question.',
          'hand_raise'
        );
        setLegacyMessages((prev) => [...prev, res.message]);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Sign in to raise your hand.');
    }
  };

  const handleMaterialFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setMatFile(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMatError('File exceeds 5 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setMatFile({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data: typeof reader.result === 'string' ? reader.result : '',
      });
      setMatError('');
    };
    reader.readAsDataURL(file);
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClassroom || !user) return;
    setMatError('');
    setUploadingMat(true);
    try {
      const res = await api.uploadClassroomMaterial(activeClassroom.id, {
        title: matTitle,
        description: matDescription || undefined,
        kind: matKind,
        noteContent: matNoteContent || undefined,
        fileName: matFile?.name,
        mimeType: matFile?.mimeType,
        base64Data: matFile?.base64Data,
      });
      setMaterials((prev) => [res.material, ...prev]);
      if (firebaseUser) {
        syncMaterialToFirestore(activeClassroom.id, res.material, user).catch(() => {});
      }
      setMatTitle('');
      setMatDescription('');
      setMatNoteContent('');
      setMatFile(null);
      setShowMaterialForm(false);
    } catch (err) {
      setMatError(err instanceof Error ? err.message : 'Unable to upload teaching material.');
    } finally {
      setUploadingMat(false);
    }
  };

  const handleDeleteMaterial = async (materialId: string) => {
    if (!activeClassroom) return;
    try {
      await api.deleteClassroomMaterial(activeClassroom.id, materialId);
      setMaterials((prev) => prev.filter((m) => m.id !== materialId));
    } catch (err) {
      setMatError(err instanceof Error ? err.message : 'Unable to delete material.');
    }
  };

  const displayedMessages = activeClassroom ? classroomMessages : legacyMessages;

  return (
    <div className="pt-26 pb-20 px-4 sm:px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header Banner */}
        <div className="grid lg:grid-cols-12 gap-8 bg-white rounded-2xl border border-brand-navy/10 p-6 md:p-8 items-center">
          <div className="lg:col-span-7 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
              B.H.G Virtual Classroom Studio
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              Live Interactive Classes, Audio-Only Mode &amp; Whiteboard
            </h1>
            <p className="text-sm md:text-base text-brand-navy/70 leading-relaxed">
              Join scheduled B.H.G Virtual Classrooms with two-way video or low-bandwidth audio-only mode, collaborate on
              the interactive whiteboard, download shared teaching notes, and participate in live class Q&amp;A.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user && isStaff && (
                <Link
                  to={user.role === 'admin' ? '/admin' : '/teacher/schedule'}
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Calendar className="w-3.5 h-3.5" /> Schedule / Manage Classrooms
                </Link>
              )}
              {user && isFirebaseConfigured && (
                <button
                  type="button"
                  onClick={() => (firebaseUser ? disconnectGoogleSync() : connectGoogleSync())}
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-gold text-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Cloud className="w-3.5 h-3.5 text-brand-gold" />
                  {firebaseUser
                    ? `Cloud Sync Active (${firebaseUser.email?.split('@')[0]})`
                    : 'Enable Firestore Cloud Sync'}
                </button>
              )}
            </div>
            {isFirebaseConfigured && syncError && <p className="text-xs text-red-700">{syncError}</p>}
          </div>
          <div className="lg:col-span-5">
            <div className="aspect-[16/9] rounded-xl overflow-hidden border border-brand-gold/30 bg-brand-navy/5">
              <img
                src={MEDIA_ASSETS.virtualClassroom}
                alt="B.H.G tutor teaching a live virtual class with stylus tablet"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Scheduled & Active B.H.G Virtual Classrooms Selector */}
        {authLoading ? (
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-10 flex flex-col items-center justify-center gap-3 text-center">
            <div className="w-7 h-7 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
              Restoring Classroom Session...
            </p>
          </div>
        ) : user ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-bold text-brand-navy">
                Your B.H.G Virtual Classrooms ({classrooms.length})
              </h2>
              {classroomLoadError && <p className="text-xs text-red-700">{classroomLoadError}</p>}
            </div>

            {classrooms.length === 0 ? (
              <div className="bg-white rounded-xl border border-brand-navy/10 p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="font-semibold text-sm text-brand-navy">No scheduled virtual classrooms assigned yet.</p>
                  <p className="text-xs text-brand-navy/65">
                    {isStaff
                      ? 'Create a virtual classroom from your Teacher Schedule or Administration Console to start teaching live.'
                      : 'Once your teacher or administrator schedules a live class for your registered subjects, it will appear here.'}
                  </p>
                </div>
                {isStaff && (
                  <Link
                    to={user.role === 'admin' ? '/admin' : '/teacher/schedule'}
                    className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create Virtual Classroom
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {classrooms.map((cls) => {
                  const isSelected = cls.id === activeClassroom?.id;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => handleSelectClassroom(cls.id)}
                      className={`text-left p-4 rounded-xl border transition-colors ${
                        isSelected
                          ? 'bg-brand-navy text-white border-brand-navy'
                          : 'bg-white text-brand-navy border-brand-navy/10 hover:border-brand-gold'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span
                          className={`font-semibold uppercase tracking-wider ${
                            cls.status === 'live'
                              ? isSelected
                                ? 'text-emerald-300'
                                : 'text-emerald-700'
                              : isSelected
                                ? 'text-brand-gold-light'
                                : 'text-brand-gold'
                          }`}
                        >
                          {cls.status === 'live' ? 'LIVE NOW' : cls.status === 'ended' ? 'ENDED' : 'SCHEDULED'}
                        </span>
                        <span className={`tabular-nums ${isSelected ? 'text-white/75' : 'text-brand-navy/60'}`}>
                          {cls.durationMinutes} mins
                        </span>
                      </div>
                      <p className="font-serif font-bold text-sm leading-snug line-clamp-2">{cls.topic}</p>
                      <p className={`text-xs mt-1.5 ${isSelected ? 'text-white/75' : 'text-brand-navy/65'}`}>
                        {cls.subjectName} · {cls.level}
                      </p>
                      <p className={`text-[11px] mt-1 tabular-nums ${isSelected ? 'text-white/65' : 'text-brand-navy/55'}`}>
                        {formatGhanaDateTime(cls.startTimeIso)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Dual-Engine Real-Time Video/Audio Stage: LiveKit SFU when configured, Built-In Native WebRTC by default */}
            {activeClassroom &&
              (mediaStatus?.livekitConfigured ? (
                <Suspense
                  fallback={
                    <div className="bg-brand-navy text-white p-10 text-center text-sm text-white/75 border border-brand-navy/10">
                      Loading live video stage...
                    </div>
                  }
                >
                  <LiveKitStage
                    key={activeClassroom.id}
                    classroom={activeClassroom}
                    user={user}
                    initialJoinMode={requestedMode}
                    mediaStatus={mediaStatus}
                    onClassroomUpdate={handleClassroomUpdated}
                    onRealtimeSignal={(sig) => {
                      if (sig.type === 'chat' && activeClassroom) {
                        api
                          .getClassroomMessages(activeClassroom.id)
                          .then((res) => setClassroomMessages(res.messages))
                          .catch(() => {});
                      }
                    }}
                  />
                </Suspense>
              ) : (
                <NativeWebRtcStage
                  key={activeClassroom.id}
                  classroom={activeClassroom}
                  user={user}
                  initialJoinMode={requestedMode}
                  mediaStatus={mediaStatus}
                  onClassroomUpdate={handleClassroomUpdated}
                  onChatMessage={handleIncomingChatMessage}
                  onWhiteboardSync={handleRemoteWhiteboardSync}
                  broadcastWhiteboardRef={broadcastWhiteboardRef}
                />
              ))}
          </div>
        ) : (
          <div className="bg-brand-navy text-white rounded-2xl p-6 md:p-8 flex flex-wrap items-center justify-between gap-4 border border-brand-gold/30">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-gold-light">
                {sessionExpiredNotice ? 'Session Expired' : 'Verified Access Required'}
              </p>
              <h2 className="font-serif text-2xl font-bold">Sign in to Enter Your B.H.G Virtual Classroom</h2>
              <p className="text-xs sm:text-sm text-white/75 max-w-2xl">
                {sessionExpiredNotice ||
                  'Students, verified teachers, and administrators join live two-way video or audio-only lessons using their B.H.G account credentials.'}
              </p>
            </div>
            <Link
              to={`/login?redirect=${encodeURIComponent(
                requestedRoomId ? `/classroom?room=${requestedRoomId}` : '/classroom'
              )}`}
              className="bg-brand-gold hover:bg-brand-gold-light text-brand-navy font-bold px-6 py-3 rounded-lg text-sm transition-colors"
            >
              Sign In to Join
            </Link>
          </div>
        )}

        {/* Shared Teaching Materials & Presentations (for Active Virtual Classroom) */}
        {activeClassroom && user && (
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5 md:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-brand-navy flex items-center gap-2">
                  <FileText className="w-5 h-5 text-brand-gold" />
                  Shared Notes, Presentations &amp; Documents ({materials.length})
                </h3>
                <p className="text-xs text-brand-navy/65">
                  Teaching files and study notes shared for {activeClassroom.subjectName} — {activeClassroom.topic}.
                </p>
              </div>
              {isStaff && (
                <button
                  type="button"
                  onClick={() => setShowMaterialForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" /> {showMaterialForm ? 'Close Uploader' : 'Share Material / Notes'}
                </button>
              )}
            </div>

            {matError && <p className="text-xs text-red-700">{matError}</p>}

            {isStaff && showMaterialForm && (
              <form
                onSubmit={handleUploadMaterial}
                className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-3"
              >
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-brand-navy mb-1">Material Title *</label>
                    <input
                      type="text"
                      required
                      value={matTitle}
                      onChange={(e) => setMatTitle(e.target.value)}
                      placeholder="e.g. Quadratic Equations Worked Examples"
                      className="w-full px-3 py-2 rounded-lg border border-brand-navy/15 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-brand-navy mb-1">Type</label>
                    <select
                      value={matKind}
                      onChange={(e) => setMatKind(e.target.value as ClassroomMaterial['kind'])}
                      className="w-full px-3 py-2 rounded-lg border border-brand-navy/15 text-sm bg-white"
                    >
                      <option value="document">Document (PDF / DOCX / Image)</option>
                      <option value="presentation">Presentation Slides (PPTX / PDF)</option>
                      <option value="note">Lesson Study Note</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-navy mb-1">Short Description</label>
                  <input
                    type="text"
                    value={matDescription}
                    onChange={(e) => setMatDescription(e.target.value)}
                    placeholder="Key formulas or instructions for students"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/15 text-sm bg-white"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-brand-navy mb-1">
                      Attach File (PDF, PPTX, DOCX, PNG, JPG, TXT · Max 5 MB)
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.ppt,.pptx,.docx,.png,.jpg,.jpeg,.txt"
                      onChange={handleMaterialFileChange}
                      className="w-full text-xs text-brand-navy"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-brand-navy mb-1">
                      Or Paste Lesson Notes Directly
                    </label>
                    <textarea
                      rows={3}
                      value={matNoteContent}
                      onChange={(e) => setMatNoteContent(e.target.value)}
                      placeholder="Write key lesson points, definitions, or homework prompts..."
                      className="w-full px-3 py-2 rounded-lg border border-brand-navy/15 text-xs bg-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={uploadingMat}
                    className="inline-flex items-center gap-1.5 bg-brand-gold hover:bg-brand-navy text-white px-5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    {uploadingMat ? 'Sharing...' : 'Publish to Classroom'}
                  </button>
                </div>
              </form>
            )}

            {materials.length === 0 ? (
              <p className="text-xs text-brand-navy/60">
                No teaching materials shared in this classroom yet.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {materials.map((mat) => (
                  <div
                    key={mat.id}
                    className="p-4 rounded-xl border border-brand-navy/10 bg-brand-offwhite/60 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold uppercase tracking-wider text-brand-gold">{mat.kind}</span>
                        <span className="text-brand-navy/55">{mat.uploadedByName}</span>
                      </div>
                      <p className="font-semibold text-sm text-brand-navy">{mat.title}</p>
                      {mat.description && <p className="text-xs text-brand-navy/70">{mat.description}</p>}
                      {mat.noteContent && (
                        <p className="text-xs text-brand-navy/85 whitespace-pre-wrap bg-white p-2.5 rounded-lg border border-brand-navy/10 mt-1.5">
                          {mat.noteContent}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {mat.fileName ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMatError('');
                            api
                              .downloadClassroomMaterialBlob(activeClassroom.id, mat.id, mat.fileName || 'material')
                              .catch((err) => {
                                setMatError(err instanceof Error ? err.message : 'Unable to download material.');
                              });
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                        >
                          <Download className="w-3.5 h-3.5" /> Download {mat.fileName}
                        </button>
                      ) : (
                        <span className="text-[11px] text-brand-navy/55">Study Note</span>
                      )}
                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => handleDeleteMaterial(mat.id)}
                          className="text-xs text-red-700 hover:underline font-medium"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Interactive Whiteboard & Live Classroom Chat Workspace */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Whiteboard */}
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white rounded-xl border border-brand-navy/10 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-brand-navy/10">
                <div>
                  <div className="flex items-center gap-2 text-xs text-brand-navy/65 mb-1 tabular-nums">
                    {activeClassroom ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <Radio className="w-3.5 h-3.5" /> {activeClassroom.subjectName}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {activeClassroom.durationMinutes} mins
                        </span>
                      </>
                    ) : activeSession ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-brand-gold font-semibold">
                          <Calendar className="w-3.5 h-3.5" /> {activeSession.scheduledDate}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {activeSession.durationMinutes} mins
                        </span>
                      </>
                    ) : null}
                  </div>
                  <h2 className="font-serif text-xl font-bold text-brand-navy">
                    Interactive Classroom Whiteboard
                    {activeClassroom ? ` — ${activeClassroom.topic}` : activeSession ? ` — ${activeSession.title}` : ''}
                  </h2>
                </div>

                {/* Whiteboard Toolbar */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'pen', icon: PenTool, label: 'Pen' },
                      { id: 'highlighter', icon: Highlighter, label: 'Highlighter' },
                      { id: 'line', icon: Minus, label: 'Line' },
                      { id: 'rect', icon: Square, label: 'Rectangle' },
                      { id: 'circle', icon: Circle, label: 'Ellipse' },
                      { id: 'eraser', icon: Eraser, label: 'Eraser' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      onClick={() => setTool(item.id)}
                      className={`p-2 rounded-lg border text-xs transition-colors ${
                        tool === item.id
                          ? 'bg-brand-navy text-white border-brand-navy'
                          : 'bg-brand-offwhite text-brand-navy border-brand-navy/10 hover:border-brand-navy/30'
                      }`}
                    >
                      <item.icon className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Secondary Color & Paper Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-brand-navy/70">Ink:</span>
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      aria-label={`${c.label} ink`}
                      onClick={() => setColor(c.value)}
                      className={`w-6 h-6 rounded-full border-2 transition-transform ${
                        color === c.value ? 'border-brand-gold scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                  <span className="ml-3 font-semibold text-brand-navy/70">Paper:</span>
                  <div className="inline-flex p-0.5 bg-brand-offwhite rounded-md border border-brand-navy/10">
                    {(['grid', 'ruled', 'blank'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPaper(p)}
                        className={`px-2.5 py-1 rounded text-xs font-medium capitalize ${
                          paper === p ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/15 hover:border-brand-navy text-brand-navy font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Undo
                  </button>
                  <button
                    type="button"
                    onClick={handleClearBoard}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/15 hover:border-red-400 text-brand-navy font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBoard}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-gold text-white font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" /> Save PNG
                  </button>
                </div>
              </div>

              {/* Drawing Canvas Stage */}
              <div
                className="relative rounded-xl border border-brand-navy/15 overflow-hidden bg-white"
                style={{
                  backgroundImage:
                    paper === 'grid'
                      ? 'linear-gradient(to right, rgba(0,31,63,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,31,63,0.06) 1px, transparent 1px)'
                      : paper === 'ruled'
                        ? 'linear-gradient(to bottom, rgba(0,31,63,0.08) 1px, transparent 1px)'
                        : undefined,
                  backgroundSize: paper === 'grid' ? '28px 28px' : paper === 'ruled' ? '100% 32px' : undefined,
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={960}
                  height={500}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-auto block touch-none cursor-crosshair mix-blend-multiply"
                />
              </div>

              {/* Lesson Info & Whiteboard Notes */}
              {activeSession && !activeClassroom && (
                <div className="pt-2 grid sm:grid-cols-2 gap-6 text-sm">
                  <div>
                    <h4 className="font-semibold text-brand-navy mb-2">Session Agenda</h4>
                    <ul className="space-y-1.5 text-brand-navy/75">
                      {activeSession.agenda.map((item, i) => (
                        <li key={i}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="font-semibold text-brand-navy mb-2">Class Notes</h4>
                    <p className="text-brand-navy/75 leading-relaxed">
                      {activeSession.replaySummary || activeSession.description}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Classroom Q&A Chat Panel */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-brand-navy/10 flex flex-col h-[460px] lg:h-[680px]">
            <div className="p-4 border-b border-brand-navy/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-brand-gold" />
                <h3 className="font-serif font-bold text-base text-brand-navy">Classroom Chat &amp; Q&amp;A</h3>
              </div>
              <button
                type="button"
                onClick={handleRaiseHandChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-offwhite border border-brand-gold/40 hover:bg-brand-gold hover:text-white text-xs font-semibold text-brand-navy transition-colors"
              >
                <Hand className="w-3.5 h-3.5" /> Raise Hand
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {displayedMessages.length === 0 ? (
                <p className="text-xs text-brand-navy/55 text-center py-8">
                  No messages yet in this classroom. Ask a question or greet your classmates.
                </p>
              ) : (
                displayedMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-lg text-sm ${
                      m.userRole === 'instructor' || m.userRole === 'admin'
                        ? 'bg-brand-navy text-white'
                        : m.kind === 'hand_raise'
                          ? 'bg-amber-50 border border-amber-200 text-amber-950'
                          : 'bg-brand-offwhite border border-brand-navy/10 text-brand-navy'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1 opacity-75">
                      <span className="font-semibold">
                        {m.userName} {m.userRole !== 'student' ? '· Tutor' : ''}
                      </span>
                      <span className="tabular-nums">
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="leading-relaxed">{m.text}</p>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-brand-navy/10 space-y-2.5">
              {chatError && <p className="text-xs text-red-600">{chatError}</p>}
              {!user ? (
                <Link
                  to="/login?redirect=/classroom"
                  className="block text-center bg-brand-navy text-white py-2.5 rounded-lg text-xs font-semibold hover:bg-brand-gold transition-colors"
                >
                  Sign In to Join Chat &amp; Raise Hand
                </Link>
              ) : (
                <form onSubmit={handleSendMessage} className="space-y-2">
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setChatKind('message')}
                      className={`px-2.5 py-1 rounded font-medium ${
                        chatKind === 'message' ? 'bg-brand-navy text-white' : 'bg-brand-offwhite text-brand-navy/70'
                      }`}
                    >
                      Comment
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatKind('question')}
                      className={`px-2.5 py-1 rounded font-medium ${
                        chatKind === 'question' ? 'bg-brand-gold text-white' : 'bg-brand-offwhite text-brand-navy/70'
                      }`}
                    >
                      Ask Question
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder="Write a message to the class..."
                      className="flex-1 px-3 py-2 rounded-lg border border-brand-navy/15 focus:border-brand-navy outline-none text-sm"
                    />
                    <button
                      type="submit"
                      aria-label="Send message"
                      className="bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg transition-colors"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>

        <WeeklyRoutinePanel compact />
      </div>
    </div>
  );
};
