import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Edit3,
  GraduationCap,
  Headphones,
  LogOut,
  Mail,
  Play,
  Radio,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  LEVEL_META,
  getAllCatalogSubjects,
  groupTeacherSubjectsByLevelAndCategory,
  makeTeacherSubjectKey,
  resolveTeacherAssignedSubjects,
} from '../lib/curriculumCatalog';
import {
  formatGhanaDateTime,
  formatGhanaTimeOnly,
  formatReminderLeadLabel,
  getTodayGhanaDate,
} from '../lib/time';
import type {
  ClassroomMediaStatus,
  Course,
  LessonReminder,
  ReminderLeadMinutes,
  TeacherAssignedSubject,
  VirtualClassroom,
} from '../types/lms';
import { TeacherMorningClassPromptSection } from '../components/teacher/TeacherMorningClassPromptSection';
import { SectionErrorBoundary } from '../components/ErrorBoundary';

export const TeacherSchedulePage: React.FC = () => {
  const { user, authLoading, sessionExpiredNotice, logout, refreshMe } = useAuth();
  const isStaff = user?.role === 'instructor' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';
  const isVerifiedAccess =
    isAdmin || (user?.role === 'instructor' && user.teacherStatus === 'Verified' && !user.isSuspended);

  const [courses, setCourses] = useState<Course[]>([]);
  const [mediaStatus, setMediaStatus] = useState<ClassroomMediaStatus | null>(null);
  const [classrooms, setClassrooms] = useState<VirtualClassroom[]>([]);
  const [reminders, setReminders] = useState<LessonReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Selected assigned subject & scheduling form state
  const [selectedSubject, setSelectedSubject] = useState<TeacherAssignedSubject | null>(null);
  const [editingClassroomId, setEditingClassroomId] = useState<string | null>(null);
  const [className, setClassName] = useState('');
  const [topic, setTopic] = useState('');
  const [date, setDate] = useState(() => getTodayGhanaDate());
  const [time, setTime] = useState('16:30');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [reminderLeadMinutes, setReminderLeadMinutes] = useState<ReminderLeadMinutes>(15);
  const [allowAudioOnly, setAllowAudioOnly] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Latest created/updated classroom highlight for quick copy/launch
  const [latestCreatedClassroom, setLatestCreatedClassroom] = useState<VirtualClassroom | null>(null);

  // Action states
  const [copiedId, setCopiedId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  const [togglingStateId, setTogglingStateId] = useState<string | null>(null);
  const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const loadScheduleData = async () => {
    try {
      const [cRes, mStatRes, clsRes, rRes] = await Promise.all([
        api.getCourses(),
        api.getClassroomMediaStatus().catch(() => null),
        api.getVirtualClassrooms().catch(() => ({ classrooms: [] as VirtualClassroom[] })),
        api.getReminders().catch(() => ({ reminders: [] as LessonReminder[] })),
      ]);
      setCourses(Array.isArray(cRes?.courses) ? cRes.courses : []);
      if (mStatRes?.status) setMediaStatus(mStatRes.status);
      setClassrooms(
        (Array.isArray(clsRes?.classrooms) ? clsRes.classrooms : []).filter(
          (c) => c.sessionKind !== 'meeting' && c.sessionKind !== 'group_call'
        )
      );
      setReminders(Array.isArray(rRes?.reminders) ? rRes.reminders : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teacher classroom schedule.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isVerifiedAccess) {
      refreshMe().catch(() => {});
      loadScheduleData();
    } else {
      setLoading(false);
    }
  }, [isVerifiedAccess]);

  useEffect(() => {
    if (!isVerifiedAccess) return;
    const timer = window.setInterval(async () => {
      try {
        const [rRes, clsRes] = await Promise.all([api.getReminders(), api.getVirtualClassrooms()]);
        const nextReminders = Array.isArray(rRes?.reminders) ? rRes.reminders : [];
        const nextClassrooms = (Array.isArray(clsRes?.classrooms) ? clsRes.classrooms : []).filter(
          (c) => c.sessionKind !== 'meeting' && c.sessionKind !== 'group_call'
        );
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          for (const rem of nextReminders) {
            if (rem.reminderStatus === 'delivered' && !notifiedIdsRef.current.has(rem.id)) {
              notifiedIdsRef.current.add(rem.id);
              const ageMs = rem.deliveredAt ? Date.now() - Date.parse(rem.deliveredAt) : 0;
              if (ageMs >= 0 && ageMs < 60_000) {
                new Notification(`B.H.G Virtual Classroom Reminder: ${rem.subject}`, {
                  body: `${rem.lessonTitle} — ${rem.scheduledTime}`,
                });
              }
            }
          }
        }
        setReminders(nextReminders);
        setClassrooms(nextClassrooms);
      } catch {
        // silent background refresh
      }
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [isVerifiedAccess]);

  if (authLoading) {
    return (
      <div className="pt-36 pb-24 px-6 min-h-[70vh] bg-brand-offwhite flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
            Restoring Teacher Session...
          </p>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-5">
        <h1 className="font-serif text-4xl font-bold text-brand-navy">Teacher Schedule &amp; Virtual Classrooms</h1>
        {sessionExpiredNotice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {sessionExpiredNotice}
          </div>
        )}
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          Sign in with your Teachers Portal account to schedule B.H.G Virtual Classroom lessons for your assigned
          subjects and send class reminders to your students.
        </p>
        <Link
          to="/login?tab=teacher&redirect=/teacher/schedule"
          className="inline-block bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors"
        >
          Sign In to Teachers Portal
        </Link>
      </div>
    );
  }

  if (!isVerifiedAccess) {
    const teacherStatus = user?.teacherStatus || 'Pending Verification';
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto">
        <div className="bg-white rounded-2xl border border-brand-gold/40 p-8 text-center space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
            {user?.isSuspended ? 'Account Suspended' : teacherStatus}
          </p>
          <h1 className="font-serif text-3xl font-bold text-brand-navy">Teacher Verification Required</h1>
          <p className="text-sm text-brand-navy/75 leading-relaxed">
            {user?.isSuspended
              ? user.suspensionReason ||
                'Your verified teacher account is currently suspended by B.H.G Administration.'
              : teacherStatus === 'Rejected'
                ? 'Your teacher application was not approved. Virtual classroom scheduling and hosting are disabled.'
                : 'Your teacher application is Pending Verification. Only verified teachers can schedule B.H.G Virtual Classrooms and send class reminders.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/become-a-teacher"
              className="min-h-11 inline-flex items-center justify-center bg-brand-navy hover:bg-brand-gold text-white px-6 py-2.5 rounded-lg text-xs font-semibold transition-colors"
            >
              View Application Status
            </Link>
            <button
              type="button"
              onClick={logout}
              className="min-h-11 inline-flex items-center gap-1.5 border border-brand-navy/20 px-4 py-2.5 rounded-lg text-xs font-semibold text-brand-navy"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const teacherSubjects: TeacherAssignedSubject[] = isAdmin
    ? getAllCatalogSubjects(courses)
    : resolveTeacherAssignedSubjects(user, courses);

  const groupedSubjects = groupTeacherSubjectsByLevelAndCategory(teacherSubjects);

  const handleSelectSubject = (subj: TeacherAssignedSubject) => {
    setSelectedSubject(subj);
    setEditingClassroomId(null);
    setClassName(LEVEL_META[subj.level]?.classes?.[0] || '');
    setTopic(`${subj.subjectName} — Live Class`);
    setDate(getTodayGhanaDate());
    setTime('16:30');
    setDurationMinutes(60);
    setReminderLeadMinutes(15);
    setAllowAudioOnly(true);
    setError('');
    setNotice('');
  };

  const handleStartEditClassroom = (cls: VirtualClassroom) => {
    const matchingSubject =
      teacherSubjects.find(
        (s) => s.level === cls.level && (s.subjectName || '').toLowerCase() === (cls.subjectName || '').toLowerCase()
      ) || {
        subjectName: cls.subjectName,
        level: cls.level,
        category: cls.category || 'General Subjects',
        programme: cls.programme,
        businessOption: cls.businessOption,
        linkedCourseId: cls.courseId,
      };
    setSelectedSubject(matchingSubject);
    setEditingClassroomId(cls.id);
    setClassName(cls.className || LEVEL_META[cls.level]?.classes?.[0] || '');
    setTopic(cls.topic);
    setDate(cls.date);
    setTime(cls.time);
    setDurationMinutes(cls.durationMinutes);
    setReminderLeadMinutes(cls.reminderLeadMinutes);
    setAllowAudioOnly(cls.allowAudioOnly);
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCloseSchedulingPanel = () => {
    setSelectedSubject(null);
    setEditingClassroomId(null);
  };

  const handleEnableDesktopAlerts = async () => {
    if (typeof Notification === 'undefined') {
      setError('Desktop notifications are not supported by this browser.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setDesktopAlertsEnabled(permission === 'granted');
      if (permission === 'granted') {
        setNotice('Desktop alerts enabled for upcoming B.H.G Virtual Classroom reminders.');
      }
    } catch {
      setError('Unable to enable browser alerts.');
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      setError('Clipboard access unavailable in this browser.');
    }
  };

  const handleSubmitClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setError('');
    setNotice('');
    setSubmitting(true);

    try {
      if (editingClassroomId) {
        const res = await api.updateVirtualClassroom(editingClassroomId, {
          courseId: selectedSubject.linkedCourseId,
          subjectName: selectedSubject.subjectName,
          className,
          category: selectedSubject.category,
          programme: selectedSubject.programme,
          businessOption: selectedSubject.businessOption,
          topic,
          date,
          time,
          durationMinutes,
          reminderLeadMinutes,
          allowAudioOnly,
        });
        setClassrooms((prev) =>
          prev
            .map((c) => (c.id === res.classroom.id ? res.classroom : c))
            .sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime())
        );
        if (res.reminder) {
          setReminders((prev) => prev.map((r) => (r.id === res.reminder!.id ? res.reminder! : r)));
        }
        setLatestCreatedClassroom(res.classroom);
        setNotice(
          `Updated B.H.G Virtual Classroom for ${res.classroom.subjectName} (${formatGhanaDateTime(res.classroom.startTimeIso)}).`
        );
        handleCloseSchedulingPanel();
      } else {
        const res = await api.createVirtualClassroom({
          courseId: selectedSubject.linkedCourseId,
          subjectName: selectedSubject.subjectName,
          className,
          category: selectedSubject.category,
          programme: selectedSubject.programme,
          businessOption: selectedSubject.businessOption,
          topic,
          date,
          time,
          durationMinutes,
          reminderLeadMinutes,
          allowAudioOnly,
        });
        setClassrooms((prev) =>
          [...prev, res.classroom].sort(
            (a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime()
          )
        );
        if (res.reminder) {
          setReminders((prev) => [res.reminder, ...prev]);
        }
        setLatestCreatedClassroom(res.classroom);
        setNotice(
          res.storageDurable === false
            ? `B.H.G Virtual Classroom created for ${res.classroom.subjectName}, but durable cloud storage (Upstash Redis) is not configured in this environment so it may reset on server restart.`
            : `B.H.G Virtual Classroom created for ${res.classroom.subjectName} (${res.classroom.className || res.classroom.level}) — ${formatGhanaDateTime(res.classroom.startTimeIso)}.`
        );
        handleCloseSchedulingPanel();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save B.H.G Virtual Classroom.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleClassroomLive = async (cls: VirtualClassroom) => {
    setError('');
    setNotice('');
    setTogglingStateId(cls.id);
    try {
      if (cls.status === 'live') {
        const res = await api.endVirtualClassroom(cls.id);
        setClassrooms((prev) => prev.map((c) => (c.id === res.classroom.id ? res.classroom : c)));
        setNotice(`Ended live lesson "${res.classroom.topic}".`);
      } else {
        const res = await api.startVirtualClassroom(cls.id);
        setClassrooms((prev) => prev.map((c) => (c.id === res.classroom.id ? res.classroom : c)));
        setNotice(`Started live classroom "${res.classroom.topic}". Students can now join.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change classroom live state.');
    } finally {
      setTogglingStateId(null);
    }
  };

  const handleSendReminderNow = async (classroomId: string) => {
    setError('');
    setNotice('');
    setSendingReminderId(classroomId);
    try {
      const res = await api.sendClassroomReminderNow(classroomId);
      setClassrooms((prev) => prev.map((c) => (c.id === res.classroom.id ? res.classroom : c)));
      setReminders((prev) => {
        const exists = prev.some((r) => r.id === res.reminder.id);
        return exists ? prev.map((r) => (r.id === res.reminder.id ? res.reminder : r)) : [res.reminder, ...prev];
      });
      setNotice(
        `Reminder sent to ${res.studentsNotified} enrolled student(s) for ${res.classroom.subjectName} (${res.classroom.topic}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reminder to students.');
    } finally {
      setSendingReminderId(null);
    }
  };

  const handleDeleteClassroom = async (classroomId: string) => {
    setError('');
    setNotice('');
    setDeletingId(classroomId);
    try {
      await api.deleteVirtualClassroom(classroomId);
      setClassrooms((prev) => prev.filter((c) => c.id !== classroomId));
      setReminders((prev) => prev.filter((r) => r.classroomId !== classroomId));
      if (latestCreatedClassroom?.id === classroomId) setLatestCreatedClassroom(null);
      if (editingClassroomId === classroomId) handleCloseSchedulingPanel();
      setConfirmDeleteId(null);
      setNotice('Scheduled B.H.G Virtual Classroom deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete virtual classroom.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteReminder = async (reminderId: string) => {
    setError('');
    setNotice('');
    try {
      await api.deleteReminder(reminderId);
      setReminders((prev) => prev.filter((r) => r.id !== reminderId));
      setNotice('Reminder removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete reminder.');
    }
  };

  const buildClassroomUrl = (joinPath?: string, classroomId?: string) => {
    const path = joinPath || (classroomId ? `/classroom?room=${encodeURIComponent(classroomId)}` : '/classroom');
    return `${window.location.origin}${path}`;
  };

  return (
    <div className="pt-26 pb-20 px-4 sm:px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-brand-navy/10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
              {isAdmin ? 'ADMINISTRATION OVERSIGHT' : 'TEACHERS PORTAL'} · {user.name}
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              B.H.G Virtual Classroom Schedule &amp; Reminders
            </h1>
            <p className="text-xs text-brand-navy/65 mt-1">
              Ghana Time (GMT / Africa/Accra) · Schedule live B.H.G Virtual Classrooms for your assigned teaching
              subjects and dispatch automatic student reminders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {!desktopAlertsEnabled && typeof Notification !== 'undefined' && (
              <button
                type="button"
                onClick={handleEnableDesktopAlerts}
                className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
              >
                <Bell className="w-3.5 h-3.5 text-brand-gold" /> Enable Desktop Alerts
              </button>
            )}
            <Link
              to="/classroom"
              className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              <Video className="w-3.5 h-3.5" /> Open Virtual Classroom
            </Link>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>

        {/* Clickable Teachers Dashboard Navigation Menu */}
        <div className="inline-flex flex-wrap gap-1 p-1 bg-white border border-brand-navy/10 rounded-xl">
          <Link
            to="/teacher"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy/70 hover:text-brand-navy whitespace-nowrap shrink-0"
          >
            <GraduationCap className="w-3.5 h-3.5" /> Teacher Studio
          </Link>
          <Link
            to="/teacher/schedule"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand-navy text-white whitespace-nowrap shrink-0"
          >
            <Video className="w-3.5 h-3.5" /> Schedule &amp; Reminders
          </Link>
          <Link
            to="/classroom"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy/70 hover:text-brand-navy whitespace-nowrap shrink-0"
          >
            <Radio className="w-3.5 h-3.5" /> Live Virtual Classroom
          </Link>
          <Link
            to="/admin?tab=courses"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy/70 hover:text-brand-navy whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" /> Courses &amp; Lessons
          </Link>
          <Link
            to="/admin?tab=routine"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy/70 hover:text-brand-navy whitespace-nowrap shrink-0"
          >
            <Calendar className="w-3.5 h-3.5" /> Weekly LMS Routine
          </Link>
          <Link
            to="/admin?tab=grading"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy/70 hover:text-brand-navy whitespace-nowrap shrink-0"
          >
            <ClipboardCheck className="w-3.5 h-3.5" /> Grading
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-gold hover:text-brand-navy whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Full Admin Console
            </Link>
          )}
        </div>

        {/* Morning Class Prompt & 12-Hour WhatsApp Alerts */}
        <SectionErrorBoundary sectionName="Morning Class Prompts & WhatsApp Alerts">
          <TeacherMorningClassPromptSection teacherName={user.name} compact isAdmin={isAdmin} />
        </SectionErrorBoundary>

        {/* Summary KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5">
            <p className="text-xs text-brand-navy/60 font-medium">
              {isAdmin ? 'Catalog Teaching Subjects' : 'Assigned Teaching Subjects'}
            </p>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1 tabular-nums">
              {teacherSubjects.length}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5">
            <p className="text-xs text-brand-navy/60 font-medium">Scheduled Virtual Classrooms</p>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1 tabular-nums">{classrooms.length}</p>
          </div>
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5 col-span-2 lg:col-span-1">
            <p className="text-xs text-brand-navy/60 font-medium">Student &amp; Class Reminders</p>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1 tabular-nums">{reminders.length}</p>
          </div>
        </div>

        {notice && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}

        {/* B.H.G Virtual Classroom Media Engine Status */}
        <div className="bg-white rounded-xl border border-brand-navy/10 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-brand-navy flex items-center gap-2">
              <Video className="w-4 h-4 text-brand-gold" />
              {mediaStatus?.livekitConfigured ? (
                <span className="text-emerald-700">
                  B.H.G Virtual Classroom LiveKit SFU Media Engine Ready
                </span>
              ) : (
                <span className="text-emerald-700">
                  B.H.G Built-In Native WebRTC Virtual Classroom Ready
                </span>
              )}
            </p>
            <p className="text-xs text-brand-navy/65">
              {mediaStatus?.message ||
                'Live two-way video, audio-only mode, screen sharing, interactive whiteboard, chat, materials, and attendance are ready with zero third-party meeting apps required.'}
            </p>
          </div>

          <Link
            to="/classroom"
            className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0"
          >
            <Radio className="w-3.5 h-3.5" /> Enter Virtual Classroom
          </Link>
        </div>

        {/* Latest Created Virtual Classroom Share Banner */}
        {latestCreatedClassroom && (
          <div className="bg-white rounded-xl border border-brand-gold p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> B.H.G Virtual Classroom Ready
                </p>
                <h2 className="font-serif text-xl font-bold text-brand-navy mt-1">
                  {latestCreatedClassroom.subjectName} — {latestCreatedClassroom.topic}
                </h2>
                <p className="text-xs text-brand-navy/70 tabular-nums mt-0.5">
                  {latestCreatedClassroom.level}
                  {latestCreatedClassroom.className ? ` · ${latestCreatedClassroom.className}` : ''} ·{' '}
                  {formatGhanaDateTime(latestCreatedClassroom.startTimeIso)} ({latestCreatedClassroom.durationMinutes} mins)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLatestCreatedClassroom(null)}
                className="text-xs font-semibold text-brand-navy/60 hover:text-brand-navy"
              >
                Dismiss
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                  Direct B.H.G Classroom Entry Link
                </p>
                <p className="text-xs font-mono text-brand-navy break-all">
                  {buildClassroomUrl(latestCreatedClassroom.joinPath, latestCreatedClassroom.id)}
                </p>
                <p className="text-xs text-brand-navy/70">
                  Room ID: <span className="font-mono">{latestCreatedClassroom.id}</span> ·{' '}
                  {latestCreatedClassroom.allowAudioOnly ? 'Video & Audio-Only modes enabled' : 'Video mode enabled'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      'latest-link',
                      buildClassroomUrl(latestCreatedClassroom.joinPath, latestCreatedClassroom.id)
                    )
                  }
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedId === 'latest-link' ? 'Link Copied!' : 'Copy Link'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      'latest-invite',
                      `B.H.G Education Consult — Virtual Classroom Invite\nSubject: ${latestCreatedClassroom.subjectName}\nClass: ${latestCreatedClassroom.className || latestCreatedClassroom.level}\nTopic: ${latestCreatedClassroom.topic}\nDate & Time: ${formatGhanaDateTime(latestCreatedClassroom.startTimeIso)}\nJoin Classroom: ${buildClassroomUrl(latestCreatedClassroom.joinPath, latestCreatedClassroom.id)}\nAudio-Only Mode: ${buildClassroomUrl(latestCreatedClassroom.joinPath, latestCreatedClassroom.id)}&mode=audio_only`
                    )
                  }
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedId === 'latest-invite' ? 'Invite Copied!' : 'Copy Full Invite'}
                </button>
                <Link
                  to={latestCreatedClassroom.joinPath || `/classroom?room=${encodeURIComponent(latestCreatedClassroom.id)}`}
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Video className="w-3.5 h-3.5" /> Launch Classroom
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Subject Selection Scheduling View */}
        {selectedSubject && (
          <form
            onSubmit={handleSubmitClassroom}
            className="bg-white rounded-xl border border-brand-gold/60 p-6 space-y-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-navy/10 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                  {editingClassroomId ? 'Edit Scheduled B.H.G Virtual Classroom' : 'Schedule B.H.G Virtual Classroom'}
                </p>
                <h2 className="font-serif text-2xl font-bold text-brand-navy mt-1">
                  {selectedSubject.subjectName}
                </h2>
                <p className="text-xs text-brand-navy/65 mt-0.5">
                  {selectedSubject.level} · {selectedSubject.category}
                  {selectedSubject.programme ? ` · ${selectedSubject.programme}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseSchedulingPanel}
                className="border border-brand-navy/20 hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy"
              >
                Back to Subjects
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Subject Name</span>
                <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/15 text-sm font-semibold text-brand-navy">
                  {selectedSubject.subjectName}
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Class or Grade</span>
                <select
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                >
                  {LEVEL_META[selectedSubject.level].classes.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Classroom Environment</span>
                <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/15 text-sm font-medium text-brand-navy flex items-center gap-2">
                  <Video className="w-4 h-4 text-brand-gold shrink-0" />
                  <span>B.H.G Virtual Classroom (Built-In)</span>
                </div>
              </div>

              <label className="block space-y-1.5 sm:col-span-2 lg:col-span-3">
                <span className="block text-xs font-semibold text-brand-navy">Lesson Topic / Title</span>
                <input
                  required
                  minLength={3}
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={`e.g. ${selectedSubject.subjectName} — Topic Revision & Past Questions`}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Date (Ghana Time)</span>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm tabular-nums"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Start Time (GMT)</span>
                <input
                  required
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm tabular-nums"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Lesson Duration</span>
                <select
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white tabular-nums"
                >
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                  <option value={60}>60 minutes</option>
                  <option value={90}>90 minutes</option>
                  <option value={120}>120 minutes</option>
                </select>
              </label>

              <label className="block space-y-1.5 sm:col-span-2">
                <span className="block text-xs font-semibold text-brand-navy">
                  Automatic Student Reminder Schedule
                </span>
                <select
                  value={reminderLeadMinutes}
                  onChange={(e) => setReminderLeadMinutes(Number(e.target.value) as ReminderLeadMinutes)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                >
                  <option value={15}>15 minutes before the class (Recommended)</option>
                  <option value={30}>30 minutes before the class</option>
                  <option value={60}>1 hour before the class</option>
                  <option value={0}>Send reminder to enrolled students immediately</option>
                </select>
              </label>

              <label className="flex items-center gap-2.5 pt-6 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAudioOnly}
                  onChange={(e) => setAllowAudioOnly(e.target.checked)}
                  className="w-4 h-4 accent-brand-navy"
                />
                <span className="text-xs font-semibold text-brand-navy">
                  Allow low-bandwidth Audio-Only join mode
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-brand-navy/10">
              <p className="text-xs text-brand-navy/65">
                Classroom details sync automatically to student portals and weekly routines in Ghana Time (GMT).
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <Video className="w-4 h-4" />
                {submitting
                  ? editingClassroomId
                    ? 'Saving Classroom...'
                    : 'Creating Virtual Classroom...'
                  : editingClassroomId
                    ? 'Save Classroom Changes'
                    : 'Create B.H.G Virtual Classroom'}
              </button>
            </div>
          </form>
        )}

        {/* Section 1: Teacher's Assigned Subjects */}
        <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-6">
          <div className="border-b border-brand-navy/10 pb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-brand-gold" />
                {isAdmin ? 'All Curriculum Subjects (Admin View)' : 'Your Assigned Teaching Subjects'}
              </h2>
              <p className="text-xs text-brand-navy/65 mt-1">
                {isAdmin
                  ? 'Administrators retain full access to schedule and manage B.H.G Virtual Classrooms across every level and subject.'
                  : 'Click any subject assigned to your profile below to schedule a B.H.G Virtual Classroom and set student reminders.'}
              </p>
            </div>
            <span className="text-xs font-semibold text-brand-gold tabular-nums">
              {teacherSubjects.length} Assigned Subject{teacherSubjects.length === 1 ? '' : 's'}
            </span>
          </div>

          {loading ? (
            <p className="text-sm text-brand-navy/65">Loading your assigned subjects...</p>
          ) : groupedSubjects.length === 0 ? (
            <div className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/15 space-y-2">
              <p className="font-semibold text-sm text-brand-navy">No teaching subjects assigned to your profile yet.</p>
              <p className="text-xs text-brand-navy/70">
                Contact B.H.G Administration to assign your teaching subjects so you can schedule B.H.G Virtual
                Classrooms and send student reminders.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedSubjects.map((lvlGroup) => (
                <div
                  key={lvlGroup.level}
                  className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-4"
                >
                  <div className="border-b border-brand-navy/10 pb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-brand-gold">
                      {lvlGroup.sectionHeading}
                    </h3>
                    <span className="text-xs text-brand-navy/60">
                      {LEVEL_META[lvlGroup.level].classes.join(' · ')}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {lvlGroup.categories.map((cat) => (
                      <div key={cat.categoryLabel} className="space-y-2.5">
                        <p className="text-xs font-semibold text-brand-navy">{cat.categoryLabel}</p>
                        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {cat.subjects.map((subj) => {
                            const sKey = makeTeacherSubjectKey(subj);
                            const isSelected =
                              selectedSubject && makeTeacherSubjectKey(selectedSubject) === sKey;
                            return (
                              <button
                                key={sKey}
                                type="button"
                                onClick={() => handleSelectSubject(subj)}
                                className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                                  isSelected
                                    ? 'bg-brand-navy border-brand-navy text-white'
                                    : 'bg-white border-brand-navy/15 hover:border-brand-gold text-brand-navy'
                                }`}
                              >
                                <div>
                                  <p className="font-serif text-base font-bold">{subj.subjectName}</p>
                                  <p
                                    className={`text-xs mt-0.5 ${
                                      isSelected ? 'text-white/80' : 'text-brand-navy/65'
                                    }`}
                                  >
                                    {subj.level}
                                    {subj.businessOption ? ` · ${subj.businessOption}` : ''}
                                  </p>
                                </div>
                                <span className="text-xs font-semibold inline-flex items-center gap-1 text-brand-gold">
                                  <Calendar className="w-3.5 h-3.5" /> Schedule Classroom
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section 2: Scheduled B.H.G Virtual Classrooms */}
        <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-brand-navy">
                Scheduled B.H.G Virtual Classrooms ({classrooms.length})
              </h2>
              <p className="text-xs text-brand-navy/65 mt-0.5">
                All dates and times are shown in Ghana Time (GMT). Start/end lessons, launch the classroom, copy
                invite links, or send reminders to enrolled students anytime.
              </p>
            </div>
          </div>

          {classrooms.length === 0 ? (
            <p className="text-sm text-brand-navy/65 py-4">
              No virtual classrooms scheduled yet. Click any of your assigned subjects above to create one.
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {classrooms.map((cls) => {
                const joinPath = cls.joinPath || `/classroom?room=${encodeURIComponent(cls.id)}`;
                const fullUrl = buildClassroomUrl(joinPath, cls.id);
                const audioUrl = `${fullUrl}&mode=audio_only`;
                const ghanaLabel = formatGhanaDateTime(cls.startTimeIso);
                const hierarchyLabel = [
                  cls.level,
                  cls.className,
                  cls.programme || cls.category,
                  cls.businessOption,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const inviteText = `B.H.G Education Consult — Virtual Classroom Invite\nLevel & Class: ${hierarchyLabel}\nSubject: ${cls.subjectName}\nTopic: ${cls.topic}\nDate & Time: ${ghanaLabel} (${cls.durationMinutes} mins)\nClassroom Link: ${fullUrl}\nAudio-Only Link: ${audioUrl}`;
                const isConfirmingDelete = confirmDeleteId === cls.id;

                return (
                  <div
                    key={cls.id}
                    className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/15 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                          {hierarchyLabel}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              cls.status === 'live'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : cls.status === 'ended'
                                  ? 'bg-brand-navy/10 text-brand-navy/60'
                                  : 'bg-brand-gold/15 text-brand-navy'
                            }`}
                          >
                            {cls.status === 'live' ? 'Live Now' : cls.status === 'ended' ? 'Ended' : 'Scheduled'}
                          </span>
                          <span
                            className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                              cls.reminderStatus === 'delivered' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {cls.reminderStatus === 'delivered'
                              ? 'Reminder Sent'
                              : `Remind ${formatGhanaTimeOnly(cls.remindAtIso)}`}
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-brand-navy/75">{cls.subjectName}</p>
                        <h3 className="font-serif text-lg font-bold text-brand-navy mt-0.5">{cls.topic}</h3>
                      </div>

                      <div className="text-xs text-brand-navy/80 space-y-1">
                        <p className="font-semibold text-brand-navy tabular-nums">
                          {ghanaLabel} · {cls.durationMinutes} mins
                        </p>
                        <p className="font-mono text-[11px] text-brand-navy/70 break-all">{fullUrl}</p>
                        <p className="text-[11px] text-brand-navy/60 tabular-nums">
                          Reminder: {formatReminderLeadLabel(cls.reminderLeadMinutes)} · {cls.studentCount} eligible
                          student(s) {cls.allowAudioOnly ? '· Audio-only enabled' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-brand-navy/10">
                      <Link
                        to={joinPath}
                        className="inline-flex items-center gap-1 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Video className="w-3.5 h-3.5" /> Enter Classroom
                      </Link>

                      <button
                        type="button"
                        disabled={togglingStateId === cls.id}
                        onClick={() => handleToggleClassroomLive(cls)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
                          cls.status === 'live'
                            ? 'bg-red-600 hover:bg-red-700 text-white'
                            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                        }`}
                      >
                        {cls.status === 'live' ? (
                          <>
                            <Square className="w-3 h-3" /> End Lesson
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" /> Start Lesson
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyText(`link-${cls.id}`, fullUrl)}
                        className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === `link-${cls.id}` ? 'Link Copied!' : 'Copy Link'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyText(`invite-${cls.id}`, inviteText)}
                        className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === `invite-${cls.id}` ? 'Invite Copied!' : 'Copy Invite'}
                      </button>

                      <button
                        type="button"
                        disabled={sendingReminderId === cls.id}
                        onClick={() => handleSendReminderNow(cls.id)}
                        className="inline-flex items-center gap-1 bg-brand-gold hover:bg-brand-navy text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {sendingReminderId === cls.id ? 'Sending...' : 'Send Student Reminder'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartEditClassroom(cls)}
                        className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-gold px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>

                      {!isConfirmingDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(cls.id)}
                          className="inline-flex items-center gap-1 border border-red-200 bg-white hover:bg-red-50 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === cls.id}
                            onClick={() => handleDeleteClassroom(cls.id)}
                            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                          >
                            {deletingId === cls.id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Section 3: Reminders Sent & Scheduled for Students */}
        <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
          <div className="border-b border-brand-navy/10 pb-4">
            <h2 className="font-serif text-xl font-bold text-brand-navy">
              Student &amp; Class Reminders ({reminders.length})
            </h2>
            <p className="text-xs text-brand-navy/65 mt-0.5">
              Reminders automatically appear on your enrolled students&apos; Student Portal dashboards when scheduled
              or sent immediately.
            </p>
          </div>

          {reminders.length === 0 ? (
            <p className="text-sm text-brand-navy/65">
              No reminders scheduled or delivered for your assigned subjects yet.
            </p>
          ) : (
            <div className="divide-y divide-brand-navy/10">
              {reminders.map((rem) => {
                const classroomPath =
                  rem.classroomJoinPath ||
                  (rem.classroomId ? `/classroom?room=${encodeURIComponent(rem.classroomId)}` : '/classroom');
                const fullUrl = buildClassroomUrl(classroomPath, rem.classroomId);
                const audioPath = `${classroomPath}${classroomPath.includes('?') ? '&' : '?'}mode=audio_only`;
                const recipientEmails = Array.isArray(rem.recipientEmails) ? rem.recipientEmails : [];
                const readByUserIds = Array.isArray(rem.readByUserIds) ? rem.readByUserIds : [];
                const mailtoHref =
                  recipientEmails.length > 0
                    ? `mailto:?bcc=${encodeURIComponent(recipientEmails.join(','))}&subject=${encodeURIComponent(
                        `B.H.G Virtual Classroom Reminder: ${rem.subject} — ${rem.lessonTitle}`
                      )}&body=${encodeURIComponent(
                        `${rem.studentReminderMessage}\n\nScheduled Time: ${rem.scheduledTime}\nJoin Classroom: ${fullUrl}`
                      )}`
                    : '';

                return (
                  <div key={rem.id} className="py-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                          {rem.level}
                          {rem.className ? ` · ${rem.className}` : ''} · {rem.subject} · {rem.scheduledTime} ·{' '}
                          <span className={rem.reminderStatus === 'scheduled' ? 'text-amber-700' : 'text-emerald-700'}>
                            {rem.reminderStatus === 'scheduled' && rem.remindAtIso
                              ? `Scheduled (${formatGhanaDateTime(rem.remindAtIso)})`
                              : 'Delivered'}
                          </span>
                        </p>
                        <p className="font-semibold text-sm text-brand-navy mt-0.5">
                          {rem.subject} — {rem.lessonTitle}
                        </p>
                        <p className="text-xs text-brand-navy/60 tabular-nums mt-0.5">
                          Students ({rem.studentCount} enrolled/unlocked) · Read by {readByUserIds.length}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteReminder(rem.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>

                    <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs text-brand-navy/80 space-y-1">
                      <p className="font-semibold text-brand-navy">Student Reminder Message</p>
                      <p className="leading-relaxed">{rem.studentReminderMessage}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <Link
                        to={classroomPath}
                        className="inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-gold"
                      >
                        <Video className="w-3.5 h-3.5" /> Enter Virtual Classroom
                      </Link>
                      <Link
                        to={audioPath}
                        className="inline-flex items-center gap-1 font-semibold text-brand-navy/75 hover:text-brand-gold"
                      >
                        <Headphones className="w-3.5 h-3.5 text-brand-gold" /> Audio-Only Link
                      </Link>
                      {mailtoHref && (
                        <a
                          href={mailtoHref}
                          className="inline-flex items-center gap-1 font-semibold text-brand-gold hover:underline"
                        >
                          <Mail className="w-3.5 h-3.5" /> Email Students ({recipientEmails.length})
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
