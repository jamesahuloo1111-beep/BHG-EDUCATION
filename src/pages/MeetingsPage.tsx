import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Headphones,
  MessageSquare,
  PhoneCall,
  PhoneOff,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { NativeWebRtcStage } from '../components/NativeWebRtcStage';
import { useAuth } from '../context/AuthContext';

const LiveKitStage = lazy(() =>
  import('../components/LiveKitStage').then((m) => ({ default: m.LiveKitStage }))
);
import { api } from '../lib/api';
import { formatGhanaDateTime, getTodayGhanaDate } from '../lib/time';
import type {
  ClassroomChatMessage,
  ClassroomJoinMode,
  ClassroomMaterial,
  ClassroomMediaStatus,
  MeetingDirectoryEntry,
  MeetingInviteStatus,
  VirtualClassroom,
} from '../types/lms';

const MEETING_PURPOSES = [
  'Group Video Call',
  'Staff & Faculty Meeting',
  'Student Academic Check-in',
  'Exam Preparation Briefing',
  '1-on-1 Consultation',
  'Parent & Guardian Conference',
] as const;

function getDefaultGhanaTime(): string {
  const next = new Date(Date.now() + 30 * 60 * 1000);
  const hh = String(next.getUTCHours()).padStart(2, '0');
  const mm = String(Math.floor(next.getUTCMinutes() / 5) * 5).padStart(2, '0');
  return `${hh}:${mm}`;
}

function roleLabel(role: string): string {
  if (role === 'admin') return 'Admin';
  if (role === 'instructor') return 'Teacher';
  return 'Student';
}

function inviteStatusBadge(status?: MeetingInviteStatus): { label: string; className: string } {
  switch (status) {
    case 'accepted':
      return { label: 'Joined / Accepted', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'ringing':
      return { label: 'Ringing...', className: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'declined':
      return { label: 'Declined', className: 'bg-red-50 text-red-700 border-red-200' };
    default:
      return { label: 'Invited', className: 'bg-slate-50 text-slate-700 border-slate-200' };
  }
}

export const MeetingsPage: React.FC = () => {
  const { user, authLoading, sessionExpiredNotice } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedRoomId = searchParams.get('room') || '';
  const requestedInviteId = searchParams.get('invite') || '';
  const requestedMode: ClassroomJoinMode =
    searchParams.get('mode') === 'audio_only' ? 'audio_only' : 'video';

  const isStaff = Boolean(
    user &&
      (user.role === 'admin' ||
        (user.role === 'instructor' && user.teacherStatus === 'Verified' && !user.isSuspended))
  );

  // Meetings & media state
  const [mediaStatus, setMediaStatus] = useState<ClassroomMediaStatus | null>(null);
  const [meetings, setMeetings] = useState<VirtualClassroom[]>([]);
  const [activeMeetingId, setActiveMeetingId] = useState<string>(requestedRoomId);
  const [listFilter, setListFilter] = useState<'active' | 'ended'>('active');
  const [loadError, setLoadError] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Directory & Composer state (Staff & Admin)
  const [directory, setDirectory] = useState<MeetingDirectoryEntry[]>([]);
  const [showComposer, setShowComposer] = useState<boolean>(Boolean(requestedInviteId));
  const [composerMode, setComposerMode] = useState<'instant' | 'scheduled'>('instant');
  const [meetingPurpose, setMeetingPurpose] = useState<string>('Group Video Call');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayGhanaDate());
  const [time, setTime] = useState(getDefaultGhanaTime());
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [allowAudioOnly, setAllowAudioOnly] = useState(true);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(
    requestedInviteId ? [requestedInviteId] : []
  );
  const [directorySearch, setDirectorySearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'instructor' | 'student' | 'admin'>('all');
  const [creating, setCreating] = useState(false);
  const [composerError, setComposerError] = useState('');

  // Active meeting side tools: invite more, chat, shared notes
  const [showAddPeople, setShowAddPeople] = useState(false);
  const [addPeopleSearch, setAddPeopleSearch] = useState('');
  const [addPeopleIds, setAddPeopleIds] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ClassroomChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [materials, setMaterials] = useState<ClassroomMaterial[]>([]);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');

  // Pre-select invitee if linked via ?invite=userId
  useEffect(() => {
    if (requestedInviteId && isStaff) {
      setShowComposer(true);
      setComposerMode('instant');
      setSelectedUserIds((prev) => (prev.includes(requestedInviteId) ? prev : [...prev, requestedInviteId]));
    }
  }, [requestedInviteId, isStaff]);

  // Load media status
  useEffect(() => {
    api
      .getClassroomMediaStatus()
      .then((res) => setMediaStatus(res.status))
      .catch(() => {});
  }, []);

  // Load callable directory for verified teachers & admins
  useEffect(() => {
    if (!isStaff) {
      setDirectory([]);
      return;
    }
    api
      .getMeetingDirectory()
      .then((res) => setDirectory(res.people || []))
      .catch(() => setDirectory([]));
  }, [isStaff]);

  const loadMeetings = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      setMeetings([]);
      return;
    }
    try {
      const res = await api.getVirtualClassrooms();
      const all = Array.isArray(res.classrooms) ? res.classrooms : [];
      const onlyMeetings = all.filter(
        (c) => c.sessionKind === 'meeting' || c.sessionKind === 'group_call' || c.id === requestedRoomId
      );
      setMeetings(onlyMeetings);
      setLoadError('');

      if (requestedRoomId) {
        const match = onlyMeetings.find((m) => m.id === requestedRoomId);
        if (match) {
          setActiveMeetingId(match.id);
        } else {
          api
            .getVirtualClassroom(requestedRoomId)
            .then((single) => {
              setMeetings((prev) =>
                prev.some((m) => m.id === single.classroom.id) ? prev : [single.classroom, ...prev]
              );
              setActiveMeetingId(single.classroom.id);
            })
            .catch((err) => {
              setLoadError(err instanceof Error ? err.message : 'Unable to open this meeting room.');
            });
        }
      } else if (onlyMeetings.length > 0) {
        const liveFirst = onlyMeetings.find((m) => m.status === 'live') || onlyMeetings[0];
        if (liveFirst) {
          setActiveMeetingId((prev) => (prev && onlyMeetings.some((m) => m.id === prev) ? prev : liveFirst.id));
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load meetings.');
    }
  }, [authLoading, user, requestedRoomId]);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  const activeMeeting = useMemo(
    () => meetings.find((m) => m.id === activeMeetingId) || null,
    [meetings, activeMeetingId]
  );

  // Auto-refresh active meeting status & RSVPs while live
  useEffect(() => {
    if (!user || !activeMeeting || activeMeeting.status !== 'live') return;
    const interval = window.setInterval(() => {
      api
        .getVirtualClassroom(activeMeeting.id)
        .then((res) => {
          setMeetings((prev) => prev.map((m) => (m.id === res.classroom.id ? res.classroom : m)));
        })
        .catch(() => {});
    }, 6000);
    return () => window.clearInterval(interval);
  }, [user, activeMeeting?.id, activeMeeting?.status]);

  // Load chat & shared notes for active meeting
  useEffect(() => {
    if (!user || !activeMeeting) {
      setMessages([]);
      setMaterials([]);
      return;
    }
    api
      .getClassroomMessages(activeMeeting.id)
      .then((res) => setMessages(res.messages || []))
      .catch(() => setMessages([]));
    api
      .getClassroomMaterials(activeMeeting.id)
      .then((res) => setMaterials(res.materials || []))
      .catch(() => setMaterials([]));
  }, [user, activeMeeting?.id]);

  const isHostOfActive = Boolean(
    user &&
      activeMeeting &&
      (user.role === 'admin' ||
        activeMeeting.createdByUserId === user.id ||
        (Array.isArray(activeMeeting.assignedTeacherIds) && activeMeeting.assignedTeacherIds.includes(user.id)))
  );

  const filteredDirectory = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return (Array.isArray(directory) ? directory : []).filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.gradeLevel || '').toLowerCase().includes(q) ||
        (p.subjectSpecialization || '').toLowerCase().includes(q) ||
        roleLabel(p.role).toLowerCase().includes(q)
      );
    });
  }, [directory, directorySearch, roleFilter]);

  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) =>
      listFilter === 'ended' ? m.status === 'ended' : m.status !== 'ended'
    );
  }, [meetings, listFilter]);

  const toggleSelectPerson = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const selectGroupPreset = (preset: 'teachers' | 'students' | 'all' | 'clear') => {
    if (preset === 'clear') {
      setSelectedUserIds([]);
      return;
    }
    if (preset === 'teachers') {
      setSelectedUserIds((prev) =>
        Array.from(new Set([...prev, ...directory.filter((p) => p.role === 'instructor').map((p) => p.id)]))
      );
      return;
    }
    if (preset === 'students') {
      setSelectedUserIds((prev) =>
        Array.from(new Set([...prev, ...directory.filter((p) => p.role === 'student').map((p) => p.id)]))
      );
      return;
    }
    setSelectedUserIds(directory.map((p) => p.id));
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerError('');
    setFeedbackMsg('');
    if (composerMode === 'instant' && selectedUserIds.length === 0) {
      setComposerError('Select at least one student or teacher to start a group video call.');
      return;
    }

    setCreating(true);
    try {
      const res = await api.createMeeting({
        mode: composerMode,
        topic: topic.trim() || undefined,
        meetingPurpose,
        description: description.trim() || undefined,
        audiencePreset: 'selected',
        invitedUserIds: selectedUserIds,
        date: composerMode === 'scheduled' ? date : undefined,
        time: composerMode === 'scheduled' ? time : undefined,
        durationMinutes,
        allowAudioOnly,
      });

      setMeetings((prev) => [res.meeting, ...prev.filter((m) => m.id !== res.meeting.id)]);
      setActiveMeetingId(res.meeting.id);
      setListFilter('active');
      setShowComposer(false);
      setTopic('');
      setDescription('');
      setSelectedUserIds([]);

      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('room', res.meeting.id);
      nextParams.delete('invite');
      setSearchParams(nextParams, { replace: true });

      setFeedbackMsg(
        composerMode === 'instant'
          ? `Live call started and ringing ${res.meeting.invitedUserIds?.length || 0} invited participant(s). Click Join Video or Audio below to connect your camera/mic.`
          : `Meeting scheduled and invitations sent to ${res.meeting.invitedUserIds?.length || 0} participant(s).`
      );
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Unable to create call or meeting.');
    } finally {
      setCreating(false);
    }
  };

  const handleSelectMeeting = (meetingId: string) => {
    setActiveMeetingId(meetingId);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('room', meetingId);
    setSearchParams(nextParams, { replace: true });
  };

  const handleMeetingUpdated = useCallback((updated: VirtualClassroom) => {
    setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  }, []);

  const handleCopyLink = (meetingId: string) => {
    const url = `${window.location.origin}/meetings?room=${encodeURIComponent(meetingId)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(meetingId);
    window.setTimeout(() => setCopiedId((curr) => (curr === meetingId ? null : curr)), 2500);
  };

  const handleRingUnanswered = async (meeting: VirtualClassroom) => {
    setBusyAction(`ring:${meeting.id}`);
    try {
      const res = await api.ringMeetingParticipants(meeting.id);
      handleMeetingUpdated(res.meeting);
      setFeedbackMsg(
        res.rungCount > 0
          ? `Ringing ${res.rungCount} unanswered participant(s) now.`
          : 'All invited participants have already joined.'
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to ring participants.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddMorePeople = async () => {
    if (!activeMeeting || addPeopleIds.length === 0) return;
    setBusyAction('add-people');
    try {
      const res = await api.inviteToMeeting(activeMeeting.id, addPeopleIds, true);
      handleMeetingUpdated(res.meeting);
      setAddPeopleIds([]);
      setAddPeopleSearch('');
      setShowAddPeople(false);
      setFeedbackMsg(
        `Invited ${res.addedCount} additional participant(s)${activeMeeting.status === 'live' ? ' and ringing them now' : ''}.`
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to invite participants.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleMeetingLive = async (meeting: VirtualClassroom) => {
    setBusyAction(`live:${meeting.id}`);
    try {
      const res =
        meeting.status === 'live'
          ? await api.endVirtualClassroom(meeting.id)
          : await api.startVirtualClassroom(meeting.id);
      handleMeetingUpdated(res.classroom);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to update meeting status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteMeeting = async (meetingId: string) => {
    setBusyAction(`del:${meetingId}`);
    try {
      await api.deleteVirtualClassroom(meetingId);
      setMeetings((prev) => prev.filter((m) => m.id !== meetingId));
      if (activeMeetingId === meetingId) {
        setActiveMeetingId('');
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to delete meeting.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeeting || !chatText.trim()) return;
    try {
      const res = await api.postClassroomMessage(activeMeeting.id, chatText.trim(), 'message');
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setChatText('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to send message.');
    }
  };

  const handleShareNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeeting || !noteTitle.trim() || !noteBody.trim()) return;
    setBusyAction('note');
    try {
      const res = await api.uploadClassroomMaterial(activeMeeting.id, {
        title: noteTitle.trim(),
        kind: 'note',
        noteContent: noteBody.trim(),
      });
      setMaterials((prev) => [res.material, ...prev]);
      setNoteTitle('');
      setNoteBody('');
      setShowNoteForm(false);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to share meeting note.');
    } finally {
      setBusyAction(null);
    }
  };

  const availableToAdd = useMemo(() => {
    if (!activeMeeting) return [];
    const existing = new Set([activeMeeting.createdByUserId, ...(activeMeeting.invitedUserIds || [])]);
    const q = addPeopleSearch.trim().toLowerCase();
    return directory.filter((p) => {
      if (existing.has(p.id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.gradeLevel.toLowerCase().includes(q) ||
        roleLabel(p.role).toLowerCase().includes(q)
      );
    });
  }, [directory, activeMeeting, addPeopleSearch]);

  return (
    <div className="pt-26 pb-20 px-4 sm:px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 md:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
              B.H.G Real-Time Communications
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              Group Video Calls &amp; Meetings
            </h1>
            <p className="text-sm text-brand-navy/70 leading-relaxed">
              Call individual students or teachers, host multi-participant staff meetings, or run scheduled video and
              audio-only consultations with live ringing alerts, screen sharing, and meeting chat.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isStaff && (
              <button
                type="button"
                onClick={() => {
                  setShowComposer((v) => !v);
                  setComposerError('');
                }}
                className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-5 py-3 rounded-xl text-sm font-semibold transition-colors"
              >
                {showComposer ? <X className="w-4 h-4" /> : <PhoneCall className="w-4 h-4" />}
                {showComposer ? 'Close Call Composer' : 'Start Group Call / Meeting'}
              </button>
            )}
            <Link
              to="/classroom"
              className="inline-flex items-center gap-2 border border-brand-navy/20 hover:border-brand-gold text-brand-navy px-4 py-3 rounded-xl text-sm font-semibold transition-colors"
            >
              <Video className="w-4 h-4 text-brand-gold" />
              Scheduled Subject Classes
            </Link>
          </div>
        </div>

        {/* Notices */}
        {feedbackMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{feedbackMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedbackMsg('')}
              className="text-emerald-700 hover:text-emerald-950 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {loadError && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button type="button" onClick={() => setLoadError('')} className="p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Auth Loading / Unauthenticated Gate */}
        {authLoading ? (
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-10 flex flex-col items-center justify-center gap-3 text-center">
            <div className="w-7 h-7 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
              Restoring Meetings Session...
            </p>
          </div>
        ) : !user ? (
          <div className="bg-brand-navy text-white rounded-2xl p-6 md:p-8 flex flex-wrap items-center justify-between gap-4 border border-brand-gold/30">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-gold-light">
                {sessionExpiredNotice ? 'Session Expired' : 'Account Required'}
              </p>
              <h2 className="font-serif text-2xl font-bold">Sign in to Join or Start B.H.G Video Meetings</h2>
              <p className="text-xs sm:text-sm text-white/75 max-w-2xl">
                {sessionExpiredNotice ||
                  'Administrators, verified teachers, and enrolled students sign in with their B.H.G account to receive live group call alerts and join secure video or audio meetings.'}
              </p>
            </div>
            <Link
              to={`/login?redirect=${encodeURIComponent(
                requestedRoomId ? `/meetings?room=${requestedRoomId}` : '/meetings'
              )}`}
              className="bg-brand-gold hover:bg-brand-gold-light text-brand-navy font-bold px-6 py-3 rounded-lg text-sm transition-colors"
            >
              Sign In to Continue
            </Link>
          </div>
        ) : (
          <>
            {/* New Group Call / Schedule Meeting Composer (Admin & Verified Teachers) */}
            {isStaff && showComposer && (
              <form
                onSubmit={handleCreateMeeting}
                className="bg-white rounded-2xl border border-brand-gold/40 shadow-sm p-6 md:p-7 space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
                  <div>
                    <h2 className="font-serif text-2xl font-bold text-brand-navy">
                      {composerMode === 'instant'
                        ? 'Start Instant Group Video Call'
                        : 'Schedule a B.H.G Meeting'}
                    </h2>
                    <p className="text-xs text-brand-navy/65 mt-1">
                      {composerMode === 'instant'
                        ? 'Selected students and teachers will receive a live ringing notification immediately.'
                        : 'Invited participants will see the meeting in their portal and receive a direct join link.'}
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-brand-navy/15 bg-brand-offwhite p-1">
                    <button
                      type="button"
                      onClick={() => setComposerMode('instant')}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                        composerMode === 'instant'
                          ? 'bg-brand-navy text-white'
                          : 'text-brand-navy/70 hover:text-brand-navy'
                      }`}
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      Call Now (Ring)
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode('scheduled')}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                        composerMode === 'scheduled'
                          ? 'bg-brand-navy text-white'
                          : 'text-brand-navy/70 hover:text-brand-navy'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Schedule Meeting
                    </button>
                  </div>
                </div>

                <div className="grid lg:grid-cols-12 gap-6">
                  {/* Left: Meeting Details */}
                  <div className="lg:col-span-5 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/70 mb-1.5">
                        Meeting Type / Purpose
                      </label>
                      <select
                        value={meetingPurpose}
                        onChange={(e) => setMeetingPurpose(e.target.value)}
                        className="w-full rounded-xl border border-brand-navy/15 bg-white px-3.5 py-2.5 text-sm text-brand-navy focus:outline-none focus:border-brand-gold"
                      >
                        {MEETING_PURPOSES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/70 mb-1.5">
                        Call / Meeting Title (Optional)
                      </label>
                      <input
                        type="text"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        placeholder="e.g. Weekly Faculty Briefing or WASSCE Revision Check-in"
                        className="w-full rounded-xl border border-brand-navy/15 px-3.5 py-2.5 text-sm text-brand-navy focus:outline-none focus:border-brand-gold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/70 mb-1.5">
                        Agenda / Notes (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Key discussion points or preparation notes..."
                        className="w-full rounded-xl border border-brand-navy/15 px-3.5 py-2.5 text-sm text-brand-navy focus:outline-none focus:border-brand-gold resize-none"
                      />
                    </div>

                    {composerMode === 'scheduled' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/70 mb-1.5">
                            Date (Ghana GMT)
                          </label>
                          <input
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                            required
                            className="w-full rounded-xl border border-brand-navy/15 px-3 py-2.5 text-sm text-brand-navy"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/70 mb-1.5">
                            Time (GMT)
                          </label>
                          <input
                            type="time"
                            value={time}
                            onChange={(e) => setTime(e.target.value)}
                            required
                            className="w-full rounded-xl border border-brand-navy/15 px-3 py-2.5 text-sm text-brand-navy"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 items-center">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/70 mb-1.5">
                          Duration (mins)
                        </label>
                        <select
                          value={durationMinutes}
                          onChange={(e) => setDurationMinutes(Number(e.target.value))}
                          className="w-full rounded-xl border border-brand-navy/15 bg-white px-3 py-2.5 text-sm text-brand-navy"
                        >
                          {[15, 30, 45, 60, 90, 120].map((m) => (
                            <option key={m} value={m}>
                              {m} minutes
                            </option>
                          ))}
                        </select>
                      </div>
                      <label className="flex items-center gap-2 text-xs font-medium text-brand-navy pt-5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowAudioOnly}
                          onChange={(e) => setAllowAudioOnly(e.target.checked)}
                          className="rounded border-brand-navy/30 accent-brand-navy"
                        />
                        Allow audio-only mode
                      </label>
                    </div>
                  </div>

                  {/* Right: Smart People Picker */}
                  <div className="lg:col-span-7 flex flex-col border border-brand-navy/10 rounded-xl bg-brand-offwhite/60 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy">
                        Select Students &amp; Teachers ({selectedUserIds.length} selected)
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => selectGroupPreset('teachers')}
                          className="px-2.5 py-1 rounded-lg bg-white border border-brand-navy/15 hover:border-brand-gold text-[11px] font-semibold text-brand-navy"
                        >
                          + All Teachers
                        </button>
                        <button
                          type="button"
                          onClick={() => selectGroupPreset('students')}
                          className="px-2.5 py-1 rounded-lg bg-white border border-brand-navy/15 hover:border-brand-gold text-[11px] font-semibold text-brand-navy"
                        >
                          + All Students
                        </button>
                        <button
                          type="button"
                          onClick={() => selectGroupPreset('all')}
                          className="px-2.5 py-1 rounded-lg bg-white border border-brand-navy/15 hover:border-brand-gold text-[11px] font-semibold text-brand-navy"
                        >
                          Everyone
                        </button>
                        {selectedUserIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => selectGroupPreset('clear')}
                            className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-[11px] font-semibold text-red-700"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="w-4 h-4 text-brand-navy/40 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={directorySearch}
                          onChange={(e) => setDirectorySearch(e.target.value)}
                          placeholder="Search by name, grade, or subject..."
                          className="w-full pl-9 pr-3 py-2 rounded-lg border border-brand-navy/15 bg-white text-xs text-brand-navy focus:outline-none focus:border-brand-gold"
                        />
                      </div>
                      <div className="inline-flex rounded-lg border border-brand-navy/15 bg-white p-0.5 text-[11px]">
                        {(
                          [
                            ['all', 'All'],
                            ['instructor', 'Teachers'],
                            ['student', 'Students'],
                            ['admin', 'Admins'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setRoleFilter(key)}
                            className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                              roleFilter === key
                                ? 'bg-brand-navy text-white'
                                : 'text-brand-navy/65 hover:text-brand-navy'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                      {filteredDirectory.length === 0 ? (
                        <p className="text-xs text-brand-navy/60 py-6 text-center bg-white rounded-lg border border-brand-navy/10">
                          No matching students or verified teachers found.
                        </p>
                      ) : (
                        filteredDirectory.map((person) => {
                          const checked = selectedUserIds.includes(person.id);
                          return (
                            <label
                              key={person.id}
                              className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-brand-navy/5 border-brand-gold'
                                  : 'bg-white border-brand-navy/10 hover:border-brand-navy/25'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSelectPerson(person.id)}
                                  className="rounded border-brand-navy/30 accent-brand-navy shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-brand-navy truncate">
                                    {person.name}
                                  </p>
                                  <p className="text-[11px] text-brand-navy/60 truncate">
                                    {person.gradeLevel}
                                    {person.subjectSpecialization ? ` · ${person.subjectSpecialization}` : ''}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border shrink-0 ${
                                  person.role === 'instructor'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : person.role === 'admin'
                                      ? 'bg-brand-navy text-white border-brand-navy'
                                      : 'bg-sky-50 text-sky-800 border-sky-200'
                                }`}
                              >
                                {roleLabel(person.role)}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                {composerError && <p className="text-xs font-medium text-red-700">{composerError}</p>}

                <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-brand-navy/10">
                  <button
                    type="button"
                    onClick={() => setShowComposer(false)}
                    className="px-4 py-2.5 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy hover:border-brand-navy/40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold disabled:opacity-50 text-white px-6 py-2.5 rounded-lg text-sm font-semibold transition-colors"
                  >
                    {composerMode === 'instant' ? (
                      <>
                        <PhoneCall className="w-4 h-4" />
                        {creating ? 'Starting Call...' : `Call Selected Now (${selectedUserIds.length})`}
                      </>
                    ) : (
                      <>
                        <Calendar className="w-4 h-4" />
                        {creating ? 'Scheduling...' : 'Schedule Meeting & Invite'}
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Active Meeting Video Stage & Participant Roster */}
            {activeMeeting && (
              <div className="space-y-6">
                {/* Meeting Command Bar */}
                <div className="bg-white rounded-2xl border border-brand-navy/10 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${
                          activeMeeting.status === 'live'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : activeMeeting.status === 'ended'
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {activeMeeting.status === 'live'
                          ? 'LIVE NOW'
                          : activeMeeting.status === 'ended'
                            ? 'ENDED'
                            : 'SCHEDULED'}
                      </span>
                      <span className="text-xs font-semibold text-brand-gold">
                        {activeMeeting.meetingPurpose || 'Group Video Call'}
                      </span>
                      <span className="text-xs text-brand-navy/55">
                        Hosted by {activeMeeting.createdByName}
                      </span>
                    </div>
                    <h2 className="font-serif text-xl md:text-2xl font-bold text-brand-navy">
                      {activeMeeting.topic}
                    </h2>
                    {activeMeeting.description && (
                      <p className="text-xs text-brand-navy/65">{activeMeeting.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyLink(activeMeeting.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/20 hover:border-brand-gold text-xs font-semibold text-brand-navy transition-colors"
                    >
                      {copiedId === activeMeeting.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Link Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Invite Link
                        </>
                      )}
                    </button>

                    {isHostOfActive && activeMeeting.status !== 'ended' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowAddPeople((v) => !v)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/20 hover:border-brand-gold text-xs font-semibold text-brand-navy transition-colors"
                        >
                          <UserPlus className="w-3.5 h-3.5 text-brand-gold" />
                          Invite More
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `ring:${activeMeeting.id}`}
                          onClick={() => handleRingUnanswered(activeMeeting)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-gold/15 hover:bg-brand-gold/25 border border-brand-gold/40 text-xs font-semibold text-brand-navy transition-colors"
                        >
                          <BellRing className="w-3.5 h-3.5 text-brand-gold" />
                          {activeMeeting.status === 'live' ? 'Ring Unanswered' : 'Start & Ring All'}
                        </button>
                        {activeMeeting.status === 'live' && (
                          <button
                            type="button"
                            disabled={busyAction === `live:${activeMeeting.id}`}
                            onClick={() => handleToggleMeetingLive(activeMeeting)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                          >
                            <PhoneOff className="w-3.5 h-3.5" />
                            End for All
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Mid-Call Invite More Drawer */}
                {isHostOfActive && showAddPeople && activeMeeting.status !== 'ended' && (
                  <div className="bg-white rounded-xl border border-brand-gold/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy">
                        Invite Additional Students or Teachers to This Call
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowAddPeople(false)}
                        className="text-brand-navy/60 hover:text-brand-navy"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={addPeopleSearch}
                      onChange={(e) => setAddPeopleSearch(e.target.value)}
                      placeholder="Search people not yet in this meeting..."
                      className="w-full rounded-lg border border-brand-navy/15 px-3 py-2 text-xs text-brand-navy"
                    />
                    <div className="max-h-40 overflow-y-auto grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {availableToAdd.length === 0 ? (
                        <p className="text-xs text-brand-navy/60 col-span-full py-2">
                          Everyone matching your search is already invited.
                        </p>
                      ) : (
                        availableToAdd.map((p) => {
                          const checked = addPeopleIds.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                                checked ? 'border-brand-gold bg-brand-navy/5' : 'border-brand-navy/10'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setAddPeopleIds((prev) =>
                                    prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                  )
                                }
                                className="accent-brand-navy"
                              />
                              <span className="font-semibold text-brand-navy truncate">{p.name}</span>
                              <span className="text-[10px] text-brand-navy/55 ml-auto shrink-0">
                                {roleLabel(p.role)}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={addPeopleIds.length === 0 || busyAction === 'add-people'}
                        onClick={handleAddMorePeople}
                        className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-semibold"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Invite &amp; Ring ({addPeopleIds.length})
                      </button>
                    </div>
                  </div>
                )}

                {/* Real-Time Video/Audio Stage */}
                {mediaStatus?.livekitConfigured ? (
                  <Suspense
                    fallback={
                      <div className="bg-brand-navy text-white p-10 text-center text-sm text-white/75 rounded-2xl border border-brand-navy/10">
                        Loading live meeting stage...
                      </div>
                    }
                  >
                    <LiveKitStage
                      key={activeMeeting.id}
                      classroom={activeMeeting}
                      user={user}
                      initialJoinMode={requestedMode}
                      mediaStatus={mediaStatus}
                      onClassroomUpdate={handleMeetingUpdated}
                      onRealtimeSignal={(sig) => {
                        if (sig.type === 'chat') {
                          api
                            .getClassroomMessages(activeMeeting.id)
                            .then((res) => setMessages(res.messages || []))
                            .catch(() => {});
                        }
                      }}
                    />
                  </Suspense>
                ) : (
                  <NativeWebRtcStage
                    key={activeMeeting.id}
                    classroom={activeMeeting}
                    user={user}
                    initialJoinMode={requestedMode}
                    mediaStatus={mediaStatus}
                    onClassroomUpdate={handleMeetingUpdated}
                    onChatMessage={(incoming) =>
                      setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]))
                    }
                  />
                )}

                {/* Invited Roster + Live Meeting Chat + Meeting Notes */}
                <div className="grid lg:grid-cols-12 gap-6">
                  {/* Invited Participants & Live Call Status */}
                  <div className="lg:col-span-4 bg-white rounded-2xl border border-brand-navy/10 p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-brand-navy/10 pb-3">
                      <h3 className="font-serif text-lg font-bold text-brand-navy flex items-center gap-2">
                        <Users className="w-4 h-4 text-brand-gold" />
                        Invited ({activeMeeting.invitedParticipantSummaries?.length || 0})
                      </h3>
                      <span className="text-[11px] text-brand-navy/55">Live status</span>
                    </div>

                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {(activeMeeting.invitedParticipantSummaries || []).length === 0 ? (
                        <p className="text-xs text-brand-navy/60">
                          No individual invitees listed. Share the meeting link or invite people above.
                        </p>
                      ) : (
                        (activeMeeting.invitedParticipantSummaries || []).map((person) => {
                          const rsvp = activeMeeting.inviteResponses?.[person.id];
                          const badge = inviteStatusBadge(rsvp?.status);
                          return (
                            <div
                              key={person.id}
                              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-brand-offwhite/70 border border-brand-navy/10"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-brand-navy truncate">{person.name}</p>
                                <p className="text-[11px] text-brand-navy/55 truncate">
                                  {roleLabel(person.role)}
                                  {person.gradeLevel ? ` · ${person.gradeLevel}` : ''}
                                </p>
                              </div>
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Live Meeting Chat */}
                  <div className="lg:col-span-5 bg-white rounded-2xl border border-brand-navy/10 p-5 flex flex-col space-y-3">
                    <div className="flex items-center justify-between border-b border-brand-navy/10 pb-3">
                      <h3 className="font-serif text-lg font-bold text-brand-navy flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-brand-gold" />
                        Meeting Chat ({messages.length})
                      </h3>
                    </div>

                    <div className="flex-1 min-h-[180px] max-h-64 overflow-y-auto space-y-2 pr-1">
                      {messages.length === 0 ? (
                        <p className="text-xs text-brand-navy/55 py-6 text-center">
                          No messages yet. Share links, action items, or questions with the group.
                        </p>
                      ) : (
                        messages.map((msg) => (
                          <div
                            key={msg.id}
                            className="rounded-xl bg-brand-offwhite px-3 py-2 border border-brand-navy/10"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-brand-navy">
                                {msg.userName}{' '}
                                <span className="text-brand-gold font-normal">({roleLabel(msg.userRole)})</span>
                              </span>
                              <span className="text-brand-navy/45 tabular-nums">
                                {new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <p className="text-xs text-brand-navy/85 mt-1 whitespace-pre-wrap">{msg.text}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleSendChat} className="flex items-center gap-2 pt-2 border-t border-brand-navy/10">
                      <input
                        type="text"
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="Write a message to everyone in this meeting..."
                        className="flex-1 rounded-lg border border-brand-navy/15 px-3 py-2 text-xs text-brand-navy focus:outline-none focus:border-brand-gold"
                      />
                      <button
                        type="submit"
                        disabled={!chatText.trim()}
                        className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold disabled:opacity-40 text-white px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send
                      </button>
                    </form>
                  </div>

                  {/* Meeting Notes */}
                  <div className="lg:col-span-3 bg-white rounded-2xl border border-brand-navy/10 p-5 space-y-3">
                    <div className="flex items-center justify-between border-b border-brand-navy/10 pb-3">
                      <h3 className="font-serif text-lg font-bold text-brand-navy flex items-center gap-2">
                        <FileText className="w-4 h-4 text-brand-gold" />
                        Notes ({materials.length})
                      </h3>
                      {isHostOfActive && (
                        <button
                          type="button"
                          onClick={() => setShowNoteForm((v) => !v)}
                          className="text-xs font-semibold text-brand-gold hover:text-brand-navy inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add
                        </button>
                      )}
                    </div>

                    {showNoteForm && isHostOfActive && (
                      <form onSubmit={handleShareNote} className="space-y-2 pb-2 border-b border-brand-navy/10">
                        <input
                          type="text"
                          value={noteTitle}
                          onChange={(e) => setNoteTitle(e.target.value)}
                          placeholder="Note title..."
                          required
                          className="w-full rounded-lg border border-brand-navy/15 px-2.5 py-1.5 text-xs"
                        />
                        <textarea
                          rows={3}
                          value={noteBody}
                          onChange={(e) => setNoteBody(e.target.value)}
                          placeholder="Meeting minutes or action items..."
                          required
                          className="w-full rounded-lg border border-brand-navy/15 px-2.5 py-1.5 text-xs resize-none"
                        />
                        <button
                          type="submit"
                          disabled={busyAction === 'note'}
                          className="w-full bg-brand-navy hover:bg-brand-gold text-white py-1.5 rounded-lg text-xs font-semibold"
                        >
                          Save &amp; Share Note
                        </button>
                      </form>
                    )}

                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {materials.length === 0 ? (
                        <p className="text-xs text-brand-navy/55">
                          No shared minutes or meeting notes yet.
                        </p>
                      ) : (
                        materials.map((mat) => (
                          <div
                            key={mat.id}
                            className="p-3 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-1"
                          >
                            <p className="text-xs font-semibold text-brand-navy">{mat.title}</p>
                            {mat.noteContent && (
                              <p className="text-[11px] text-brand-navy/75 whitespace-pre-wrap">
                                {mat.noteContent}
                              </p>
                            )}
                            <p className="text-[10px] text-brand-navy/45">By {mat.uploadedByName}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Your Group Calls & Meetings Directory */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-xl font-bold text-brand-navy">
                  Your Group Calls &amp; Meetings ({filteredMeetings.length})
                </h2>
                <div className="inline-flex rounded-xl border border-brand-navy/15 bg-white p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setListFilter('active')}
                    className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                      listFilter === 'active'
                        ? 'bg-brand-navy text-white'
                        : 'text-brand-navy/65 hover:text-brand-navy'
                    }`}
                  >
                    Active &amp; Upcoming
                  </button>
                  <button
                    type="button"
                    onClick={() => setListFilter('ended')}
                    className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                      listFilter === 'ended'
                        ? 'bg-brand-navy text-white'
                        : 'text-brand-navy/65 hover:text-brand-navy'
                    }`}
                  >
                    Past Meetings
                  </button>
                </div>
              </div>

              {filteredMeetings.length === 0 ? (
                <div className="bg-white rounded-2xl border border-brand-navy/10 p-8 text-center space-y-3">
                  <p className="font-serif text-lg font-bold text-brand-navy">
                    {listFilter === 'ended'
                      ? 'No past meetings recorded yet.'
                      : 'No active or upcoming group calls yet.'}
                  </p>
                  <p className="text-xs text-brand-navy/65 max-w-md mx-auto">
                    {isStaff
                      ? 'Click "Start Group Call / Meeting" above to call individual students, teachers, or your entire staff in one click.'
                      : 'Whenever your administrator or teacher starts a group video call or schedules a meeting with you, it will appear here and alert you automatically.'}
                  </p>
                  {isStaff && !showComposer && (
                    <button
                      type="button"
                      onClick={() => setShowComposer(true)}
                      className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      Start Your First Group Call
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredMeetings.map((mtg) => {
                    const isSelected = mtg.id === activeMeeting?.id;
                    const canManage =
                      user.role === 'admin' || mtg.createdByUserId === user.id;
                    return (
                      <div
                        key={mtg.id}
                        className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                          isSelected
                            ? 'bg-brand-navy text-white border-brand-navy'
                            : 'bg-white text-brand-navy border-brand-navy/10 hover:border-brand-gold'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`font-bold uppercase tracking-wider ${
                                mtg.status === 'live'
                                  ? isSelected
                                    ? 'text-emerald-300'
                                    : 'text-emerald-700'
                                  : isSelected
                                    ? 'text-brand-gold-light'
                                    : 'text-brand-gold'
                              }`}
                            >
                              {mtg.status === 'live'
                                ? 'LIVE NOW'
                                : mtg.status === 'ended'
                                  ? 'ENDED'
                                  : 'SCHEDULED'}
                            </span>
                            <span className={`tabular-nums ${isSelected ? 'text-white/70' : 'text-brand-navy/55'}`}>
                              {mtg.durationMinutes} mins
                            </span>
                          </div>
                          <h3 className="font-serif font-bold text-base leading-snug line-clamp-2">
                            {mtg.topic}
                          </h3>
                          <p className={`text-xs ${isSelected ? 'text-white/75' : 'text-brand-navy/65'}`}>
                            {mtg.meetingPurpose || 'Group Call'} · Host: {mtg.createdByName}
                          </p>
                          <div
                            className={`flex items-center gap-3 text-[11px] ${
                              isSelected ? 'text-white/65' : 'text-brand-navy/55'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" />
                              {mtg.invitedUserIds?.length || 0} invited
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="w-3.5 h-3.5" />
                              {formatGhanaDateTime(mtg.startTimeIso)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-current/10">
                          <button
                            type="button"
                            onClick={() => handleSelectMeeting(mtg.id)}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                              isSelected
                                ? 'bg-brand-gold text-brand-navy'
                                : 'bg-brand-navy hover:bg-brand-gold text-white'
                            }`}
                          >
                            <Video className="w-3.5 h-3.5" />
                            {mtg.status === 'ended' ? 'View Notes' : isSelected ? 'Open Stage' : 'Enter Room'}
                          </button>

                          {mtg.status !== 'ended' && mtg.allowAudioOnly !== false && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextParams = new URLSearchParams(searchParams);
                                nextParams.set('room', mtg.id);
                                nextParams.set('mode', 'audio_only');
                                setSearchParams(nextParams, { replace: true });
                                setActiveMeetingId(mtg.id);
                              }}
                              title="Open in Audio-Only Mode"
                              className={`p-2 rounded-lg border transition-colors ${
                                isSelected
                                  ? 'border-white/25 text-white hover:bg-white/10'
                                  : 'border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                              }`}
                            >
                              <Headphones className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCopyLink(mtg.id)}
                            title="Copy meeting join link"
                            className={`p-2 rounded-lg border transition-colors ${
                              isSelected
                                ? 'border-white/25 text-white hover:bg-white/10'
                                : 'border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                            }`}
                          >
                            {copiedId === mtg.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {canManage && (
                            <button
                              type="button"
                              disabled={busyAction === `del:${mtg.id}`}
                              onClick={() => handleDeleteMeeting(mtg.id)}
                              title="Delete meeting"
                              className={`p-2 rounded-lg border transition-colors ${
                                isSelected
                                  ? 'border-white/25 text-red-300 hover:bg-red-500/20'
                                  : 'border-red-200 text-red-700 hover:bg-red-50'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
