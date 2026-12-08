import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Circle,
  Clock,
  Download,
  Eraser,
  Hand,
  Highlighter,
  Minus,
  PenTool,
  Radio,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { MEDIA_ASSETS } from '../lib/media';
import type { LiveChatMessage, LiveSession } from '../types/lms';
import { WeeklyRoutinePanel } from '../components/WeeklyRoutinePanel';

type DrawTool = 'pen' | 'highlighter' | 'line' | 'rect' | 'circle' | 'eraser';
type PaperStyle = 'grid' | 'ruled' | 'blank';

const INK_COLORS = [
  { label: 'Navy', value: '#001F3F' },
  { label: 'Gold', value: '#C5A059' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Emerald', value: '#059669' },
] as const;

export const LiveClassroomPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedSessionId = searchParams.get('session') || '';
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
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

  useEffect(() => {
    api
      .getLiveSessions()
      .then((res) => {
        setSessions(res.sessions);
        if (res.sessions.length > 0) {
          const matched = requestedSessionId
            ? res.sessions.find((s) => s.id === requestedSessionId)
            : undefined;
          setActiveSessionId(matched ? matched.id : res.sessions[0].id);
        } else {
          setActiveSessionId('');
        }
      })
      .catch(() => {});
  }, [user?.id, requestedSessionId]);

  useEffect(() => {
    if (!activeSessionId) return;
    api
      .getLiveMessages(activeSessionId)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [activeSessionId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  }, [activeSessionId]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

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
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length <= 1) return;
    const next = historyRef.current.slice(0, -1);
    historyRef.current = next;
    ctx.putImageData(next[next.length - 1], 0, 0);
  };

  const handleClearBoard = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  };

  const handleDownloadBoard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `bhg-whiteboard-${activeSessionId || 'session'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !chatText.trim()) return;
    setChatError('');
    try {
      const res = await api.postLiveMessage(activeSession.id, chatText, chatKind);
      setMessages((prev) => [...prev, res.message]);
      setChatText('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Sign in to participate in live chat.');
    }
  };

  const handleRaiseHand = async () => {
    if (!activeSession) return;
    setChatError('');
    try {
      const res = await api.postLiveMessage(
        activeSession.id,
        'Raised hand to request mic / ask a question.',
        'hand_raise'
      );
      setMessages((prev) => [...prev, res.message]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Sign in to raise your hand.');
    }
  };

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
              Live Interactive Classes & Whiteboard
            </h1>
            <p className="text-sm md:text-base text-brand-navy/70 leading-relaxed">
              Join scheduled live tuition clinics, work through past paper diagrams on the interactive whiteboard, and
              review recorded replays anytime.
            </p>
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

        {/* Session Selector Strip */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {sessions.map((session) => {
            const active = session.id === activeSession?.id;
            return (
              <button
                key={session.id}
                type="button"
                onClick={() => setActiveSessionId(session.id)}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  active
                    ? 'bg-brand-navy text-white border-brand-navy'
                    : 'bg-white text-brand-navy border-brand-navy/10 hover:border-brand-gold'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-2">
                  <span className={active ? 'text-brand-gold-light font-semibold' : 'text-brand-gold font-semibold'}>
                    {session.status === 'live'
                      ? 'LIVE NOW'
                      : session.status === 'recorded'
                        ? 'RECORDED REPLAY'
                        : 'SCHEDULED'}
                  </span>
                  <span className={`tabular-nums ${active ? 'text-white/70' : 'text-brand-navy/55'}`}>
                    {session.scheduledTime}
                  </span>
                </div>
                <p className="font-serif font-bold text-sm leading-snug line-clamp-2">{session.title}</p>
                <p className={`text-xs mt-2 ${active ? 'text-white/70' : 'text-brand-navy/60'}`}>
                  {session.instructorName} · {session.level}
                </p>
              </button>
            );
          })}
        </div>

        {/* Active Classroom Workspace */}
        {activeSession && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Whiteboard + Session Info */}
            <div className="lg:col-span-8 space-y-5">
              <div className="bg-white rounded-xl border border-brand-navy/10 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-brand-navy/10">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-brand-navy/65 mb-1 tabular-nums">
                      {activeSession.status === 'live' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <Radio className="w-3.5 h-3.5" /> Live Stream Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-brand-gold font-semibold">
                          <Calendar className="w-3.5 h-3.5" /> {activeSession.scheduledDate}
                        </span>
                      )}
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {activeSession.durationMinutes} mins
                      </span>
                    </div>
                    <h2 className="font-serif text-xl font-bold text-brand-navy">{activeSession.title}</h2>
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

                {/* Session Agenda & Replay Notes */}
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
              </div>
            </div>

            {/* Live Q&A Chat Panel */}
            <div className="lg:col-span-4 bg-white rounded-xl border border-brand-navy/10 flex flex-col h-[680px]">
              <div className="p-4 border-b border-brand-navy/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-brand-gold" />
                  <h3 className="font-serif font-bold text-base text-brand-navy">Classroom Q&A</h3>
                </div>
                <button
                  type="button"
                  onClick={handleRaiseHand}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-offwhite border border-brand-gold/40 hover:bg-brand-gold hover:text-white text-xs font-semibold text-brand-navy transition-colors"
                >
                  <Hand className="w-3.5 h-3.5" /> Raise Hand
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <p className="text-xs text-brand-navy/55 text-center py-8">
                    No messages yet in this session. Ask a question to get started.
                  </p>
                ) : (
                  messages.map((m) => (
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
                    Sign In to Join Chat & Raise Hand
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
        )}

        <WeeklyRoutinePanel compact />
      </div>
    </div>
  );
};
