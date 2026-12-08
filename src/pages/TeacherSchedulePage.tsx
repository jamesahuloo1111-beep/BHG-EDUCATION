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
  ExternalLink,
  GraduationCap,
  LogOut,
  Mail,
  Send,
  ShieldCheck,
  Trash2,
  Unlink,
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
  Course,
  LessonReminder,
  ReminderLeadMinutes,
  ScheduledZoomMeeting,
  TeacherAssignedSubject,
  ZoomConnectionStatus,
} from '../types/lms';

export const TeacherSchedulePage: React.FC = () => {
  const { user, logout, refreshMe } = useAuth();
  const isStaff = user?.role === 'instructor' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';
  const isVerifiedAccess =
    isAdmin || (user?.role === 'instructor' && user.teacherStatus === 'Verified' && !user.isSuspended);

  const [courses, setCourses] = useState<Course[]>([]);
  const [zoomStatus, setZoomStatus] = useState<ZoomConnectionStatus | null>(null);
  const [meetings, setMeetings] = useState<ScheduledZoomMeeting[]>([]);
  const [reminders, setReminders] = useState<LessonReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Selected assigned subject & scheduling form state
  const [selectedSubject, setSelectedSubject] = useState<TeacherAssignedSubject | null>(null);
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [className, setClassName] = useState('');
  const [topic, setTopic] = useState('');
  const [date, setDate] = useState(() => getTodayGhanaDate());
  const [time, setTime] = useState('16:30');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [reminderLeadMinutes, setReminderLeadMinutes] = useState<ReminderLeadMinutes>(15);
  const [submitting, setSubmitting] = useState(false);

  // Latest created/updated meeting highlight for quick copy/share
  const [latestCreatedMeeting, setLatestCreatedMeeting] = useState<ScheduledZoomMeeting | null>(null);

  // Action states
  const [copiedId, setCopiedId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  const [connectingZoom, setConnectingZoom] = useState(false);
  const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const loadScheduleData = async () => {
    try {
      const [cRes, zRes, mRes, rRes] = await Promise.all([
        api.getCourses(),
        api.getZoomStatus().catch(() => ({ status: null })),
        api.getScheduledMeetings().catch(() => ({ meetings: [] as ScheduledZoomMeeting[] })),
        api.getReminders().catch(() => ({ reminders: [] as LessonReminder[] })),
      ]);
      setCourses(Array.isArray(cRes?.courses) ? cRes.courses : []);
      if (zRes?.status) setZoomStatus(zRes.status);
      setMeetings(Array.isArray(mRes?.meetings) ? mRes.meetings : []);
      setReminders(Array.isArray(rRes?.reminders) ? rRes.reminders : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teacher schedule.');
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
    const handleOAuthMessage = (event: MessageEvent) => {
      const originAllowed =
        event.origin === window.location.origin ||
        event.origin.endsWith('.run.app') ||
        event.origin.includes('localhost');
      if (!originAllowed || !event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'ZOOM_OAUTH_SUCCESS') {
        setNotice(
          `Zoom account connected${event.data.accountEmail ? ` (${event.data.accountEmail})` : ''}. You can now create real Zoom meetings.`
        );
        setError('');
        loadScheduleData();
      } else if (event.data.type === 'ZOOM_OAUTH_ERROR') {
        setError(typeof event.data.error === 'string' ? event.data.error : 'Zoom OAuth authorization failed.');
      }
    };
    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, []);

  useEffect(() => {
    if (!isVerifiedAccess) return;
    const timer = window.setInterval(async () => {
      try {
        const [rRes, mRes] = await Promise.all([api.getReminders(), api.getScheduledMeetings()]);
        const nextReminders = Array.isArray(rRes?.reminders) ? rRes.reminders : [];
        const nextMeetings = Array.isArray(mRes?.meetings) ? mRes.meetings : [];
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          for (const rem of nextReminders) {
            if (rem.reminderStatus === 'delivered' && !notifiedIdsRef.current.has(rem.id)) {
              notifiedIdsRef.current.add(rem.id);
              const ageMs = rem.deliveredAt ? Date.now() - Date.parse(rem.deliveredAt) : 0;
              if (ageMs >= 0 && ageMs < 60_000) {
                new Notification(`B.H.G Zoom Reminder: ${rem.subject}`, {
                  body: `${rem.lessonTitle} — ${rem.scheduledTime}`,
                });
              }
            }
          }
        }
        setReminders(nextReminders);
        setMeetings(nextMeetings);
      } catch {
        // silent background refresh
      }
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [isVerifiedAccess]);

  if (!isStaff) {
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-5">
        <h1 className="font-serif text-4xl font-bold text-brand-navy">Teacher Schedule &amp; Reminders</h1>
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          Sign in with your Teachers Portal account to schedule Zoom lessons for your assigned subjects and send class
          reminders to your students.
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
                ? 'Your teacher application was not approved. Zoom meeting scheduling and link generation are disabled.'
                : 'Your teacher application is Pending Verification. Only verified teachers can schedule Zoom meetings and send class reminders.'}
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

  // Strictly resolve ONLY assigned subjects for teachers; admins retain visibility across all subjects.
  const teacherSubjects: TeacherAssignedSubject[] = isAdmin
    ? getAllCatalogSubjects(courses)
    : resolveTeacherAssignedSubjects(user, courses);

  const groupedSubjects = groupTeacherSubjectsByLevelAndCategory(teacherSubjects);

  const handleSelectSubject = (subj: TeacherAssignedSubject) => {
    setSelectedSubject(subj);
    setEditingMeetingId(null);
    setClassName(LEVEL_META[subj.level].classes[0]);
    setTopic(`${subj.subjectName} — Live Class`);
    setDate(getTodayGhanaDate());
    setTime('16:30');
    setDurationMinutes(60);
    setReminderLeadMinutes(15);
    setError('');
    setNotice('');
  };

  const handleStartEditMeeting = (mtg: ScheduledZoomMeeting) => {
    const matchingSubject =
      teacherSubjects.find(
        (s) => s.level === mtg.level && s.subjectName.toLowerCase() === mtg.subjectName.toLowerCase()
      ) || {
        subjectName: mtg.subjectName,
        level: mtg.level,
        category: mtg.category || 'General Subjects',
        programme: mtg.programme,
        businessOption: mtg.businessOption,
        linkedCourseId: mtg.courseId,
      };
    setSelectedSubject(matchingSubject);
    setEditingMeetingId(mtg.id);
    setClassName(mtg.className || LEVEL_META[mtg.level].classes[0]);
    setTopic(mtg.topic);
    setDate(mtg.date);
    setTime(mtg.time);
    setDurationMinutes(mtg.durationMinutes);
    setReminderLeadMinutes(mtg.reminderLeadMinutes);
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCloseSchedulingPanel = () => {
    setSelectedSubject(null);
    setEditingMeetingId(null);
  };

  const handleConnectZoomOAuth = async () => {
    setError('');
    setNotice('');
    setConnectingZoom(true);
    try {
      const res = await api.getZoomOAuthUrl();
      const width = 620;
      const height = 700;
      const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
      const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
      const popup = window.open(
        res.url,
        'bhg-zoom-oauth',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        setError('Popup window was blocked. Please allow popups in your browser and click Connect Zoom Account again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Zoom OAuth connection.');
    } finally {
      setConnectingZoom(false);
    }
  };

  const handleDisconnectZoom = async () => {
    setError('');
    setNotice('');
    try {
      const res = await api.disconnectZoom();
      setZoomStatus(res.status);
      setNotice('Zoom account disconnected.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect Zoom account.');
    }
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
        setNotice('Desktop alerts enabled for upcoming class reminders.');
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

  const handleSubmitMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setError('');
    setNotice('');
    setSubmitting(true);

    try {
      if (editingMeetingId) {
        const res = await api.updateScheduledMeeting(editingMeetingId, {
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
        });
        setMeetings((prev) =>
          prev
            .map((m) => (m.id === res.meeting.id ? res.meeting : m))
            .sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime())
        );
        if (res.reminder) {
          setReminders((prev) => prev.map((r) => (r.id === res.reminder!.id ? res.reminder! : r)));
        }
        setLatestCreatedMeeting(res.meeting);
        setNotice(`Updated Zoom meeting schedule for ${res.meeting.subjectName} (${formatGhanaDateTime(res.meeting.startTimeIso)}).`);
        handleCloseSchedulingPanel();
      } else {
        const res = await api.createScheduledMeeting({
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
        });
        setMeetings((prev) =>
          [...prev, res.meeting].sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime())
        );
        if (res.reminder) {
          setReminders((prev) => [res.reminder, ...prev]);
        }
        setLatestCreatedMeeting(res.meeting);
        setNotice(
          `Zoom meeting created for ${res.meeting.subjectName} (${res.meeting.className || res.meeting.level}) — ${formatGhanaDateTime(res.meeting.startTimeIso)}.`
        );
        handleCloseSchedulingPanel();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create Zoom meeting.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReminderNow = async (meetingId: string) => {
    setError('');
    setNotice('');
    setSendingReminderId(meetingId);
    try {
      const res = await api.sendMeetingReminderNow(meetingId);
      setMeetings((prev) => prev.map((m) => (m.id === res.meeting.id ? res.meeting : m)));
      setReminders((prev) => {
        const exists = prev.some((r) => r.id === res.reminder.id);
        return exists ? prev.map((r) => (r.id === res.reminder.id ? res.reminder : r)) : [res.reminder, ...prev];
      });
      setNotice(
        `Reminder sent to ${res.studentsNotified} enrolled student(s) for ${res.meeting.subjectName} (${res.meeting.topic}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reminder to students.');
    } finally {
      setSendingReminderId(null);
    }
  };

  const handleDeleteMeeting = async (meetingId: string) => {
    setError('');
    setNotice('');
    setDeletingId(meetingId);
    try {
      await api.deleteScheduledMeeting(meetingId);
      setMeetings((prev) => prev.filter((m) => m.id !== meetingId));
      setReminders((prev) => prev.filter((r) => r.scheduledMeetingId !== meetingId));
      if (latestCreatedMeeting?.id === meetingId) setLatestCreatedMeeting(null);
      if (editingMeetingId === meetingId) handleCloseSchedulingPanel();
      setConfirmDeleteId(null);
      setNotice('Scheduled Zoom meeting deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete Zoom meeting.');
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

  const safeZoomLink = (url?: string) => (url && url.startsWith('https://') ? url : '');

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
              Schedule &amp; Reminders
            </h1>
            <p className="text-xs text-brand-navy/65 mt-1">
              Ghana Time (GMT / Africa/Accra) · Schedule live Zoom lessons for your assigned teaching subjects and
              send class reminders to your students.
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
            to="/admin?tab=courses"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy/70 hover:text-brand-navy whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" /> Courses &amp; Lessons
          </Link>
          <Link
            to="/admin?tab=live"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy/70 hover:text-brand-navy whitespace-nowrap shrink-0"
          >
            <Video className="w-3.5 h-3.5" /> Live Classes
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
            <ClipboardCheck className="w-3.5 h-3.5" /> Grading &amp; Accounts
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
            <p className="text-xs text-brand-navy/60 font-medium">Upcoming Zoom Classes</p>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1 tabular-nums">{meetings.length}</p>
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

        {/* Real Zoom OAuth Connection Banner */}
        <div className="bg-white rounded-xl border border-brand-navy/10 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-brand-navy flex items-center gap-2">
              <Video className="w-4 h-4 text-brand-gold" />
              {zoomStatus?.connected ? (
                <span className="text-emerald-700">
                  Zoom Connected ({zoomStatus.accountEmail || 'Authorized B.H.G Zoom Account'})
                </span>
              ) : zoomStatus?.configured ? (
                <span>Connect Your Zoom Account to Schedule Meetings</span>
              ) : (
                <span>Zoom Integration Pending Server Credentials (Settings &gt; Secrets)</span>
              )}
            </p>
            <p className="text-xs text-brand-navy/65">
              {zoomStatus?.connected
                ? 'Authorized live Zoom integration is active. Clicking "Create Zoom Meeting" generates real Zoom links, meeting IDs, and passcodes.'
                : zoomStatus?.configured
                  ? 'Click Connect Zoom Account to authorize your Zoom host session via OAuth.'
                  : 'Ask your Administrator to configure ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET in Settings > Secrets.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {zoomStatus?.connected && zoomStatus.mode === 'oauth' && (
              <button
                type="button"
                onClick={handleDisconnectZoom}
                className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-red-300 hover:text-red-700 bg-white px-3 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
              >
                <Unlink className="w-3.5 h-3.5" /> Disconnect
              </button>
            )}
            {zoomStatus?.configured && !zoomStatus?.connected && (
              <button
                type="button"
                disabled={connectingZoom}
                onClick={handleConnectZoomOAuth}
                className="inline-flex items-center gap-1.5 bg-brand-gold hover:bg-brand-navy text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {connectingZoom ? 'Opening Zoom...' : 'Connect Zoom Account'}
              </button>
            )}
          </div>
        </div>

        {/* Latest Created Zoom Meeting Share Banner */}
        {latestCreatedMeeting && safeZoomLink(latestCreatedMeeting.zoomLink) && (
          <div className="bg-white rounded-xl border border-brand-gold p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Zoom Meeting Ready to Share
                </p>
                <h2 className="font-serif text-xl font-bold text-brand-navy mt-1">
                  {latestCreatedMeeting.subjectName} — {latestCreatedMeeting.topic}
                </h2>
                <p className="text-xs text-brand-navy/70 tabular-nums mt-0.5">
                  {latestCreatedMeeting.level}
                  {latestCreatedMeeting.className ? ` · ${latestCreatedMeeting.className}` : ''} ·{' '}
                  {formatGhanaDateTime(latestCreatedMeeting.startTimeIso)} ({latestCreatedMeeting.durationMinutes} mins)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLatestCreatedMeeting(null)}
                className="text-xs font-semibold text-brand-navy/60 hover:text-brand-navy"
              >
                Dismiss
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                  Generated Zoom Meeting Link
                </p>
                <p className="text-xs font-mono text-brand-navy break-all">{latestCreatedMeeting.zoomLink}</p>
                <p className="text-xs font-mono text-brand-navy/70 tabular-nums">
                  Meeting ID: {latestCreatedMeeting.zoomMeetingId} · Passcode: {latestCreatedMeeting.passcode}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyText('latest-link', latestCreatedMeeting.zoomLink)}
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
                      `B.H.G Education Consult — Zoom Class Invite\nSubject: ${latestCreatedMeeting.subjectName}\nClass: ${latestCreatedMeeting.className || latestCreatedMeeting.level}\nTopic: ${latestCreatedMeeting.topic}\nDate & Time: ${formatGhanaDateTime(latestCreatedMeeting.startTimeIso)}\nZoom Link: ${latestCreatedMeeting.zoomLink}\nMeeting ID: ${latestCreatedMeeting.zoomMeetingId}\nPasscode: ${latestCreatedMeeting.passcode}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedId === 'latest-invite' ? 'Invite Copied!' : 'Copy Full Invite'}
                </button>
                <a
                  href={safeZoomLink(latestCreatedMeeting.zoomLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Zoom
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Subject Selection Scheduling View (Shown when teacher clicks an assigned subject or Edit Schedule) */}
        {selectedSubject && (
          <form
            onSubmit={handleSubmitMeeting}
            className="bg-white rounded-xl border border-brand-gold/60 p-6 space-y-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-navy/10 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                  {editingMeetingId ? 'Edit Scheduled Zoom Meeting' : 'Schedule Zoom Lesson'}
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
              {/* Subject Name (Read-only from selected assigned subject) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Subject Name</span>
                <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/15 text-sm font-semibold text-brand-navy">
                  {selectedSubject.subjectName}
                </div>
              </div>

              {/* Class or Grade */}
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

              {/* Meeting Platform */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Meeting Platform</span>
                <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/15 text-sm font-medium text-brand-navy flex items-center gap-2">
                  <Video className="w-4 h-4 text-brand-gold shrink-0" />
                  <span>Zoom (Authorized Integration)</span>
                </div>
              </div>

              {/* Lesson Topic */}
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

              {/* Date (Ghana GMT) */}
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

              {/* Start Time (Ghana GMT) */}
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

              {/* Meeting Duration */}
              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-brand-navy">Meeting Duration</span>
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

              {/* Reminder Lead Setting */}
              <label className="block space-y-1.5 sm:col-span-2 lg:col-span-3">
                <span className="block text-xs font-semibold text-brand-navy">
                  Automatic Student Reminder Schedule
                </span>
                <select
                  value={reminderLeadMinutes}
                  onChange={(e) => setReminderLeadMinutes(Number(e.target.value) as ReminderLeadMinutes)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                >
                  <option value={15}>15 minutes before the meeting (Recommended)</option>
                  <option value={30}>30 minutes before the meeting</option>
                  <option value={60}>1 hour before the meeting</option>
                  <option value={0}>Send reminder to enrolled students immediately</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-brand-navy/10">
              <p className="text-xs text-brand-navy/65">
                All meeting details are saved to your schedule and student portals automatically in Ghana Time (GMT).
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <Video className="w-4 h-4" />
                {submitting
                  ? editingMeetingId
                    ? 'Saving Schedule...'
                    : 'Creating Zoom Meeting...'
                  : editingMeetingId
                    ? 'Save Schedule Changes'
                    : 'Create Zoom Meeting'}
              </button>
            </div>
          </form>
        )}

        {/* Section 1: Teacher's Assigned Subjects Organized by Educational Level & Category */}
        <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-6">
          <div className="border-b border-brand-navy/10 pb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-brand-gold" />
                {isAdmin ? 'All Curriculum Subjects (Admin View)' : 'Your Assigned Teaching Subjects'}
              </h2>
              <p className="text-xs text-brand-navy/65 mt-1">
                {isAdmin
                  ? 'Administrators retain full access to schedule and manage classes across every level and subject.'
                  : 'Click any subject assigned to your profile below to schedule a Zoom class and set student reminders.'}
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
                Contact B.H.G Administration to assign your teaching subjects so you can schedule Zoom classes and send
                student reminders.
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
                                <span
                                  className={`text-xs font-semibold inline-flex items-center gap-1 ${
                                    isSelected ? 'text-brand-gold' : 'text-brand-gold'
                                  }`}
                                >
                                  <Calendar className="w-3.5 h-3.5" /> Schedule Zoom Class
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

        {/* Section 2: Teacher's Upcoming Scheduled Zoom Meetings */}
        <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-brand-navy">
                Upcoming Scheduled Zoom Meetings ({meetings.length})
              </h2>
              <p className="text-xs text-brand-navy/65 mt-0.5">
                All meeting dates and times are shown in Ghana Time (GMT). Edit schedules, copy Zoom links, or send
                reminders to your enrolled students anytime.
              </p>
            </div>
          </div>

          {meetings.length === 0 ? (
            <p className="text-sm text-brand-navy/65 py-4">
              No Zoom classes scheduled yet. Click any of your assigned subjects above to create a Zoom meeting.
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {meetings.map((mtg) => {
                const safeHref = safeZoomLink(mtg.zoomLink);
                const ghanaLabel = formatGhanaDateTime(mtg.startTimeIso);
                const hierarchyLabel = [
                  mtg.level,
                  mtg.className,
                  mtg.programme || mtg.category,
                  mtg.businessOption,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const inviteText = `B.H.G Education Consult — Zoom Class Invite\nLevel & Class: ${hierarchyLabel}\nSubject: ${mtg.subjectName}\nTopic: ${mtg.topic}\nDate & Time: ${ghanaLabel} (${mtg.durationMinutes} mins)\nZoom Link: ${mtg.zoomLink}\nMeeting ID: ${mtg.zoomMeetingId}\nPasscode: ${mtg.passcode}`;
                const isConfirmingDelete = confirmDeleteId === mtg.id;

                return (
                  <div
                    key={mtg.id}
                    className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/15 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                          {hierarchyLabel}
                        </span>
                        <span
                          className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                            mtg.reminderStatus === 'delivered' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {mtg.reminderStatus === 'delivered'
                            ? 'Reminder Sent'
                            : `Scheduled at ${formatGhanaTimeOnly(mtg.remindAtIso)}`}
                        </span>
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-brand-navy/75">{mtg.subjectName}</p>
                        <h3 className="font-serif text-lg font-bold text-brand-navy mt-0.5">{mtg.topic}</h3>
                      </div>

                      <div className="text-xs text-brand-navy/80 space-y-1">
                        <p className="font-semibold text-brand-navy tabular-nums">
                          {ghanaLabel} · {mtg.durationMinutes} mins
                        </p>
                        <p className="font-mono text-brand-navy/75 tabular-nums">
                          Meeting ID: {mtg.zoomMeetingId} · Passcode: {mtg.passcode}
                        </p>
                        {safeHref && (
                          <p className="font-mono text-[11px] text-brand-navy/70 break-all">{safeHref}</p>
                        )}
                        <p className="text-[11px] text-brand-navy/60 tabular-nums">
                          Reminder: {formatReminderLeadLabel(mtg.reminderLeadMinutes)} · {mtg.studentCount} enrolled
                          student(s)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-brand-navy/10">
                      {safeHref && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(`link-${mtg.id}`, safeHref)}
                          className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === `link-${mtg.id}` ? 'Link Copied!' : 'Copy Link'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyText(`invite-${mtg.id}`, inviteText)}
                        className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === `invite-${mtg.id}` ? 'Invite Copied!' : 'Copy Invite'}
                      </button>

                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open Zoom
                        </a>
                      )}

                      <button
                        type="button"
                        disabled={sendingReminderId === mtg.id}
                        onClick={() => handleSendReminderNow(mtg.id)}
                        className="inline-flex items-center gap-1 bg-brand-gold hover:bg-brand-navy text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {sendingReminderId === mtg.id ? 'Sending...' : 'Send Student Reminder'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartEditMeeting(mtg)}
                        className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-gold px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>

                      {!isConfirmingDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(mtg.id)}
                          className="inline-flex items-center gap-1 border border-red-200 bg-white hover:bg-red-50 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === mtg.id}
                            onClick={() => handleDeleteMeeting(mtg.id)}
                            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                          >
                            {deletingId === mtg.id ? 'Deleting...' : 'Confirm'}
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
                const safeHref = safeZoomLink(rem.zoomLink);
                const recipientEmails = Array.isArray(rem.recipientEmails) ? rem.recipientEmails : [];
                const readByUserIds = Array.isArray(rem.readByUserIds) ? rem.readByUserIds : [];
                const mailtoHref =
                  recipientEmails.length > 0
                    ? `mailto:?bcc=${encodeURIComponent(recipientEmails.join(','))}&subject=${encodeURIComponent(
                        `B.H.G Zoom Class Reminder: ${rem.subject} — ${rem.lessonTitle}`
                      )}&body=${encodeURIComponent(
                        `${rem.studentReminderMessage}\n\nScheduled Time: ${rem.scheduledTime}\nZoom Link: ${rem.zoomLink}\nMeeting ID: ${rem.zoomMeetingId}\nPasscode: ${rem.zoomPasscode}`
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
                      <span className="font-mono text-brand-navy/70 tabular-nums">
                        ID: {rem.zoomMeetingId} · Passcode: {rem.zoomPasscode}
                      </span>
                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-gold"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open Zoom
                        </a>
                      )}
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
