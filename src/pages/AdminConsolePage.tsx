import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  GraduationCap,
  Headphones,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Mic,
  Phone,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { getCourseCategory, resolveUserTrack, SHS_PROGRAMMES } from '../lib/packages';
import {
  LEVEL_META,
  getAllCatalogSubjects,
  getOrganizedSubjects,
  groupTeacherSubjectsByLevelAndCategory,
  inferCategoryKeyForMeeting,
  inferProgrammeKey,
  isSubjectAssignedToTeacher,
  makeTeacherSubjectKey,
  type AcademicCategoryKey,
  type BusinessOptionKey,
  type ShsProgrammeKey,
} from '../lib/curriculumCatalog';
import {
  formatGhanaDateTime,
  formatGhanaTimeOnly,
  formatReminderLeadLabel,
  getTodayGhanaDate,
} from '../lib/time';
import {
  AdminSummaryAndNotifications,
  type RegistrationSubTab,
} from '../components/admin/AdminSummaryAndNotifications';
import { DirectStudentEnrollModal } from '../components/admin/DirectStudentEnrollModal';
import { AdminSecurityModal } from '../components/admin/AdminSecurityModal';
import { RegistrationCentrePanel } from '../components/admin/RegistrationCentrePanel';
import { StudentProfileDrawer } from '../components/admin/StudentProfileDrawer';
import type {
  AdminRegistrationCentreData,
  AdmissionRequest,
  AdmissionStatus,
  AssignmentSubmission,
  ClassroomAttendanceRecord,
  ClassroomMediaStatus,
  Course,
  CourseCategory,
  ExamDate,
  Lesson,
  LessonReminder,
  LevelTrack,
  LiveSession,
  PaymentAccessRecord,
  PaymentTransaction,
  PublicPasswordResetRequest,
  PublicUser,
  RecentRegistrationItem,
  ReminderLeadMinutes,
  RoutineActivityType,
  RoutineDay,
  RoutineSlot,
  ShsProgramme,
  SubmittedDocumentEntry,
  TeacherApplication,
  TeacherAssignedSubject,
  VirtualClassroom,
} from '../types/lms';

type ConsoleTab =
  | 'registration_centre'
  | 'access'
  | 'directory'
  | 'teacher_apps'
  | 'classrooms'
  | 'courses'
  | 'live'
  | 'routine'
  | 'exams'
  | 'admissions'
  | 'grading';

export const AdminConsolePage: React.FC = () => {
  const { user, authLoading, sessionExpiredNotice, logout, establishSession } = useAuth();
  const [searchParams] = useSearchParams();
  const isAdmin = user?.role === 'admin';
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [tab, setTab] = useState<ConsoleTab>(() => {
    const requestedTab = searchParams.get('tab') as ConsoleTab | null;
    const allowedTabs: ConsoleTab[] = isAdmin
      ? [
          'registration_centre',
          'access',
          'directory',
          'teacher_apps',
          'classrooms',
          'courses',
          'live',
          'routine',
          'exams',
          'admissions',
          'grading',
        ]
      : ['courses', 'live', 'routine', 'grading'];
    if (requestedTab && allowedTabs.includes(requestedTab)) {
      return requestedTab;
    }
    return isAdmin ? 'registration_centre' : 'courses';
  });
  const [courses, setCourses] = useState<Course[]>([]);
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionRequest[]>([]);
  const [assignments, setAssignments] = useState<AssignmentSubmission[]>([]);
  const [examDates, setExamDates] = useState<ExamDate[]>([]);
  const [students, setStudents] = useState<PublicUser[]>([]);
  const [stats, setStats] = useState({
    totalCourses: 0,
    totalUsers: 0,
    totalEnrollments: 0,
    pendingAdmissions: 0,
    pendingAssignments: 0,
    liveSessionsCount: 0,
  });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Create Course State
  const [courseTitle, setCourseTitle] = useState('');
  const [courseSubject, setCourseSubject] = useState('');
  const [courseLevel, setCourseLevel] = useState<LevelTrack>('JHS / BECE');
  const [courseCategory, setCourseCategory] = useState<CourseCategory>('core');
  const [courseShsProgramme, setCourseShsProgramme] = useState<ShsProgramme>('Science');
  const [courseWeeks, setCourseWeeks] = useState(10);
  const [courseSubtitle, setCourseSubtitle] = useState('');
  const [firstLessonTitle, setFirstLessonTitle] = useState('');
  const [firstLessonContent, setFirstLessonContent] = useState('');

  // Add Lesson to Existing Course State
  const [targetCourseId, setTargetCourseId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonType, setLessonType] = useState<Lesson['type']>('reading');
  const [lessonSummary, setLessonSummary] = useState('');
  const [lessonContent, setLessonContent] = useState('');

  // Schedule Live Class State
  const [liveTitle, setLiveTitle] = useState('');
  const [liveSubject, setLiveSubject] = useState('');
  const [liveLevel, setLiveLevel] = useState<LevelTrack>('JHS / BECE');
  const [liveDate, setLiveDate] = useState('Saturday');
  const [liveTime, setLiveTime] = useState('16:00 GMT');
  const [liveDesc, setLiveDesc] = useState('');

  // Grade draft state
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { grade: string; feedback: string }>>({});

  // Exam Date form & drafts
  const [examTitle, setExamTitle] = useState('');
  const [examTrack, setExamTrack] = useState<ExamDate['track']>('JHS / BECE');
  const [examDateInput, setExamDateInput] = useState('2027-06-15T09:00');
  const [examNotes, setExamNotes] = useState('');
  const [examDateEdits, setExamDateEdits] = useState<Record<string, string>>({});

  // Admin Student Subject Access State
  const [studentAccounts, setStudentAccounts] = useState<PublicUser[]>([]);
  const [adminPayments, setAdminPayments] = useState<PaymentTransaction[]>([]);
  const [paymentCourseOverrides, setPaymentCourseOverrides] = useState<Record<string, string[]>>({});
  const [accessFilter, setAccessFilter] = useState<'all' | 'pending'>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [accessDrafts, setAccessDrafts] = useState<
    Record<string, { paymentReference: string; amountGhs: string; note: string }>
  >({});

  // Weekly LMS Routine State
  const [routineSlots, setRoutineSlots] = useState<RoutineSlot[]>([]);
  const [routineDay, setRoutineDay] = useState<RoutineDay>('Monday');
  const [routineTimeSlot, setRoutineTimeSlot] = useState('16:30 – 17:45 GMT');
  const [routineTrack, setRoutineTrack] = useState<LevelTrack>('JHS / BECE');
  const [routineSubject, setRoutineSubject] = useState('Mathematics');
  const [routineActivityType, setRoutineActivityType] = useState<RoutineActivityType>('LMS Lesson & Slides');
  const [routineTitle, setRoutineTitle] = useState('');
  const [routineLmsPath, setRoutineLmsPath] = useState('/courses');

  // B.H.G Virtual Classrooms, Monitor & Reminders State
  const [mediaStatus, setMediaStatus] = useState<ClassroomMediaStatus | null>(null);
  const [virtualClassrooms, setVirtualClassrooms] = useState<VirtualClassroom[]>([]);
  const [classroomMonitor, setClassroomMonitor] = useState<{
    classrooms: Array<
      VirtualClassroom & {
        activeParticipants: number;
        totalAttendanceRecords: number;
        materialsCount: number;
        messagesCount: number;
      }
    >;
    liveCount: number;
    scheduledCount: number;
    endedCount: number;
    recentAttendance: ClassroomAttendanceRecord[];
  } | null>(null);
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [editingClassroomId, setEditingClassroomId] = useState<string | null>(null);
  const [scheduleLevel, setScheduleLevel] = useState<LevelTrack>('Upper Primary');
  const [scheduleClass, setScheduleClass] = useState<string>(LEVEL_META['Upper Primary'].classes[0]);
  const [scheduleCategory, setScheduleCategory] = useState<AcademicCategoryKey>('upper_primary_all');
  const [scheduleProgramme, setScheduleProgramme] = useState<ShsProgrammeKey>('General Science Programme');
  const [scheduleBusinessOption, setScheduleBusinessOption] = useState<BusinessOptionKey>('All Business Subjects');
  const [scheduleSubjectName, setScheduleSubjectName] = useState('');
  const [scheduleCourseId, setScheduleCourseId] = useState('');
  const [scheduleTopic, setScheduleTopic] = useState('');
  const [scheduleDate, setScheduleDate] = useState(() => getTodayGhanaDate());
  const [scheduleTime, setScheduleTime] = useState('16:30');
  const [scheduleDuration, setScheduleDuration] = useState(60);
  const [scheduleReminderLead, setScheduleReminderLead] = useState<ReminderLeadMinutes>(15);
  const [scheduleAllowAudioOnly, setScheduleAllowAudioOnly] = useState(true);
  const [scheduleSubmitting, setScheduleSubmitting] = useState(false);
  const [confirmDeleteClassroomId, setConfirmDeleteClassroomId] = useState<string | null>(null);
  const [deletingClassroomId, setDeletingClassroomId] = useState<string | null>(null);
  const [togglingClassroomId, setTogglingClassroomId] = useState<string | null>(null);
  const [sendingClassroomReminderId, setSendingClassroomReminderId] = useState<string | null>(null);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const notifiedReminderIdsRef = useRef<Set<string>>(new Set());

  // AI Classroom & Reminder State
  const [reminders, setReminders] = useState<LessonReminder[]>([]);
  const [aiCommand, setAiCommand] = useState('');
  const [aiFilterCourseId, setAiFilterCourseId] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{
    summary: string;
    updatedLessons: {
      routineSlotId?: string;
      routineDay?: RoutineDay;
      courseId: string;
      courseTitle: string;
      subject: string;
      level: LevelTrack;
      lessonId: string;
      lessonTitle: string;
      classroomId: string;
      classroomJoinPath: string;
      classroomScheduledAt: string;
    }[];
    recipientsNotified: number;
  } | null>(null);
  const [copiedId, setCopiedId] = useState('');

  // Voice Command State & Refs
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceTranscribing, setVoiceTranscribing] = useState(false);
  const [voiceAutoRun, setVoiceAutoRun] = useState(true);
  const [speakingSummary, setSpeakingSummary] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  // Teacher subject assignment editor (Admin oversight)
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [teacherSubjectDraft, setTeacherSubjectDraft] = useState<TeacherAssignedSubject[]>([]);
  const [savingTeacherSubjects, setSavingTeacherSubjects] = useState(false);

  // Admin Teacher Applications & Verification State
  const [teacherApplications, setTeacherApplications] = useState<TeacherApplication[]>([]);
  const [teacherDirectory, setTeacherDirectory] = useState<PublicUser[]>([]);
  const [appFilter, setAppFilter] = useState<'all' | 'Pending Verification' | 'Verified' | 'Rejected' | 'suspended'>(
    'all'
  );
  const [appAdminNotes, setAppAdminNotes] = useState<Record<string, string>>({});
  const [appInfoRequestDrafts, setAppInfoRequestDrafts] = useState<Record<string, string>>({});
  const [showInfoRequestFor, setShowInfoRequestFor] = useState<string | null>(null);
  const [appSubjectEdits, setAppSubjectEdits] = useState<Record<string, TeacherAssignedSubject[]>>({});
  const [editingAppSubjectsId, setEditingAppSubjectsId] = useState<string | null>(null);
  const [suspensionReasons, setSuspensionReasons] = useState<Record<string, string>>({});
  const [reviewingAppId, setReviewingAppId] = useState<string | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  // Admin Password Recovery Management State
  const [passwordResets, setPasswordResets] = useState<PublicPasswordResetRequest[]>([]);
  const [issuedResetCodes, setIssuedResetCodes] = useState<Record<string, { code: string; expiresAt: string }>>({});
  const [issuingResetKey, setIssuingResetKey] = useState<string | null>(null);

  // Admin Accepted Teachers & Granted Students Directory State
  const [directorySearch, setDirectorySearch] = useState('');
  const [directorySectionFilter, setDirectorySectionFilter] = useState<'both' | 'teachers' | 'students'>('both');

  // Admin Registration & Applications Centre State
  const [registrationCentre, setRegistrationCentre] = useState<AdminRegistrationCentreData | null>(null);
  const [regSubTab, setRegSubTab] = useState<RegistrationSubTab>('students');
  const [showDirectEnrollModal, setShowDirectEnrollModal] = useState(false);
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null);
  const [refreshingConsole, setRefreshingConsole] = useState(false);
  const [drawerPreviewDoc, setDrawerPreviewDoc] = useState<{
    entry: SubmittedDocumentEntry;
    objectUrl: string;
    contentType: string;
  } | null>(null);

  const isStaff = user?.role === 'admin' || user?.role === 'instructor';
  const isVerifiedAccess =
    isAdmin || (user?.role === 'instructor' && user?.teacherStatus === 'Verified' && !user?.isSuspended);

  const loadAll = async () => {
    setRefreshingConsole(true);
    try {
      const settled = await Promise.allSettled([
        api.getCourses(),
        api.getLiveSessions(),
        user?.role === 'admin'
          ? api.getAllAdmissions()
          : Promise.resolve({ admissions: [] as AdmissionRequest[] }),
        api.getAssignments(),
        user?.role === 'admin'
          ? api.getAdminOverview()
          : Promise.resolve({ students: [] as PublicUser[], stats: null }),
        api.getExamDates(),
        api.getRoutine(),
        api.getReminders(),
        api.getClassroomMediaStatus(),
        api.getVirtualClassrooms(),
        user?.role === 'admin' ? api.getAdminClassroomsMonitor() : Promise.resolve(null),
        user?.role === 'admin' ? api.getAdminStudents() : Promise.resolve({ students: [] as PublicUser[] }),
        user?.role === 'admin' ? api.getAdminPayments() : Promise.resolve({ payments: [] as PaymentTransaction[] }),
        user?.role === 'admin'
          ? api.getAdminTeacherApplications()
          : Promise.resolve({ applications: [] as TeacherApplication[], teachers: [] as PublicUser[] }),
        user?.role === 'admin'
          ? api.getAdminPasswordResets()
          : Promise.resolve({ requests: [] as PublicPasswordResetRequest[] }),
        user?.role === 'admin' ? api.getAdminRegistrationCentre() : Promise.resolve(null),
      ]);

      const unwrap = <T,>(idx: number): T | null => {
        const res = settled[idx];
        return res && res.status === 'fulfilled' ? (res.value as T) : null;
      };

      const cRes = unwrap<{ courses: Course[] }>(0);
      const lRes = unwrap<{ sessions: LiveSession[] }>(1);
      const aRes = unwrap<{ admissions: AdmissionRequest[] }>(2);
      const asgRes = unwrap<{ assignments: AssignmentSubmission[] }>(3);
      const ovRes = unwrap<{ students: PublicUser[]; stats: typeof stats | null }>(4);
      const exRes = unwrap<{ examDates: ExamDate[] }>(5);
      const rtnRes = unwrap<{ routineSlots: RoutineSlot[] }>(6);
      const remRes = unwrap<{ reminders: LessonReminder[] }>(7);
      const mStatRes = unwrap<{ status: ClassroomMediaStatus }>(8);
      const clsRes = unwrap<{ classrooms: VirtualClassroom[] }>(9);
      const monRes = unwrap<typeof classroomMonitor>(10);
      const stRes = unwrap<{ students: PublicUser[] }>(11);
      const payRes = unwrap<{ payments: PaymentTransaction[] }>(12);
      const tAppRes = unwrap<{ applications: TeacherApplication[]; teachers: PublicUser[] }>(13);
      const pwRes = unwrap<{ requests: PublicPasswordResetRequest[] }>(14);
      const regRes = unwrap<AdminRegistrationCentreData | null>(15);

      if (cRes) {
        const loadedCourses = Array.isArray(cRes.courses) ? cRes.courses : [];
        setCourses(loadedCourses);
        const staffScopedCourses =
          user?.role === 'instructor'
            ? loadedCourses.filter((c) =>
                isSubjectAssignedToTeacher(
                  user,
                  { courseId: c.id, subjectName: c.subjectName || c.subject, level: c.level },
                  loadedCourses
                )
              )
            : loadedCourses;
        if (staffScopedCourses.length > 0 && !targetCourseId) {
          setTargetCourseId(staffScopedCourses[0].id);
        }
      }
      if (lRes) setSessions(Array.isArray(lRes.sessions) ? lRes.sessions : []);
      if (asgRes) setAssignments(Array.isArray(asgRes.assignments) ? asgRes.assignments : []);
      if (exRes) setExamDates(Array.isArray(exRes.examDates) ? exRes.examDates : []);
      if (rtnRes) setRoutineSlots(Array.isArray(rtnRes.routineSlots) ? rtnRes.routineSlots : []);
      if (remRes) setReminders(Array.isArray(remRes.reminders) ? remRes.reminders : []);
      if (mStatRes?.status) setMediaStatus(mStatRes.status);
      if (clsRes) setVirtualClassrooms(Array.isArray(clsRes.classrooms) ? clsRes.classrooms : []);
      if (monRes) setClassroomMonitor(monRes);

      if (user?.role === 'admin') {
        if (regRes) {
          setRegistrationCentre(regRes);
        }
        const resolvedAdmissions = aRes?.admissions ?? regRes?.admissions;
        if (resolvedAdmissions) setAdmissions(resolvedAdmissions);

        const resolvedStudents = stRes?.students ?? regRes?.students;
        if (resolvedStudents) setStudentAccounts(resolvedStudents);

        const resolvedOverviewStudents = ovRes?.students ?? regRes?.students;
        if (resolvedOverviewStudents) setStudents(resolvedOverviewStudents);
        if (ovRes?.stats) setStats(ovRes.stats);

        const resolvedPayments = payRes?.payments ?? regRes?.payments;
        if (resolvedPayments) setAdminPayments(resolvedPayments);

        const resolvedTeacherApps = tAppRes?.applications ?? regRes?.teacherApplications;
        if (resolvedTeacherApps) setTeacherApplications(resolvedTeacherApps);

        const resolvedTeachers = tAppRes?.teachers ?? regRes?.teachers;
        if (resolvedTeachers) setTeacherDirectory(resolvedTeachers);

        if (pwRes) setPasswordResets(Array.isArray(pwRes.requests) ? pwRes.requests : []);

        const criticalFailure = settled[15]?.status === 'rejected' && settled[11]?.status === 'rejected';
        if (criticalFailure) {
          const reason = settled[15].status === 'rejected' ? settled[15].reason : null;
          setError(reason instanceof Error ? reason.message : 'Unable to refresh administration data.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load console data.');
    } finally {
      setRefreshingConsole(false);
    }
  };

  useEffect(() => {
    if (isVerifiedAccess) {
      const requestedTab = searchParams.get('tab') as ConsoleTab | null;
      const allowedTabs: ConsoleTab[] =
        user?.role === 'admin'
          ? [
              'registration_centre',
              'access',
              'directory',
              'teacher_apps',
              'classrooms',
              'courses',
              'live',
              'routine',
              'exams',
              'admissions',
              'grading',
            ]
          : ['courses', 'live', 'routine', 'grading'];
      if (requestedTab && allowedTabs.includes(requestedTab)) {
        setTab(requestedTab);
      } else if (user?.role === 'admin') {
        setTab('registration_centre');
      } else {
        setTab('courses');
      }
      loadAll();
    }
  }, [isVerifiedAccess, user?.role, searchParams]);

  useEffect(() => {
    if (!isVerifiedAccess) return;
    const timer = window.setInterval(async () => {
      try {
        const [remRes, clsRes, monRes, regRes] = await Promise.all([
          api.getReminders().catch(() => null),
          api.getVirtualClassrooms().catch(() => null),
          user?.role === 'admin' ? api.getAdminClassroomsMonitor().catch(() => null) : Promise.resolve(null),
          user?.role === 'admin' ? api.getAdminRegistrationCentre().catch(() => null) : Promise.resolve(null),
        ]);
        const nextReminders = Array.isArray(remRes?.reminders) ? remRes.reminders : null;
        const nextClassrooms = Array.isArray(clsRes?.classrooms) ? clsRes.classrooms : null;

        if (nextReminders && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          for (const rem of nextReminders) {
            if (rem.reminderStatus === 'delivered' && !notifiedReminderIdsRef.current.has(rem.id)) {
              notifiedReminderIdsRef.current.add(rem.id);
              const ageMs = rem.deliveredAt ? Date.now() - Date.parse(rem.deliveredAt) : 0;
              if (ageMs >= 0 && ageMs < 60_000) {
                new Notification(`B.H.G Virtual Classroom Reminder: ${rem.subject}`, {
                  body: `${rem.lessonTitle} — ${rem.scheduledTime}`,
                });
              }
            }
          }
        }
        if (nextReminders) setReminders(nextReminders);
        if (nextClassrooms) setVirtualClassrooms(nextClassrooms);
        if (monRes) setClassroomMonitor(monRes);
        if (regRes) {
          setRegistrationCentre(regRes);
          setStudentAccounts(regRes.students);
          setAdmissions(regRes.admissions);
          setAdminPayments(regRes.payments);
          setTeacherApplications(regRes.teacherApplications);
          setTeacherDirectory(regRes.teachers);
        }
      } catch {
        // silent background poll
      }
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [isVerifiedAccess, user?.role]);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
      }
    };
  }, []);

  if (authLoading) {
    return (
      <div className="pt-36 pb-24 px-6 min-h-[70vh] bg-brand-offwhite flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
            Verifying Administration Session...
          </p>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-5">
        <h1 className="font-serif text-4xl font-bold text-brand-navy">Faculty & Administration Console</h1>
        {sessionExpiredNotice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {sessionExpiredNotice}
          </div>
        )}
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          Sign in with a Verified Faculty Tutor account or Administrator Passcode to create courses, manage live virtual
          classes, grade assignments, and review admissions requests.
        </p>
        <Link
          to="/login?tab=admin&redirect=/admin"
          className="inline-block bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors"
        >
          Sign In as Administrator / Faculty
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
                'Your verified teacher privileges are currently suspended by B.H.G Administration.'
              : teacherStatus === 'Rejected'
                ? 'Your teacher application was not approved. Restricted BHG teaching tools remain disabled for this account.'
                : 'Your teacher account status is Pending Verification. Restricted teaching tools (lesson publishing, virtual classroom scheduling, uploads, and class management) remain locked until B.H.G Administration verifies your application.'}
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

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      const res = await api.createCourse({
        title: courseTitle,
        subtitle: courseSubtitle,
        subject: courseSubject,
        level: courseLevel,
        category: courseCategory,
        shsProgramme:
          courseLevel === 'SHS / WASSCE' && courseCategory === 'elective' ? courseShsProgramme : undefined,
        durationWeeks: courseWeeks,
        coverKey: courseSubject.toLowerCase().includes('science') ? 'science' : 'math',
        initialLessonTitle: firstLessonTitle,
        initialLessonSummary: courseSubtitle,
        initialLessonContent: firstLessonContent,
      });
      setCourses((prev) => [res.course, ...prev]);
      setCourseTitle('');
      setCourseSubject('');
      setCourseSubtitle('');
      setFirstLessonTitle('');
      setFirstLessonContent('');
      setNotice(`Course "${res.course.title}" published to the online catalog.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create course.');
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCourse = courses.find((c) => c.id === targetCourseId);
    const targetModule = targetCourse?.modules[0];
    if (!targetCourse || !targetModule) return;

    setNotice('');
    setError('');
    try {
      const res = await api.addLesson(targetCourse.id, targetModule.id, {
        title: lessonTitle,
        type: lessonType,
        durationMinutes: 25,
        summary: lessonSummary,
        content: lessonContent,
        assignmentPrompt: lessonType === 'assignment' ? lessonContent : undefined,
      });
      setCourses((prev) => prev.map((c) => (c.id === res.course.id ? res.course : c)));
      setLessonTitle('');
      setLessonSummary('');
      setLessonContent('');
      setNotice(`Added "${res.lesson.title}" to ${targetCourse.title}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add lesson.');
    }
  };

  const handleCreateLiveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      const res = await api.createLiveSession({
        title: liveTitle,
        subject: liveSubject,
        level: liveLevel,
        scheduledDate: liveDate,
        scheduledTime: liveTime,
        durationMinutes: 60,
        status: 'scheduled',
        description: liveDesc,
      });
      setSessions((prev) => [res.session, ...prev]);
      setLiveTitle('');
      setLiveSubject('');
      setLiveDesc('');
      setNotice(`Scheduled live session "${res.session.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule session.');
    }
  };

  const handleSessionStatus = async (sessionId: string, status: 'live' | 'scheduled' | 'recorded') => {
    try {
      const res = await api.updateLiveSessionStatus(sessionId, status);
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? res.session : s)));
      setNotice(`Session updated to ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update session.');
    }
  };

  const handleCreateRoutineSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      const res = await api.createRoutineSlot({
        day: routineDay,
        timeSlot: routineTimeSlot,
        track: routineTrack,
        subject: routineSubject,
        activityType: routineActivityType,
        title: routineTitle,
        lmsPath: routineLmsPath,
        instructorName: user?.name,
      });
      setRoutineSlots((prev) => [...prev, res.routineSlot]);
      setRoutineTitle('');
      setNotice(`Added "${res.routineSlot.title}" to the ${res.routineSlot.track} Weekly LMS Routine.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add routine slot.');
    }
  };

  const handleDeleteRoutineSlot = async (slotId: string) => {
    setNotice('');
    setError('');
    try {
      await api.deleteRoutineSlot(slotId);
      setRoutineSlots((prev) => prev.filter((s) => s.id !== slotId));
      setNotice('Routine slot removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove routine slot.');
    }
  };

  const handleAdmissionStatus = async (admissionId: string, status: AdmissionStatus) => {
    try {
      const res = await api.updateAdmission(admissionId, status);
      setAdmissions((prev) => prev.map((a) => (a.id === admissionId ? res.admission : a)));
      setNotice(`Application ${res.admission.referenceCode} updated to ${status.replace('_', ' ')}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update application.');
    }
  };

  const handleGradeAssignment = async (assignmentId: string) => {
    const draft = gradeDrafts[assignmentId];
    const score = Number(draft?.grade ?? 85);
    const feedback = draft?.feedback || 'Well structured working.';
    try {
      const res = await api.gradeAssignment(assignmentId, score, feedback);
      setAssignments((prev) => prev.map((a) => (a.id === assignmentId ? res.assignment : a)));
      setNotice(`Graded submission for ${res.assignment.userName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save grade.');
    }
  };

  const handleCreateExamDate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      const res = await api.createExamDate({
        title: examTitle,
        track: examTrack,
        examDate: examDateInput,
        notes: examNotes,
      });
      setExamDates((prev) =>
        [...prev, res.examDate].sort((a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime())
      );
      setExamTitle('');
      setExamNotes('');
      setNotice(`Published exam countdown for "${res.examDate.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create exam date.');
    }
  };

  const handleUpdateExamDate = async (examId: string) => {
    const nextIso = examDateEdits[examId];
    if (!nextIso) return;
    setNotice('');
    setError('');
    try {
      const res = await api.updateExamDate(examId, { examDate: nextIso });
      setExamDates((prev) =>
        prev
          .map((item) => (item.id === examId ? res.examDate : item))
          .sort((a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime())
      );
      setNotice(`Updated date for "${res.examDate.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update exam date.');
    }
  };

  const handleDeleteExamDate = async (examId: string) => {
    setNotice('');
    setError('');
    try {
      await api.deleteExamDate(examId);
      setExamDates((prev) => prev.filter((item) => item.id !== examId));
      setNotice('Exam date removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete exam date.');
    }
  };

  const handleToggleStudentSubjectAccess = async (
    student: PublicUser,
    course: Course,
    action: 'grant' | 'revoke'
  ) => {
    const key = `${student.id}:${course.id}`;
    const existing = student.subjectAccess?.[course.id];
    const draft = accessDrafts[key];
    setNotice('');
    setError('');
    try {
      const res = await api.updateStudentSubjectAccess(student.id, {
        courseId: course.id,
        action,
        paymentReference: draft?.paymentReference ?? existing?.paymentReference,
        amountGhs: draft?.amountGhs ?? existing?.amountGhs,
        note: draft?.note ?? existing?.note,
      });
      setStudentAccounts((prev) => prev.map((s) => (s.id === student.id ? res.student : s)));
      setStudents((prev) => prev.map((s) => (s.id === student.id ? res.student : s)));
      setNotice(
        action === 'grant'
          ? `Granted ${student.name} paid access to "${course.title}".`
          : `Revoked ${student.name}'s access to "${course.title}".`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update student subject access.');
    }
  };

  const handleApprovePackagePayment = async (payment: PaymentTransaction) => {
    const selectedIds = paymentCourseOverrides[payment.id] ?? payment.courseIds;
    setNotice('');
    setError('');
    try {
      const res = await api.approveAdminPayment(payment.id, { courseIds: selectedIds });
      setAdminPayments((prev) => prev.map((p) => (p.id === payment.id ? res.payment : p)));
      setStudentAccounts((prev) => prev.map((s) => (s.id === res.student.id ? res.student : s)));
      setStudents((prev) => prev.map((s) => (s.id === res.student.id ? res.student : s)));
      setNotice(
        `Verified ${payment.transactionRef} (${payment.packageName}) and granted ${res.student.name} access to ${res.payment.courseIds.length} subjects.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve payment.');
    }
  };

  const handleRejectPackagePayment = async (payment: PaymentTransaction) => {
    setNotice('');
    setError('');
    try {
      const res = await api.rejectAdminPayment(payment.id);
      setAdminPayments((prev) => prev.map((p) => (p.id === payment.id ? res.payment : p)));
      await loadAll();
      setNotice(`Declined payment ${payment.transactionRef}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to decline payment.');
    }
  };

  const executeAiCommandText = async (commandText: string) => {
    const trimmed = commandText.trim();
    if (!trimmed) return;
    setAiCommand(trimmed);
    setNotice('');
    setError('');
    setAiLoading(true);
    try {
      const res = await api.runAdminAiClassroomCommand({
        command: trimmed,
        courseId: aiFilterCourseId || undefined,
      });
      const updatedLessons = Array.isArray(res?.updatedLessons) ? res.updatedLessons : [];
      const newReminders = Array.isArray(res?.reminders) ? res.reminders : [];
      const notifiedCount = typeof res?.recipientsNotified === 'number' ? res.recipientsNotified : 0;
      setAiResult({
        summary: res?.summary || 'AI Virtual Classroom schedule run completed.',
        updatedLessons,
        recipientsNotified: notifiedCount,
      });
      if (newReminders.length > 0) {
        setReminders((prev) => [...newReminders, ...(Array.isArray(prev) ? prev : [])]);
      }
      setNotice(
        `AI created ${updatedLessons.length} B.H.G Virtual Classroom(s) from the timetable/courses and dispatched reminders to ${notifiedCount} registered account(s).`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute AI Classroom command.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleRunAiClassroomCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeAiCommandText(aiCommand);
  };

  const handleTriggerTimetableDay = async (dayLabel: 'Today' | RoutineDay) => {
    const prompt =
      dayLabel === 'Today'
        ? "Create B.H.G Virtual Classrooms and send reminders to teachers and enrolled students for all subjects on today's weekly timetable."
        : `Create B.H.G Virtual Classrooms and send reminders to assigned teachers and enrolled students for all subjects scheduled on ${dayLabel} in the weekly timetable.`;
    await executeAiCommandText(prompt);
  };

  const stopMicResources = () => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsRecordingVoice(false);
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        if (commaIdx === -1) {
          reject(new Error('Failed to encode recorded audio.'));
          return;
        }
        resolve(result.slice(commaIdx + 1));
      };
      reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
      reader.readAsDataURL(blob);
    });

  const handleStopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopMicResources();
    }
  };

  const handleStartVoiceRecording = async () => {
    setError('');
    setNotice('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser. Please type your command instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      setRecordingSeconds(0);
      setIsRecordingVoice(true);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopMicResources();
        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (audioBlob.size < 256) {
          setError('Recording was too short. Please click Speak Command and speak your instruction clearly.');
          return;
        }

        setVoiceTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(audioBlob);
          const res = await api.runAdminAiClassroomVoice({
            audioBase64,
            mimeType,
            courseId: aiFilterCourseId || undefined,
            autoExecute: voiceAutoRun,
          });
          setAiCommand(res?.transcript || '');
          const voiceLessons = Array.isArray(res?.updatedLessons) ? res.updatedLessons : [];
          const voiceReminders = Array.isArray(res?.reminders) ? res.reminders : [];
          const voiceNotified = typeof res?.recipientsNotified === 'number' ? res.recipientsNotified : 0;
          if (res?.executed) {
            setAiResult({
              summary: res.summary || 'B.H.G Virtual Classrooms created from voice command.',
              updatedLessons: voiceLessons,
              recipientsNotified: voiceNotified,
            });
            if (voiceReminders.length > 0) {
              setReminders((prev) => [...voiceReminders, ...(Array.isArray(prev) ? prev : [])]);
            }
            setNotice(
              `Voice command heard: "${res.transcript}" — Created ${voiceLessons.length} Virtual Classroom(s) and notified ${voiceNotified} account(s).`
            );
            await loadAll();
          } else {
            setNotice(`Voice command transcribed: "${res?.transcript || ''}". Review and click Run AI Command when ready.`);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to process voice command.');
        } finally {
          setVoiceTranscribing(false);
        }
      };

      recorder.start();
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev + 1 >= 45) {
            handleStopVoiceRecording();
            return 45;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      stopMicResources();
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was denied. Please allow microphone permission in your browser to use voice commands.'
          : err instanceof Error
            ? err.message
            : 'Unable to access microphone.';
      setError(message);
    }
  };

  const handleSpeakSummary = async (summaryText: string) => {
    setError('');
    setSpeakingSummary(true);
    try {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
      }
      const res = await api.speakAdminAiSummary(summaryText);
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      activeAudioRef.current = audio;
      audio.onended = () => setSpeakingSummary(false);
      audio.onerror = () => setSpeakingSummary(false);
      await audio.play();
    } catch (err) {
      setSpeakingSummary(false);
      setError(err instanceof Error ? err.message : 'Unable to play spoken summary.');
    }
  };

  const handleMarkReminderRead = async (reminderId: string) => {
    try {
      const res = await api.markReminderRead(reminderId);
      setReminders((prev) => prev.map((r) => (r.id === reminderId ? res.reminder : r)));
    } catch {
      // ignore non-critical mark read error
    }
  };

  const handleDeleteReminder = async (reminderId: string) => {
    setNotice('');
    setError('');
    try {
      await api.deleteReminder(reminderId);
      setReminders((prev) => prev.filter((r) => r.id !== reminderId));
      setNotice('Reminder removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove reminder.');
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      setError('Clipboard permission unavailable in browser.');
    }
  };

  const organizedSubjectOptions = getOrganizedSubjects({
    courses,
    level: scheduleLevel,
    category: scheduleCategory,
    programme: scheduleLevel === 'SHS / WASSCE' && scheduleCategory === 'shs_elective' ? scheduleProgramme : undefined,
    businessOption:
      scheduleLevel === 'SHS / WASSCE' &&
      scheduleCategory === 'shs_elective' &&
      scheduleProgramme === 'Business Programme'
        ? scheduleBusinessOption
        : undefined,
  });

  const selectedSubjectOption = organizedSubjectOptions.find((o) => o.subjectName === scheduleSubjectName);

  const handleSelectScheduleLevel = (nextLevel: LevelTrack) => {
    setScheduleLevel(nextLevel);
    setScheduleClass(LEVEL_META[nextLevel].classes[0]);
    if (nextLevel === 'Upper Primary') {
      setScheduleCategory('upper_primary_all');
    } else if (nextLevel === 'JHS / BECE') {
      setScheduleCategory('jhs_core');
    } else {
      setScheduleCategory('shs_core');
    }
    setScheduleProgramme('General Science Programme');
    setScheduleBusinessOption('All Business Subjects');
    setScheduleSubjectName('');
    setScheduleCourseId('');
  };

  const handleSelectScheduleCategory = (nextCat: AcademicCategoryKey) => {
    setScheduleCategory(nextCat);
    setScheduleSubjectName('');
    setScheduleCourseId('');
  };

  const handleSelectScheduleProgramme = (nextProg: ShsProgrammeKey) => {
    setScheduleProgramme(nextProg);
    if (nextProg !== 'Business Programme') {
      setScheduleBusinessOption('All Business Subjects');
    }
    setScheduleSubjectName('');
    setScheduleCourseId('');
  };

  const handleSelectScheduleBusinessOption = (nextOpt: BusinessOptionKey) => {
    setScheduleBusinessOption(nextOpt);
    setScheduleSubjectName('');
    setScheduleCourseId('');
  };

  const handleSelectOrganizedSubject = (subjectName: string) => {
    setScheduleSubjectName(subjectName);
    const match = organizedSubjectOptions.find((o) => o.subjectName === subjectName);
    setScheduleCourseId(match ? match.linkedCourseId : '');
  };

  const resetScheduleForm = () => {
    setEditingClassroomId(null);
    setScheduleLevel('Upper Primary');
    setScheduleClass(LEVEL_META['Upper Primary'].classes[0]);
    setScheduleCategory('upper_primary_all');
    setScheduleProgramme('General Science Programme');
    setScheduleBusinessOption('All Business Subjects');
    setScheduleSubjectName('');
    setScheduleCourseId('');
    setScheduleTopic('');
    setScheduleDate(getTodayGhanaDate());
    setScheduleTime('16:30');
    setScheduleDuration(60);
    setScheduleReminderLead(15);
    setScheduleAllowAudioOnly(true);
  };

  const handleOpenNewScheduleForm = () => {
    resetScheduleForm();
    setShowScheduleForm(true);
    setError('');
    setNotice('');
  };

  const handleOpenEditScheduleForm = (cls: VirtualClassroom) => {
    const inferredCat = inferCategoryKeyForMeeting({ level: cls.level, category: cls.category });
    const inferredProg = inferProgrammeKey(cls.programme);
    const inferredBizOpt: BusinessOptionKey =
      cls.businessOption === 'Accounting Option' || cls.businessOption === 'Secretarial Option'
        ? cls.businessOption
        : 'All Business Subjects';
    setEditingClassroomId(cls.id);
    setScheduleLevel(cls.level);
    setScheduleClass(cls.className || LEVEL_META[cls.level].classes[0]);
    setScheduleCategory(inferredCat);
    setScheduleProgramme(inferredProg);
    setScheduleBusinessOption(inferredBizOpt);
    setScheduleSubjectName(cls.subjectName);
    setScheduleCourseId(cls.courseId);
    setScheduleTopic(cls.topic);
    setScheduleDate(cls.date);
    setScheduleTime(cls.time);
    setScheduleDuration(cls.durationMinutes);
    setScheduleReminderLead(cls.reminderLeadMinutes);
    setScheduleAllowAudioOnly(cls.allowAudioOnly);
    setShowScheduleForm(true);
    setError('');
    setNotice('');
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
        setNotice('Desktop alerts enabled. Scheduled B.H.G Virtual Classroom reminders will alert your browser when due.');
      }
    } catch {
      setError('Unable to enable browser notifications.');
    }
  };

  const handleSubmitVirtualClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!scheduleCourseId || !scheduleSubjectName) {
      setError('Please select an Educational Level, Class, Category/Programme, and Subject first.');
      return;
    }

    const categoryLabel =
      scheduleLevel === 'Upper Primary'
        ? 'Upper Primary Subjects'
        : scheduleLevel === 'JHS / BECE'
          ? scheduleCategory === 'jhs_core'
            ? 'JHS Core Subjects'
            : 'JHS Other Subjects'
          : scheduleCategory === 'shs_core'
            ? 'WASSCE Core Subjects'
            : 'WASSCE Elective Subjects';
    const programmeLabel =
      scheduleLevel === 'SHS / WASSCE' && scheduleCategory === 'shs_elective' ? scheduleProgramme : undefined;
    const businessOptLabel =
      programmeLabel === 'Business Programme'
        ? scheduleBusinessOption !== 'All Business Subjects'
          ? scheduleBusinessOption
          : selectedSubjectOption?.businessOption && selectedSubjectOption.businessOption !== 'Core Business'
            ? selectedSubjectOption.businessOption
            : undefined
        : undefined;

    setScheduleSubmitting(true);
    try {
      if (editingClassroomId) {
        const res = await api.updateVirtualClassroom(editingClassroomId, {
          courseId: scheduleCourseId,
          subjectName: scheduleSubjectName,
          className: scheduleClass,
          category: categoryLabel,
          programme: programmeLabel,
          businessOption: businessOptLabel,
          topic: scheduleTopic,
          date: scheduleDate,
          time: scheduleTime,
          durationMinutes: scheduleDuration,
          reminderLeadMinutes: scheduleReminderLead,
          allowAudioOnly: scheduleAllowAudioOnly,
        });
        setVirtualClassrooms((prev) =>
          prev
            .map((c) => (c.id === res.classroom.id ? res.classroom : c))
            .sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime())
        );
        if (res.reminder) {
          setReminders((prev) => prev.map((r) => (r.id === res.reminder!.id ? res.reminder! : r)));
        }
        setNotice(
          `Updated B.H.G Virtual Classroom "${res.classroom.topic}" (${formatGhanaDateTime(res.classroom.startTimeIso)}).`
        );
      } else {
        const res = await api.createVirtualClassroom({
          courseId: scheduleCourseId,
          subjectName: scheduleSubjectName,
          className: scheduleClass,
          category: categoryLabel,
          programme: programmeLabel,
          businessOption: businessOptLabel,
          topic: scheduleTopic,
          date: scheduleDate,
          time: scheduleTime,
          durationMinutes: scheduleDuration,
          reminderLeadMinutes: scheduleReminderLead,
          allowAudioOnly: scheduleAllowAudioOnly,
        });
        setVirtualClassrooms((prev) =>
          [...prev, res.classroom].sort(
            (a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime()
          )
        );
        if (res.reminder) {
          setReminders((prev) => [res.reminder, ...(Array.isArray(prev) ? prev : [])]);
        }
        setNotice(
          res.storageDurable === false
            ? `Created B.H.G Virtual Classroom "${res.classroom.topic}", but durable cloud storage (Upstash Redis) is not configured in this environment so records may reset on server restart.`
            : `Created B.H.G Virtual Classroom "${res.classroom.topic}" for ${res.classroom.subjectName} (${res.classroom.className || res.classroom.level}) — ${formatGhanaDateTime(res.classroom.startTimeIso)}. Reminder set: ${formatReminderLeadLabel(res.classroom.reminderLeadMinutes)}.`
        );
      }
      setShowScheduleForm(false);
      resetScheduleForm();
      if (isAdmin) {
        api.getAdminClassroomsMonitor().then(setClassroomMonitor).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save B.H.G Virtual Classroom.');
    } finally {
      setScheduleSubmitting(false);
    }
  };

  const handleToggleClassroomLive = async (cls: VirtualClassroom) => {
    setError('');
    setNotice('');
    setTogglingClassroomId(cls.id);
    try {
      const res =
        cls.status === 'live'
          ? await api.endVirtualClassroom(cls.id)
          : await api.startVirtualClassroom(cls.id);
      setVirtualClassrooms((prev) => prev.map((c) => (c.id === res.classroom.id ? res.classroom : c)));
      setNotice(
        res.classroom.status === 'live'
          ? `Started live classroom "${res.classroom.topic}".`
          : `Ended live classroom "${res.classroom.topic}".`
      );
      if (isAdmin) {
        api.getAdminClassroomsMonitor().then(setClassroomMonitor).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update classroom status.');
    } finally {
      setTogglingClassroomId(null);
    }
  };

  const handleSendClassroomReminderNow = async (classroomId: string) => {
    setError('');
    setNotice('');
    setSendingClassroomReminderId(classroomId);
    try {
      const res = await api.sendClassroomReminderNow(classroomId);
      setVirtualClassrooms((prev) => prev.map((c) => (c.id === res.classroom.id ? res.classroom : c)));
      setReminders((prev) => {
        const exists = prev.some((r) => r.id === res.reminder.id);
        return exists ? prev.map((r) => (r.id === res.reminder.id ? res.reminder : r)) : [res.reminder, ...prev];
      });
      setNotice(`Reminder dispatched to ${res.studentsNotified} eligible student(s) for ${res.classroom.subjectName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send classroom reminder.');
    } finally {
      setSendingClassroomReminderId(null);
    }
  };

  const handleDeleteVirtualClassroom = async (classroomId: string) => {
    setError('');
    setNotice('');
    setDeletingClassroomId(classroomId);
    try {
      await api.deleteVirtualClassroom(classroomId);
      setVirtualClassrooms((prev) => prev.filter((c) => c.id !== classroomId));
      setReminders((prev) => prev.filter((r) => r.classroomId !== classroomId));
      setConfirmDeleteClassroomId(null);
      if (editingClassroomId === classroomId) {
        setShowScheduleForm(false);
        resetScheduleForm();
      }
      setNotice('Scheduled B.H.G Virtual Classroom deleted.');
      if (isAdmin) {
        api.getAdminClassroomsMonitor().then(setClassroomMonitor).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete virtual classroom.');
    } finally {
      setDeletingClassroomId(null);
    }
  };

  const filteredStudentAccounts = studentAccounts.filter((st) => {
    const matchesSearch =
      !studentSearch.trim() ||
      st.name.toLowerCase().includes(studentSearch.toLowerCase()) ||
      st.email.toLowerCase().includes(studentSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (accessFilter === 'pending') {
      const records = Object.values(st.subjectAccess || {}) as PaymentAccessRecord[];
      return records.some((r) => r.status === 'pending');
    }
    return true;
  });

  return (
    <div className="pt-26 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-brand-navy/10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
              {user.role.toUpperCase()} · {user.name}
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              B.H.G Faculty & Administration Studio
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setShowDirectEnrollModal(true)}
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add Student Manually
                </button>
                <button
                  type="button"
                  onClick={() => setShowSecurityModal(true)}
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy bg-white px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy"
                >
                  <KeyRound className="w-3.5 h-3.5 text-brand-gold" /> Admin Security
                </button>
                <button
                  type="button"
                  disabled={refreshingConsole}
                  onClick={() => loadAll()}
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy bg-white px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingConsole ? 'animate-spin' : ''}`} />
                  {refreshingConsole ? 'Syncing...' : 'Refresh Data'}
                </button>
              </>
            )}
            {!isAdmin && (
              <Link
                to="/teacher"
                className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
              >
                <GraduationCap className="w-3.5 h-3.5" /> Teacher Studio
              </Link>
            )}
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>

        {/* Summary Stats, Persistent Admin Notifications & Recent Registrations */}
        {isAdmin && registrationCentre ? (
          <AdminSummaryAndNotifications
            summary={registrationCentre.summary}
            notifications={registrationCentre.notifications}
            recentRegistrations={registrationCentre.recentRegistrations}
            auditLogs={registrationCentre.auditLogs}
            onNavigateSubTab={(subTab) => {
              setTab('registration_centre');
              setRegSubTab(subTab);
            }}
            onNavigateConsoleTab={(targetTab) => setTab(targetTab)}
            onInspectRecent={(item: RecentRegistrationItem) => {
              if (item.kind === 'student_account') {
                setActiveStudentId(item.targetId);
              } else if (item.kind === 'teacher_application') {
                setTab('registration_centre');
                setRegSubTab('teachers');
              } else if (item.kind === 'package_request') {
                setTab('access');
              } else {
                setTab('registration_centre');
                setRegSubTab('students');
              }
            }}
            onMarkNotificationRead={async (notifId) => {
              await api.markAdminNotificationRead(notifId);
              await loadAll();
            }}
            onMarkAllNotificationsRead={async () => {
              await api.markAllAdminNotificationsRead();
              await loadAll();
            }}
          />
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {(isAdmin
              ? [
                  { label: 'Active Courses', value: courses.length },
                  { label: 'Registered Accounts', value: stats.totalUsers },
                  { label: 'Pending Admissions', value: admissions.filter((a) => a.status === 'pending_review').length },
                  { label: 'Virtual Classrooms', value: virtualClassrooms.length },
                ]
              : [
                  { label: 'Assigned Courses', value: courses.length },
                  { label: 'Scheduled Classrooms', value: virtualClassrooms.length },
                  { label: 'Live Sessions', value: sessions.length },
                  { label: 'Assignments to Grade', value: assignments.filter((a) => a.status === 'submitted').length },
                ]
            ).map((s) => (
              <div key={s.label} className="bg-white rounded-xl border border-brand-navy/10 p-5">
                <p className="text-xs text-brand-navy/60 font-medium">{s.label}</p>
                <p className="font-serif text-3xl font-bold text-brand-navy mt-1 tabular-nums">{s.value}</p>
              </div>
            ))}
          </div>
        )}

        {notice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {notice}
          </div>
        )}
        {error && <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

        {/* Teacher Timetable Virtual Classes & Lesson Reminders Banner */}
        {!isAdmin && (reminders.length > 0 || routineSlots.some((s) => Boolean(s.classroomJoinPath))) && (
          <div className="bg-white rounded-xl border border-brand-gold/40 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-brand-gold" />
                <div>
                  <h2 className="font-serif text-lg font-bold text-brand-navy">
                    Scheduled B.H.G Virtual Classrooms &amp; Reminders
                  </h2>
                  <p className="text-xs text-brand-navy/65">
                    Virtual classroom rooms, times, and reminders scheduled for your teaching subjects.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-brand-gold tabular-nums">
                {reminders.filter((r) => !r.readByUserIds.includes(user.id)).length} Unread
              </span>
            </div>

            {routineSlots.some((s) => Boolean(s.classroomJoinPath)) && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                  Timetable Virtual Classrooms Ready to Launch
                </p>
                <div className="grid md:grid-cols-3 gap-3">
                  {routineSlots
                    .filter((s) => Boolean(s.classroomJoinPath))
                    .map((slot) => (
                      <div
                        key={slot.id}
                        className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/15 space-y-2"
                      >
                        <p className="text-[11px] font-semibold text-brand-gold">
                          {slot.day} · {slot.timeSlot} · {slot.track}
                        </p>
                        <p className="font-semibold text-xs text-brand-navy">{slot.subject}</p>
                        <p className="text-xs text-brand-navy/70 line-clamp-2">{slot.title}</p>
                        <Link
                          to={slot.classroomJoinPath || '/classroom'}
                          className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <Video className="w-3 h-3" /> Enter Virtual Classroom
                        </Link>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {reminders.length > 0 && (
              <div className="grid md:grid-cols-2 gap-4">
                {reminders.slice(0, 6).map((rem) => {
                  const isRead = rem.readByUserIds.includes(user.id);
                  const roomHref =
                    rem.classroomJoinPath ||
                    (rem.classroomId ? `/classroom?room=${encodeURIComponent(rem.classroomId)}` : '/classroom');
                  const fullRoomUrl = `${window.location.origin}${roomHref}`;
                  return (
                    <div
                      key={rem.id}
                      className={`p-4 rounded-xl border space-y-2.5 ${
                        isRead ? 'border-brand-navy/10 bg-brand-offwhite/60' : 'border-brand-gold bg-brand-offwhite'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                            {rem.routineDay ? `${rem.routineDay} Timetable · ` : ''}
                            {rem.level}
                            {rem.className ? ` · ${rem.className}` : ''}
                            {rem.programme ? ` · ${rem.programme}` : rem.category ? ` · ${rem.category}` : ''} ·{' '}
                            {rem.subject}
                          </p>
                          <p className="font-semibold text-sm text-brand-navy">{rem.lessonTitle}</p>
                          <p className="text-xs text-brand-navy/60">{rem.courseTitle}</p>
                        </div>
                        {!isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkReminderRead(rem.id)}
                            className="text-[11px] font-semibold text-brand-navy hover:text-brand-gold underline shrink-0"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-brand-navy/80 leading-relaxed">{rem.teacherReminderMessage}</p>
                      <div className="text-xs font-mono text-brand-navy/70 tabular-nums space-y-0.5">
                        <p>Time: {rem.scheduledTime}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <Link
                          to={roomHref}
                          className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <Video className="w-3.5 h-3.5" /> Enter Virtual Classroom
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleCopyText(rem.id, fullRoomUrl)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === rem.id ? 'Copied!' : 'Copy Link'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Console Tabs */}
        <div className="inline-flex flex-wrap gap-1 p-1 bg-white border border-brand-navy/10 rounded-xl">
          <Link
            to="/meetings"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-brand-navy hover:bg-brand-gold transition-colors whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5" /> Group Calls &amp; Meetings
          </Link>
          {!isAdmin && (
            <Link
              to="/teacher/schedule"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy bg-brand-gold/15 hover:bg-brand-navy hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Video className="w-3.5 h-3.5" /> Schedule &amp; Reminders
            </Link>
          )}
          {(
            [
              ...(isAdmin
                ? [
                    {
                      id: 'registration_centre',
                      label: `Registration & Applications${
                        registrationCentre?.summary.unreadNotificationsCount
                          ? ` (${registrationCentre.summary.unreadNotificationsCount})`
                          : ''
                      }`,
                      icon: Users,
                    } as const,
                  ]
                : []),
              ...(isAdmin ? [{ id: 'access', label: 'Student Subject Access', icon: ShieldCheck } as const] : []),
              ...(isAdmin
                ? [{ id: 'directory', label: 'Accepted Teachers & Granted Students', icon: Award } as const]
                : []),
              ...(isAdmin
                ? [
                    {
                      id: 'teacher_apps',
                      label: `Teacher Applications (${teacherApplications.filter((a) => a.status === 'Pending Verification').length})`,
                      icon: UserCheck,
                    } as const,
                  ]
                : []),
              ...(isAdmin ? [{ id: 'classrooms', label: 'Virtual Classrooms & Monitor', icon: Video } as const] : []),
              { id: 'courses', label: 'Courses & Lessons', icon: BookOpen },
              { id: 'live', label: 'Live Classes', icon: Video },
              { id: 'routine', label: 'Weekly LMS Routine', icon: Calendar },
              ...(isAdmin ? [{ id: 'exams', label: 'Exam Dates', icon: Calendar } as const] : []),
              ...(isAdmin ? [{ id: 'admissions', label: 'Admissions Queue', icon: GraduationCap } as const] : []),
              { id: 'grading', label: isAdmin ? 'Grading & Accounts' : 'Grading', icon: ClipboardCheck },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id ? 'bg-brand-navy text-white' : 'text-brand-navy/70 hover:text-brand-navy'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          ))}
        </div>

        {tab === 'registration_centre' && isAdmin && registrationCentre && (
          <RegistrationCentrePanel
            data={registrationCentre}
            courses={courses}
            activeSubTab={regSubTab}
            onChangeSubTab={setRegSubTab}
            onOpenDirectEnroll={() => setShowDirectEnrollModal(true)}
            onOpenStudentProfile={(studentId) => setActiveStudentId(studentId)}
            onRefresh={loadAll}
            onNotice={(msg) => setNotice(msg)}
            onError={(msg) => setError(msg)}
          />
        )}

        {tab === 'teacher_apps' && isAdmin && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
                    Administrator Faculty Governance
                  </p>
                  <h2 className="font-serif text-2xl font-bold text-brand-navy">
                    Teacher Applications &amp; Verification
                  </h2>
                  <p className="text-xs text-brand-navy/65 mt-1">
                    Review teacher applications, inspect supporting documents, request clarifications, approve or reject
                    applicants, connect assigned subjects, and suspend verified teachers when necessary.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${teacherApplications.length})` },
                      {
                        id: 'Pending Verification',
                        label: `Pending (${teacherApplications.filter((a) => a.status === 'Pending Verification').length})`,
                      },
                      {
                        id: 'Verified',
                        label: `Verified (${teacherApplications.filter((a) => a.status === 'Verified').length})`,
                      },
                      {
                        id: 'Rejected',
                        label: `Rejected (${teacherApplications.filter((a) => a.status === 'Rejected').length})`,
                      },
                      {
                        id: 'suspended',
                        label: `Suspended (${teacherDirectory.filter((t) => t.isSuspended).length})`,
                      },
                    ] as const
                  ).map((flt) => (
                    <button
                      key={flt.id}
                      type="button"
                      onClick={() => setAppFilter(flt.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${
                        appFilter === flt.id
                          ? 'bg-brand-navy border-brand-navy text-white'
                          : 'bg-brand-offwhite border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                      }`}
                    >
                      {flt.label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const teacherById = new Map<string, PublicUser>(
                  teacherDirectory.map((t): [string, PublicUser] => [t.id, t])
                );
                const filteredApps = teacherApplications.filter((app) => {
                  const linkedTeacher = teacherById.get(app.userId);
                  if (appFilter === 'suspended') {
                    return Boolean(linkedTeacher?.isSuspended);
                  }
                  if (appFilter === 'all') return true;
                  return app.status === appFilter;
                });

                if (filteredApps.length === 0) {
                  return (
                    <p className="text-sm text-brand-navy/65 py-6">
                      No teacher applications match this filter yet. Applicants can apply via &ldquo;Become a Teacher on
                      BHG&rdquo;.
                    </p>
                  );
                }

                const groupedCatalogAll = groupTeacherSubjectsByLevelAndCategory(getAllCatalogSubjects(courses));

                return (
                  <div className="space-y-5">
                    {filteredApps.map((app) => {
                      const linkedTeacher = teacherById.get(app.userId);
                      const isSuspended = Boolean(linkedTeacher?.isSuspended);
                      const draftNote = appAdminNotes[app.id] ?? app.adminNote ?? '';
                      const draftInfoReq = appInfoRequestDrafts[app.id] ?? '';
                      const draftSuspensionReason = suspensionReasons[app.userId] ?? '';
                      const isEditingAppSubjects = editingAppSubjectsId === app.id;
                      const subjectList = appSubjectEdits[app.id] ?? app.subjectsTaught;
                      const busy = reviewingAppId === app.id;

                      const runAppAction = async (
                        action: 'verify_documents' | 'request_info' | 'approve' | 'reject',
                        extra?: { documentsVerified?: boolean }
                      ) => {
                        setError('');
                        setNotice('');
                        setReviewingAppId(app.id);
                        try {
                          const res = await api.reviewTeacherApplication(app.id, {
                            action,
                            documentsVerified: extra?.documentsVerified,
                            adminNote: draftNote,
                            infoRequestedNote: action === 'request_info' ? draftInfoReq : undefined,
                            assignedSubjects: action === 'approve' ? subjectList : undefined,
                          });
                          setTeacherApplications((prev) =>
                            prev.map((item) => (item.id === res.application.id ? res.application : item))
                          );
                          setTeacherDirectory((prev) => {
                            const exists = prev.some((t) => t.id === res.teacher.id);
                            return exists
                              ? prev.map((t) => (t.id === res.teacher.id ? res.teacher : t))
                              : [res.teacher, ...prev];
                          });
                          if (action === 'request_info') {
                            setShowInfoRequestFor(null);
                            setNotice(`Requested additional information from ${res.application.fullName}.`);
                          } else if (action === 'approve') {
                            setEditingAppSubjectsId(null);
                            setNotice(
                              `Approved ${res.application.fullName} as a Verified B.H.G Teacher with ${res.teacher.assignedSubjects?.length || 0} assigned subject(s).`
                            );
                          } else if (action === 'reject') {
                            setNotice(`Marked ${res.application.fullName}'s application as Rejected.`);
                          } else {
                            setNotice(
                              `Updated document verification status for ${res.application.fullName} (${res.application.documentsVerified ? 'Verified' : 'Unverified'}).`
                            );
                          }
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Unable to update teacher application.');
                        } finally {
                          setReviewingAppId(null);
                        }
                      };

                      const handleSuspensionToggle = async (nextSuspended: boolean) => {
                        setError('');
                        setNotice('');
                        setReviewingAppId(app.id);
                        try {
                          const res = await api.toggleTeacherSuspension(app.userId, {
                            suspended: nextSuspended,
                            reason: draftSuspensionReason,
                          });
                          setTeacherDirectory((prev) =>
                            prev.map((t) => (t.id === res.teacher.id ? res.teacher : t))
                          );
                          setNotice(
                            nextSuspended
                              ? `Suspended verified teacher account for ${res.teacher.name}. Restricted teaching access is immediately revoked.`
                              : `Reinstated verified teacher account for ${res.teacher.name}.`
                          );
                          await loadAll();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Unable to update suspension status.');
                        } finally {
                          setReviewingAppId(null);
                        }
                      };

                      return (
                        <div
                          key={app.id}
                          className="rounded-xl border border-brand-navy/15 bg-brand-offwhite p-5 sm:p-6 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-navy/10 pb-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-bold text-brand-gold tabular-nums">
                                  {app.referenceCode}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="text-brand-navy/60 tabular-nums">
                                  Applied {new Date(app.createdAt).toLocaleDateString()}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-semibold ${
                                    isSuspended || app.status === 'Rejected'
                                      ? 'text-red-700'
                                      : app.status === 'Verified'
                                        ? 'text-emerald-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {isSuspended ? 'Suspended' : app.status}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-semibold ${
                                    app.documentsVerified ? 'text-emerald-700' : 'text-brand-navy/65'
                                  }`}
                                >
                                  {app.documentsVerified ? 'Documents Verified' : 'Documents Unverified'}
                                </span>
                              </div>
                              <h3 className="font-serif text-xl font-bold text-brand-navy mt-1">{app.fullName}</h3>
                              <p className="text-xs text-brand-navy/70">
                                {app.email} · {app.phone} · {app.location}
                                {app.gender ? ` · ${app.gender}` : ''}
                              </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runAppAction('verify_documents', {
                                    documentsVerified: !app.documentsVerified,
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-gold text-xs font-semibold text-brand-navy disabled:opacity-50"
                              >
                                {app.documentsVerified ? 'Mark Docs Unverified' : 'Verify Documents'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingAppSubjects) {
                                    setEditingAppSubjectsId(null);
                                  } else {
                                    setAppSubjectEdits((prev) => ({ ...prev, [app.id]: subjectList }));
                                    setEditingAppSubjectsId(app.id);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy"
                              >
                                {isEditingAppSubjects ? 'Close Subject Editor' : 'Assign / Edit Subjects'}
                              </button>
                            </div>
                          </div>

                          <div className="grid sm:grid-cols-3 gap-4 text-xs bg-white p-4 rounded-xl border border-brand-navy/10">
                            <div>
                              <p className="text-brand-navy/60 font-medium">School / Institution</p>
                              <p className="font-semibold text-brand-navy mt-0.5">{app.schoolOrInstitution}</p>
                            </div>
                            <div>
                              <p className="text-brand-navy/60 font-medium">Qualifications</p>
                              <p className="font-semibold text-brand-navy mt-0.5">{app.qualifications}</p>
                            </div>
                            <div>
                              <p className="text-brand-navy/60 font-medium">Teaching Experience</p>
                              <p className="font-semibold text-brand-navy mt-0.5 tabular-nums">
                                {app.yearsExperience} year(s) · {app.educationalLevels.join(', ')}
                              </p>
                            </div>
                            <div className="sm:col-span-3 pt-2 border-t border-brand-navy/10">
                              <p className="text-brand-navy/60 font-medium mb-0.5">Experience Summary</p>
                              <p className="text-brand-navy/85 leading-relaxed">{app.experienceSummary}</p>
                            </div>
                          </div>

                          {/* Subjects Requested / Assigned */}
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-brand-navy">
                              Subjects ({subjectList.length})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {subjectList.map((subj) => (
                                <span
                                  key={makeTeacherSubjectKey(subj)}
                                  className="px-2.5 py-1 rounded-md bg-white border border-brand-navy/15 text-xs font-medium text-brand-navy"
                                >
                                  {subj.level} · {subj.subjectName}
                                </span>
                              ))}
                            </div>

                            {isEditingAppSubjects && (
                              <div className="p-4 rounded-xl bg-white border border-brand-gold/40 space-y-3 mt-2">
                                <p className="text-xs font-semibold text-brand-navy">
                                  Customize Assigned Subjects for {app.fullName} ({subjectList.length} selected)
                                </p>
                                <div className="max-h-56 overflow-y-auto space-y-3 pr-1">
                                  {groupedCatalogAll.map((lvlGroup) => (
                                    <div key={lvlGroup.level} className="space-y-1.5">
                                      <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold">
                                        {lvlGroup.sectionHeading}
                                      </p>
                                      {lvlGroup.categories.map((cat) => (
                                        <div key={cat.categoryLabel} className="space-y-1">
                                          <p className="text-[11px] font-semibold text-brand-navy/75">
                                            {cat.categoryLabel}
                                          </p>
                                          <div className="flex flex-wrap gap-1.5">
                                            {cat.subjects.map((subj) => {
                                              const sKey = makeTeacherSubjectKey(subj);
                                              const checked = subjectList.some(
                                                (sel) => makeTeacherSubjectKey(sel) === sKey
                                              );
                                              return (
                                                <button
                                                  key={sKey}
                                                  type="button"
                                                  onClick={() =>
                                                    setAppSubjectEdits((prev) => {
                                                      const curr = prev[app.id] ?? app.subjectsTaught;
                                                      const has = curr.some(
                                                        (item) => makeTeacherSubjectKey(item) === sKey
                                                      );
                                                      return {
                                                        ...prev,
                                                        [app.id]: has
                                                          ? curr.filter((item) => makeTeacherSubjectKey(item) !== sKey)
                                                          : [...curr, subj],
                                                      };
                                                    })
                                                  }
                                                  className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                                    checked
                                                      ? 'bg-brand-navy border-brand-navy text-white'
                                                      : 'bg-brand-offwhite border-brand-navy/20 text-brand-navy hover:border-brand-gold'
                                                  }`}
                                                >
                                                  {subj.subjectName}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Supporting Documents */}
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-brand-navy">
                              Supporting Documents ({app.documents.length})
                            </p>
                            {app.documents.length === 0 ? (
                              <p className="text-xs text-brand-navy/60">
                                No supporting documents attached yet. Request additional documents if needed.
                              </p>
                            ) : (
                              <div className="grid sm:grid-cols-2 gap-2.5">
                                {app.documents.map((doc) => (
                                  <div
                                    key={doc.id}
                                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-brand-navy/15"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <FileText className="w-4 h-4 text-brand-gold shrink-0" />
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold text-brand-navy truncate">
                                          {doc.originalName}
                                        </p>
                                        <p className="text-[11px] text-brand-navy/60 tabular-nums">
                                          {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB ·{' '}
                                          {doc.verified ? 'Verified' : 'Pending Review'}
                                        </p>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={downloadingDocId === doc.id}
                                      onClick={async () => {
                                        setDownloadingDocId(doc.id);
                                        setError('');
                                        try {
                                          await api.downloadTeacherDocumentBlob(app.id, doc.id, doc.originalName);
                                        } catch (err) {
                                          setError(
                                            err instanceof Error ? err.message : 'Unable to download document.'
                                          );
                                        } finally {
                                          setDownloadingDocId(null);
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold shrink-0"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      {downloadingDocId === doc.id ? 'Opening...' : 'Download'}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Requested Info & Applicant Reply History */}
                          {(app.infoRequestedNote || app.applicantResponse) && (
                            <div className="grid sm:grid-cols-2 gap-3 text-xs">
                              {app.infoRequestedNote && (
                                <div className="p-3 rounded-lg bg-white border border-brand-gold/40 space-y-1">
                                  <p className="font-semibold text-brand-gold flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5" /> Information Requested
                                  </p>
                                  <p className="text-brand-navy/85">{app.infoRequestedNote}</p>
                                </div>
                              )}
                              {app.applicantResponse && (
                                <div className="p-3 rounded-lg bg-white border border-emerald-200 space-y-1">
                                  <p className="font-semibold text-emerald-800">Applicant Response</p>
                                  <p className="text-brand-navy/85">{app.applicantResponse}</p>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Admin Action Bar */}
                          <div className="pt-3 border-t border-brand-navy/10 space-y-3">
                            <div className="grid sm:grid-cols-2 gap-3">
                              <input
                                type="text"
                                value={draftNote}
                                onChange={(e) =>
                                  setAppAdminNotes((prev) => ({ ...prev, [app.id]: e.target.value }))
                                }
                                placeholder="Administration review note (optional)..."
                                className="px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs"
                              />
                              {app.status === 'Verified' && (
                                <input
                                  type="text"
                                  value={draftSuspensionReason}
                                  onChange={(e) =>
                                    setSuspensionReasons((prev) => ({
                                      ...prev,
                                      [app.userId]: e.target.value,
                                    }))
                                  }
                                  placeholder="Suspension reason (if suspending verified teacher)..."
                                  className="px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs"
                                />
                              )}
                            </div>

                            {showInfoRequestFor === app.id && (
                              <div className="p-3.5 rounded-xl bg-white border border-brand-gold/40 space-y-2.5">
                                <label className="block space-y-1">
                                  <span className="text-xs font-semibold text-brand-navy">
                                    Specify Additional Information or Document Needed
                                  </span>
                                  <textarea
                                    rows={2}
                                    value={draftInfoReq}
                                    onChange={(e) =>
                                      setAppInfoRequestDrafts((prev) => ({
                                        ...prev,
                                        [app.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="e.g. Please upload a clearer scan of your NTC teaching license or degree certificate."
                                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs"
                                  />
                                </label>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => runAppAction('request_info')}
                                    className="px-4 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    Send Info Request
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setShowInfoRequestFor(null)}
                                    className="px-3 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2.5">
                              {app.status !== 'Verified' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => runAppAction('approve')}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Verify Teacher
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setShowInfoRequestFor(showInfoRequestFor === app.id ? null : app.id)
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/25 bg-white hover:border-brand-gold text-brand-navy text-xs font-semibold disabled:opacity-50"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-brand-gold" /> Request Info
                              </button>
                              {app.status !== 'Rejected' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => runAppAction('reject')}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" /> Reject Application
                                </button>
                              )}
                              {app.status === 'Verified' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSuspensionToggle(!isSuspended)}
                                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-50 ${
                                    isSuspended
                                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                      : 'bg-red-700 hover:bg-red-800 text-white'
                                  }`}
                                >
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  {isSuspended ? 'Reinstate Verified Teacher' : 'Suspend Verified Teacher'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {tab === 'access' && isAdmin && (
          <div className="space-y-8">
            {/* Incoming Package Payment Verifications */}
            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
                <div>
                  <h2 className="font-serif text-xl font-bold text-brand-navy">
                    Package Payment Prompts & Receipts
                  </h2>
                  <p className="text-xs text-brand-navy/65 mt-1">
                    Approve incoming monthly package payments (GHS 400–700/mo) to unlock all selected subjects at once.
                  </p>
                </div>
                <span className="text-xs font-semibold text-brand-gold tabular-nums">
                  {adminPayments.filter((p) => p.status === 'pending_verification').length} Pending Approval
                </span>
              </div>

              {adminPayments.length === 0 ? (
                <p className="text-sm text-brand-navy/65">
                  No tuition package payments submitted yet. When students click Pay on a package, their payment prompt
                  confirmation will appear here.
                </p>
              ) : (
                <div className="space-y-4">
                  {adminPayments.map((pay) => {
                    const selectedIds = paymentCourseOverrides[pay.id] ?? pay.courseIds;
                    const studentAccount = studentAccounts.find((s) => s.id === pay.userId);
                    const payTrack = studentAccount ? resolveUserTrack(studentAccount.gradeLevel) : null;
                    const trackCourses = payTrack ? courses.filter((c) => c.level === payTrack) : courses;
                    return (
                      <div
                        key={pay.id}
                        className="p-5 rounded-xl border border-brand-navy/15 bg-brand-offwhite space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-brand-gold tabular-nums">
                                {pay.transactionRef}
                              </span>
                              <span>·</span>
                              <span className="font-semibold text-brand-navy">
                                {pay.packageName} (GHS {pay.priceGhs}/mo)
                              </span>
                              <span>·</span>
                              <span className="text-brand-navy/60">
                                {pay.paymentMethod} ({pay.payerPhone})
                              </span>
                            </div>
                            <p className="font-serif text-lg font-bold text-brand-navy">
                              {pay.userName}{' '}
                              <span className="font-sans text-xs font-normal text-brand-navy/65">
                                · {pay.userEmail}
                                {studentAccount ? ` · ${studentAccount.gradeLevel}` : ''}
                                {studentAccount?.shsProgramme ? ` (${studentAccount.shsProgramme})` : ''}
                              </span>
                            </p>
                            {pay.selectedElectives.length > 0 && (
                              <p className="text-xs text-brand-navy/75">
                                <strong>Selected Electives:</strong> {pay.selectedElectives.join(', ')}
                              </p>
                            )}
                          </div>

                          <span
                            className={`text-xs font-semibold ${
                              pay.status === 'verified'
                                ? 'text-emerald-700'
                                : pay.status === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {pay.status === 'verified'
                              ? `Verified by ${pay.verifiedBy || 'Admin'}`
                              : pay.status === 'rejected'
                                ? 'Declined'
                                : 'Awaiting Approval'}
                          </span>
                        </div>

                        {pay.status === 'pending_verification' && (
                          <>
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-brand-navy">
                                {payTrack ? `${payTrack} Subjects` : 'Subjects / Courses'} to Unlock on Approval:
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {trackCourses.map((c) => {
                                  const checked = selectedIds.includes(c.id);
                                  return (
                                    <label
                                      key={c.id}
                                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                                        checked
                                          ? 'bg-brand-navy text-white border-brand-navy'
                                          : 'bg-white text-brand-navy border-brand-navy/20'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                          const next = checked
                                            ? selectedIds.filter((id) => id !== c.id)
                                            : [...selectedIds, c.id];
                                          setPaymentCourseOverrides((prev) => ({ ...prev, [pay.id]: next }));
                                        }}
                                        className="accent-brand-gold"
                                      />
                                      <span>{c.title}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 pt-2">
                              <button
                                type="button"
                                onClick={() => handleApprovePackagePayment(pay)}
                                className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2 rounded-lg text-xs font-semibold transition-colors"
                              >
                                Approve Payment & Unlock Subjects
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectPackagePayment(pay)}
                                className="border border-red-300 bg-white hover:bg-red-50 text-red-700 px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                              >
                                Decline
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-5">
                <div>
                  <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-brand-gold" /> Student Track &amp; Package Subject Access
                  </h2>
                  <p className="text-xs text-brand-navy/65 mt-1">
                    Review each student’s package status and manually grant or revoke courses within their registered track.
                  </p>
                </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search student name or email..."
                  className="px-3.5 py-2 rounded-lg border border-brand-navy/20 text-xs w-56"
                />
                <div className="inline-flex p-1 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                  <button
                    type="button"
                    onClick={() => setAccessFilter('all')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                      accessFilter === 'all' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
                    }`}
                  >
                    All Students ({studentAccounts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccessFilter('pending')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                      accessFilter === 'pending' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
                    }`}
                  >
                    Pending Verification
                  </button>
                </div>
              </div>
            </div>

            {filteredStudentAccounts.length === 0 ? (
              <p className="text-sm text-brand-navy/65 py-6">
                {studentAccounts.length === 0
                  ? 'No student accounts registered yet. Students who register under Student Login will appear here.'
                  : 'No students match the selected filter.'}
              </p>
            ) : (
              <div className="space-y-6">
                {filteredStudentAccounts.map((st) => {
                  const grantedCount = st.grantedCourseIds?.length || 0;
                  const records = Object.values(st.subjectAccess || {}) as PaymentAccessRecord[];
                  const pendingCount = records.filter((r) => r.status === 'pending').length;
                  const studentTrack = resolveUserTrack(st.gradeLevel);
                  const eligibleCourses = courses.filter((c) => c.level === studentTrack);

                  return (
                    <div
                      key={st.id}
                      className="rounded-xl border border-brand-navy/15 bg-brand-offwhite overflow-hidden"
                    >
                      <div className="px-5 py-4 bg-white border-b border-brand-navy/10 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="font-serif text-lg font-bold text-brand-navy">{st.name}</p>
                          <p className="text-xs text-brand-navy/65">
                            {st.email} · {st.gradeLevel}
                            {st.shsProgramme ? ` (${st.shsProgramme})` : ''} ·{' '}
                            <span className="font-semibold text-brand-gold">Track: {studentTrack}</span>
                          </p>
                        </div>
                        <div className="text-xs font-semibold tabular-nums text-brand-navy/75">
                          <span className="text-emerald-700">{grantedCount} Unlocked</span>
                          {pendingCount > 0 && (
                            <>
                              {' '}
                              · <span className="text-amber-700">{pendingCount} Pending Verification</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-brand-navy/10">
                        {eligibleCourses.map((course) => {
                          const key = `${st.id}:${course.id}`;
                          const isGranted = st.grantedCourseIds?.includes(course.id);
                          const rec = st.subjectAccess?.[course.id];
                          const isPending = !isGranted && rec?.status === 'pending';
                          const cat = getCourseCategory(course);
                          const draft = accessDrafts[key] || {
                            paymentReference: rec?.paymentReference || '',
                            amountGhs: rec?.amountGhs || '',
                            note: rec?.note || '',
                          };

                          return (
                            <div
                              key={course.id}
                              className="p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                            >
                              <div className="space-y-1 min-w-[240px]">
                                <div className="flex items-center gap-2">
                                  {isGranted ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                  ) : (
                                    <Lock className="w-4 h-4 text-brand-navy/40 shrink-0" />
                                  )}
                                  <span className="font-semibold text-sm text-brand-navy">{course.title}</span>
                                </div>
                                <p className="text-xs text-brand-navy/60 pl-6">
                                  {course.level} ·{' '}
                                  {cat === 'core'
                                    ? 'Core Subject'
                                    : course.shsProgramme
                                      ? `Elective (${course.shsProgramme})`
                                      : 'Elective'}{' '}
                                  ·{' '}
                                  <span
                                    className={`font-semibold ${
                                      isGranted
                                        ? 'text-emerald-700'
                                        : isPending
                                          ? 'text-amber-700'
                                          : 'text-brand-navy/60'
                                    }`}
                                  >
                                    {isGranted
                                      ? 'Access Granted'
                                      : isPending
                                        ? 'Payment Pending Approval'
                                        : rec?.status === 'revoked'
                                          ? 'Revoked'
                                          : 'Locked'}
                                  </span>
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 flex-1 xl:justify-end">
                                <input
                                  type="text"
                                  value={draft.paymentReference}
                                  onChange={(e) =>
                                    setAccessDrafts((prev) => ({
                                      ...prev,
                                      [key]: { ...draft, paymentReference: e.target.value },
                                    }))
                                  }
                                  placeholder="Package Ref #"
                                  className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs w-full sm:w-40"
                                />
                                <input
                                  type="text"
                                  value={draft.note}
                                  onChange={(e) =>
                                    setAccessDrafts((prev) => ({
                                      ...prev,
                                      [key]: { ...draft, note: e.target.value },
                                    }))
                                  }
                                  placeholder="Admin note"
                                  className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs w-full sm:w-44"
                                />
                                {isGranted ? (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStudentSubjectAccess(st, course, 'revoke')}
                                    className="px-3.5 py-1.5 rounded-lg border border-red-300 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold transition-colors"
                                  >
                                    Revoke Access
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStudentSubjectAccess(st, course, 'grant')}
                                    className="px-3.5 py-1.5 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                                  >
                                    Grant Access
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </div>
        )}

        {tab === 'directory' && isAdmin && (() => {
          const appByUserId = new Map<string, TeacherApplication>(
            teacherApplications.map((a): [string, TeacherApplication] => [a.userId, a])
          );
          const courseById = new Map<string, Course>(
            courses.map((c): [string, Course] => [c.id, c])
          );

          const getGrantedIdsForStudent = (st: PublicUser): string[] => {
            const grantedList = Array.isArray(st.grantedCourseIds) ? st.grantedCourseIds : [];
            const accessEntries = Object.entries(st.subjectAccess || {}) as [string, PaymentAccessRecord][];
            return Array.from(
              new Set([
                ...grantedList,
                ...accessEntries.filter(([, rec]) => rec?.status === 'granted').map(([cid]) => cid),
              ])
            );
          };

          const acceptedTeachers = teacherDirectory.filter((t) => t.teacherStatus === 'Verified');
          const grantedStudents = studentAccounts.filter((s) => getGrantedIdsForStudent(s).length > 0);

          const q = directorySearch.trim().toLowerCase();

          const filteredAcceptedTeachers = acceptedTeachers.filter((teacher) => {
            if (!q) return true;
            const app = appByUserId.get(teacher.id);
            const subjects =
              Array.isArray(teacher.assignedSubjects) && teacher.assignedSubjects.length > 0
                ? teacher.assignedSubjects
                : app?.subjectsTaught ?? [];
            const haystack = [
              teacher.name,
              teacher.email,
              teacher.phone || app?.phone || '',
              teacher.schoolOrInstitution || app?.schoolOrInstitution || '',
              app?.location || '',
              teacher.qualifications || app?.qualifications || '',
              app?.referenceCode || '',
              ...subjects.map((s) => `${s.subjectName} ${s.level} ${s.category} ${s.programme || ''}`),
            ]
              .join(' ')
              .toLowerCase();
            return haystack.includes(q);
          });

          const filteredGrantedStudents = grantedStudents.filter((student) => {
            if (!q) return true;
            const grantedIds = getGrantedIdsForStudent(student);
            const haystack = [
              student.name,
              student.email,
              student.gradeLevel || '',
              resolveUserTrack(student.gradeLevel || ''),
              student.shsProgramme || '',
              ...grantedIds.map((cid) => {
                const c = courseById.get(cid);
                const rec = student.subjectAccess?.[cid];
                return `${c?.subjectName || c?.subject || ''} ${c?.title || ''} ${c?.level || ''} ${rec?.paymentReference || ''}`;
              }),
            ]
              .join(' ')
              .toLowerCase();
            return haystack.includes(q);
          });

          const totalSubjectAssignments = acceptedTeachers.reduce((acc, teacher) => {
            const app = appByUserId.get(teacher.id);
            const subjects =
              Array.isArray(teacher.assignedSubjects) && teacher.assignedSubjects.length > 0
                ? teacher.assignedSubjects
                : app?.subjectsTaught ?? [];
            return acc + subjects.length;
          }, 0);

          const totalStudentSubjectGrants = grantedStudents.reduce(
            (acc, st) => acc + getGrantedIdsForStudent(st).length,
            0
          );

          return (
            <div className="space-y-8">
              {/* Roster Overview & Filter Controls */}
              <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-brand-navy/10 pb-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
                      Administration Roster &amp; Access Directory
                    </p>
                    <h2 className="font-serif text-2xl font-bold text-brand-navy">
                      Accepted Teachers &amp; Granted Students
                    </h2>
                    <p className="text-xs text-brand-navy/65 mt-1">
                      Separate official directories of verified B.H.G teachers (with their assigned subjects) and
                      students who have been granted portal subject access.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
                    <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                      <p className="text-[11px] font-medium text-brand-navy/60">Accepted Teachers</p>
                      <p className="font-serif text-xl font-bold text-brand-navy tabular-nums">
                        {acceptedTeachers.length}
                      </p>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                      <p className="text-[11px] font-medium text-brand-navy/60">Subjects Taught</p>
                      <p className="font-serif text-xl font-bold text-brand-navy tabular-nums">
                        {totalSubjectAssignments}
                      </p>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                      <p className="text-[11px] font-medium text-brand-navy/60">Granted Students</p>
                      <p className="font-serif text-xl font-bold text-emerald-700 tabular-nums">
                        {grantedStudents.length}
                      </p>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                      <p className="text-[11px] font-medium text-brand-navy/60">Unlocked Subjects</p>
                      <p className="font-serif text-xl font-bold text-emerald-700 tabular-nums">
                        {totalStudentSubjectGrants}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-brand-navy/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={directorySearch}
                      onChange={(e) => setDirectorySearch(e.target.value)}
                      placeholder="Search by name, email, school, grade, or subject..."
                      className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-lg border border-brand-navy/20 bg-brand-offwhite/50 text-sm text-brand-navy placeholder:text-brand-navy/45 focus:outline-none focus:border-brand-navy"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'both', label: 'View Both Separately' },
                        { id: 'teachers', label: `Accepted Teachers (${filteredAcceptedTeachers.length})` },
                        { id: 'students', label: `Students Granted Access (${filteredGrantedStudents.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDirectorySectionFilter(opt.id)}
                        className={`min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                          directorySectionFilter === opt.id
                            ? 'bg-brand-navy text-white border-brand-navy'
                            : 'bg-white text-brand-navy/75 border-brand-navy/15 hover:border-brand-navy'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* SECTION 1: ACCEPTED TEACHERS (SEPARATE DIRECTORY) */}
              {(directorySectionFilter === 'both' || directorySectionFilter === 'teachers') && (
                <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold">
                        Section 1 · Verified Faculty
                      </p>
                      <h3 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2 mt-0.5">
                        <UserCheck className="w-5 h-5 text-brand-gold" /> Accepted Teachers (
                        <span className="tabular-nums">{filteredAcceptedTeachers.length}</span>)
                      </h3>
                      <p className="text-xs text-brand-navy/65 mt-1">
                        Approved educators verified by B.H.G administration, along with their contact details,
                        qualifications, and assigned teaching subjects.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('teacher_apps');
                        setAppFilter('Verified');
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                    >
                      Manage Teacher Verification
                    </button>
                  </div>

                  {filteredAcceptedTeachers.length === 0 ? (
                    <div className="p-6 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-sm text-brand-navy/70">
                      {directorySearch.trim()
                        ? 'No accepted teachers match your search query.'
                        : 'No verified teachers have been accepted yet. Approve applicants from the Teacher Applications tab.'}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredAcceptedTeachers.map((teacher) => {
                        const app = appByUserId.get(teacher.id);
                        const taughtSubjects =
                          Array.isArray(teacher.assignedSubjects) && teacher.assignedSubjects.length > 0
                            ? teacher.assignedSubjects
                            : app?.subjectsTaught ?? [];
                        const teacherPhone = teacher.phone || app?.phone || 'Not provided';
                        const teacherSchool = teacher.schoolOrInstitution || app?.schoolOrInstitution || 'Not listed';
                        const teacherQuals = teacher.qualifications || app?.qualifications || 'Not listed';
                        const teacherLocation = app?.location || 'Ghana';

                        return (
                          <div
                            key={teacher.id}
                            className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-4"
                          >
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 border-b border-brand-navy/10 pb-3.5">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-3">
                                  <h4 className="font-serif text-lg font-bold text-brand-navy">{teacher.name}</h4>
                                  <span
                                    className={`text-xs font-semibold ${
                                      teacher.isSuspended ? 'text-red-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    {teacher.isSuspended ? 'Verified (Suspended)' : 'Accepted · Verified Teacher'}
                                  </span>
                                  {app?.referenceCode && (
                                    <span className="font-mono text-xs text-brand-navy/60 tabular-nums">
                                      Ref: {app.referenceCode}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-navy/70">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Mail className="w-3.5 h-3.5 text-brand-gold" /> {teacher.email}
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                                    <Phone className="w-3.5 h-3.5 text-brand-gold" /> {teacherPhone}
                                  </span>
                                  <span className="tabular-nums">Location: {teacherLocation}</span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {!teacher.isSuspended && (
                                  <Link
                                    to={`/meetings?invite=${encodeURIComponent(teacher.id)}`}
                                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                                  >
                                    <Video className="w-3.5 h-3.5" /> Video Call
                                  </Link>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTab('teacher_apps');
                                    setAppFilter(teacher.isSuspended ? 'suspended' : 'Verified');
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy transition-colors"
                                >
                                  Edit Subjects / Profile
                                </button>
                              </div>
                            </div>

                            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-white p-4 rounded-xl border border-brand-navy/10">
                              <div>
                                <p className="text-brand-navy/55 font-medium">School / Institution</p>
                                <p className="font-semibold text-brand-navy mt-0.5">{teacherSchool}</p>
                              </div>
                              <div>
                                <p className="text-brand-navy/55 font-medium">Qualifications</p>
                                <p className="font-semibold text-brand-navy mt-0.5">{teacherQuals}</p>
                              </div>
                              <div>
                                <p className="text-brand-navy/55 font-medium">Teaching Experience</p>
                                <p className="font-semibold text-brand-navy mt-0.5 tabular-nums">
                                  {app?.yearsExperience !== undefined
                                    ? `${app.yearsExperience} year(s)`
                                    : teacher.subjectSpecialization || 'Verified Faculty'}
                                </p>
                              </div>
                              <div>
                                <p className="text-brand-navy/55 font-medium">Accepted / Joined Date</p>
                                <p className="font-semibold text-brand-navy mt-0.5 tabular-nums">
                                  {formatGhanaDateTime(app?.reviewedAt || teacher.createdAt)}
                                </p>
                              </div>
                            </div>

                            {teacher.isSuspended && teacher.suspensionReason && (
                              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                                <span className="font-semibold">Suspension Note:</span> {teacher.suspensionReason}
                              </div>
                            )}

                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-brand-navy tabular-nums">
                                Subjects Taught ({taughtSubjects.length})
                              </p>
                              {taughtSubjects.length === 0 ? (
                                <p className="text-xs text-amber-700 bg-white p-3 rounded-lg border border-amber-200">
                                  No subjects currently assigned to this teacher. Use Edit Subjects / Profile to assign
                                  subjects.
                                </p>
                              ) : (
                                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                  {taughtSubjects.map((subj) => (
                                    <div
                                      key={makeTeacherSubjectKey(subj)}
                                      className="p-3 rounded-lg bg-white border border-brand-navy/10 flex flex-col justify-between gap-1"
                                    >
                                      <p className="text-xs font-semibold text-brand-navy">{subj.subjectName}</p>
                                      <p className="text-[11px] text-brand-navy/65">
                                        {subj.level} · {subj.category}
                                        {subj.programme ? ` · ${subj.programme}` : ''}
                                        {subj.businessOption ? ` (${subj.businessOption})` : ''}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* SECTION 2: STUDENTS GRANTED ACCESS (SEPARATE DIRECTORY) */}
              {(directorySectionFilter === 'both' || directorySectionFilter === 'students') && (
                <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold">
                        Section 2 · Authorized Learners
                      </p>
                      <h3 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2 mt-0.5">
                        <GraduationCap className="w-5 h-5 text-brand-gold" /> Students Granted Subject Access (
                        <span className="tabular-nums">{filteredGrantedStudents.length}</span>)
                      </h3>
                      <p className="text-xs text-brand-navy/65 mt-1">
                        Students approved for live classes, lesson materials, and portal courses, showing their grade
                        level, track, payment references, and granted subjects.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('access');
                        setAccessFilter('all');
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                    >
                      Open Subject Access Controls
                    </button>
                  </div>

                  {filteredGrantedStudents.length === 0 ? (
                    <div className="p-6 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-sm text-brand-navy/70">
                      {directorySearch.trim()
                        ? 'No students with granted access match your search query.'
                        : 'No students have been granted subject access yet. Approve payments or grant access in the Student Subject Access tab.'}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredGrantedStudents.map((st) => {
                        const grantedCourseIds = getGrantedIdsForStudent(st);
                        const studentTrack = resolveUserTrack(st.gradeLevel || '');
                        const verifiedStudentPayments = adminPayments.filter(
                          (p) => p.userId === st.id && p.status === 'verified'
                        );

                        return (
                          <div
                            key={st.id}
                            className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-4"
                          >
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 border-b border-brand-navy/10 pb-3.5">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-3">
                                  <h4 className="font-serif text-lg font-bold text-brand-navy">{st.name}</h4>
                                  <span className="text-xs font-semibold text-emerald-700">
                                    Access Granted · {grantedCourseIds.length} Subject(s)
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-navy/70">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Mail className="w-3.5 h-3.5 text-brand-gold" /> {st.email}
                                  </span>
                                  {st.phone && (
                                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                                      <Phone className="w-3.5 h-3.5 text-brand-gold" /> {st.phone}
                                    </span>
                                  )}
                                  <span className="tabular-nums">
                                    Registered: {formatGhanaDateTime(st.createdAt)}
                                  </span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Link
                                  to={`/meetings?invite=${encodeURIComponent(st.id)}`}
                                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                                >
                                  <Video className="w-3.5 h-3.5" /> Video Call
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStudentSearch(st.name);
                                    setAccessFilter('all');
                                    setTab('access');
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy transition-colors shrink-0"
                                >
                                  Manage Subject Access
                                </button>
                              </div>
                            </div>

                            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-white p-4 rounded-xl border border-brand-navy/10">
                              <div>
                                <p className="text-brand-navy/55 font-medium">Class / Grade Level</p>
                                <p className="font-semibold text-brand-navy mt-0.5">{st.gradeLevel || 'Not specified'}</p>
                              </div>
                              <div>
                                <p className="text-brand-navy/55 font-medium">Academic Track</p>
                                <p className="font-semibold text-brand-navy mt-0.5">
                                  {studentTrack}
                                  {st.shsProgramme ? ` · ${st.shsProgramme}` : ''}
                                </p>
                              </div>
                              <div>
                                <p className="text-brand-navy/55 font-medium">Verified Packages</p>
                                <p className="font-semibold text-brand-navy mt-0.5 tabular-nums">
                                  {verifiedStudentPayments.length > 0
                                    ? `${verifiedStudentPayments[0].packageName} (GHS ${verifiedStudentPayments[0].amountGhs})`
                                    : 'Admin Direct Grant'}
                                </p>
                              </div>
                              <div>
                                <p className="text-brand-navy/55 font-medium">Latest Verification Ref</p>
                                <p className="font-mono font-semibold text-brand-navy mt-0.5 tabular-nums">
                                  {verifiedStudentPayments[0]?.paymentReference || 'Manual Unlock'}
                                </p>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-brand-navy tabular-nums">
                                Granted Subjects ({grantedCourseIds.length})
                              </p>
                              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {grantedCourseIds.map((cid) => {
                                  const course = courseById.get(cid);
                                  const accessRec = st.subjectAccess?.[cid];
                                  const subjLabel = course?.subjectName || course?.subject || cid;
                                  const catLabel = course
                                    ? getCourseCategory(course) === 'core'
                                      ? 'Core Subject'
                                      : 'Elective Subject'
                                    : '';

                                  return (
                                    <div
                                      key={cid}
                                      className="p-3 rounded-lg bg-white border border-brand-navy/10 space-y-1"
                                    >
                                      <p className="text-xs font-semibold text-brand-navy">{subjLabel}</p>
                                      {course?.title && course.title !== subjLabel && (
                                        <p className="text-[11px] text-brand-navy/75">{course.title}</p>
                                      )}
                                      <p className="text-[11px] text-brand-navy/60">
                                        {course?.level || studentTrack}
                                        {catLabel ? ` · ${catLabel}` : ''}
                                        {course?.shsProgramme ? ` · ${course.shsProgramme}` : ''}
                                      </p>
                                      {(accessRec?.paymentReference || accessRec?.grantedAt || accessRec?.amountGhs) && (
                                        <p className="text-[11px] text-emerald-700 font-medium tabular-nums pt-0.5 border-t border-brand-navy/5">
                                          {accessRec.amountGhs ? `GHS ${accessRec.amountGhs}` : 'Unlocked'}
                                          {accessRec.paymentReference ? ` · Ref: ${accessRec.paymentReference}` : ''}
                                          {accessRec.grantedAt ? ` · ${formatGhanaDateTime(accessRec.grantedAt)}` : ''}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          );
        })()}

        {tab === 'courses' && (
          <div className="grid lg:grid-cols-2 gap-8">
            <form
              onSubmit={handleCreateCourse}
              className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4"
            >
              <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                <Plus className="w-4 h-4 text-brand-gold" /> Create New Course
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Course Title</span>
                  <input
                    required
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    placeholder="e.g. BECE Social Studies Mastery"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Subject</span>
                  <input
                    required
                    value={courseSubject}
                    onChange={(e) => setCourseSubject(e.target.value)}
                    placeholder="e.g. Social Studies"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Level Track</span>
                  <select
                    value={courseLevel}
                    onChange={(e) => setCourseLevel(e.target.value as LevelTrack)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="Upper Primary">Upper Primary</option>
                    <option value="JHS / BECE">JHS / BECE</option>
                    <option value="SHS / WASSCE">SHS / WASSCE</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Subject Category</span>
                  <select
                    value={courseCategory}
                    onChange={(e) => setCourseCategory(e.target.value as CourseCategory)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="core">Core Subject</option>
                    <option value="elective">Elective Subject</option>
                  </select>
                </label>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {courseLevel === 'SHS / WASSCE' && courseCategory === 'elective' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">SHS Programme</span>
                    <select
                      value={courseShsProgramme}
                      onChange={(e) => setCourseShsProgramme(e.target.value as ShsProgramme)}
                      className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                    >
                      {SHS_PROGRAMMES.map((prog) => (
                        <option key={prog} value={prog}>
                          {prog}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Duration (Weeks)</span>
                  <input
                    type="number"
                    min={1}
                    max={52}
                    value={courseWeeks}
                    onChange={(e) => setCourseWeeks(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm tabular-nums"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Course Overview</span>
                <input
                  required
                  value={courseSubtitle}
                  onChange={(e) => setCourseSubtitle(e.target.value)}
                  placeholder="Short description of topics covered"
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Opening Lesson Title</span>
                <input
                  value={firstLessonTitle}
                  onChange={(e) => setFirstLessonTitle(e.target.value)}
                  placeholder="1.1 Introduction & Key Principles"
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Opening Lesson Notes</span>
                <textarea
                  rows={3}
                  value={firstLessonContent}
                  onChange={(e) => setFirstLessonContent(e.target.value)}
                  placeholder="Write opening study content..."
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <button
                type="submit"
                className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                Publish Course
              </button>
            </form>

            <form onSubmit={handleAddLesson} className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <h2 className="font-serif text-xl font-bold text-brand-navy">Add Lesson to Existing Course</h2>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Select Course</span>
                <select
                  value={targetCourseId}
                  onChange={(e) => setTargetCourseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                >
                  {(isAdmin
                    ? courses
                    : courses.filter((c) =>
                        isSubjectAssignedToTeacher(
                          user,
                          { courseId: c.id, subjectName: c.subjectName || c.subject, level: c.level },
                          courses
                        )
                      )
                  ).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Lesson Title</span>
                  <input
                    required
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="e.g. 2.3 Worked Practice Sheet"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Lesson Type</span>
                  <select
                    value={lessonType}
                    onChange={(e) => setLessonType(e.target.value as Lesson['type'])}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="reading">Reading Notes</option>
                    <option value="video_lesson">Video / Lecture Lesson</option>
                    <option value="assignment">Written Assignment</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Summary</span>
                <input
                  value={lessonSummary}
                  onChange={(e) => setLessonSummary(e.target.value)}
                  placeholder="One-line objective"
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">
                  {lessonType === 'assignment' ? 'Assignment Question / Prompt' : 'Lesson Content'}
                </span>
                <textarea
                  rows={4}
                  required
                  value={lessonContent}
                  onChange={(e) => setLessonContent(e.target.value)}
                  placeholder="Write lesson paragraphs or assignment prompt..."
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <button
                type="submit"
                className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                Add Lesson to Syllabus
              </button>
            </form>
          </div>
        )}

        {tab === 'live' && (
          <div className="grid lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleCreateLiveSession}
              className="lg:col-span-5 bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4"
            >
              <h2 className="font-serif text-xl font-bold text-brand-navy">Schedule Virtual Class</h2>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Class Topic</span>
                <input
                  required
                  value={liveTitle}
                  onChange={(e) => setLiveTitle(e.target.value)}
                  placeholder="e.g. BECE Science Revision Clinic"
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Subject</span>
                  <input
                    required
                    value={liveSubject}
                    onChange={(e) => setLiveSubject(e.target.value)}
                    placeholder="Integrated Science"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Level</span>
                  <select
                    value={liveLevel}
                    onChange={(e) => setLiveLevel(e.target.value as LevelTrack)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="Upper Primary">Upper Primary</option>
                    <option value="JHS / BECE">JHS / BECE</option>
                    <option value="SHS / WASSCE">SHS / WASSCE</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Day / Date</span>
                  <input
                    value={liveDate}
                    onChange={(e) => setLiveDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Time</span>
                  <input
                    value={liveTime}
                    onChange={(e) => setLiveTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Description</span>
                <textarea
                  rows={2}
                  value={liveDesc}
                  onChange={(e) => setLiveDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <button
                type="submit"
                className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                Schedule Session
              </button>
            </form>

            <div className="lg:col-span-7 bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <h2 className="font-serif text-xl font-bold text-brand-navy">Manage Live & Recorded Sessions</h2>
              <div className="divide-y divide-brand-navy/10">
                {sessions.map((s) => (
                  <div key={s.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm text-brand-navy">{s.title}</p>
                      <p className="text-xs text-brand-navy/60">
                        {s.subject} · {s.scheduledDate} · {s.scheduledTime}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(['scheduled', 'live', 'recorded'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => handleSessionStatus(s.id, status)}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize ${
                            s.status === status
                              ? 'bg-brand-navy text-white'
                              : 'bg-brand-offwhite text-brand-navy/70 hover:text-brand-navy'
                          }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'routine' && (
          <div className="grid lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleCreateRoutineSlot}
              className="lg:col-span-5 bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4"
            >
              <h2 className="font-serif text-xl font-bold text-brand-navy">Add LMS / Class Routine Slot</h2>
              <div className="grid grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Day of Week</span>
                  <select
                    value={routineDay}
                    onChange={(e) => setRoutineDay(e.target.value as RoutineDay)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    {(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Time Window</span>
                  <input
                    required
                    value={routineTimeSlot}
                    onChange={(e) => setRoutineTimeSlot(e.target.value)}
                    placeholder="16:30 – 17:45 GMT"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Academic Track</span>
                  <select
                    value={routineTrack}
                    onChange={(e) => setRoutineTrack(e.target.value as LevelTrack)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="Upper Primary">Upper Primary</option>
                    <option value="JHS / BECE">JHS / BECE</option>
                    <option value="SHS / WASSCE">SHS / WASSCE</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">LMS / Live Activity</span>
                  <select
                    value={routineActivityType}
                    onChange={(e) => setRoutineActivityType(e.target.value as RoutineActivityType)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="LMS Lesson & Slides">LMS Lesson &amp; Slides</option>
                    <option value="LMS Graded Quiz">LMS Graded Quiz</option>
                    <option value="LMS Assignment">LMS Assignment</option>
                    <option value="Live Whiteboard Class">Live Whiteboard Class</option>
                    <option value="LMS Past Paper Clinic">LMS Past Paper Clinic</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Subject</span>
                  <input
                    required
                    value={routineSubject}
                    onChange={(e) => setRoutineSubject(e.target.value)}
                    placeholder="Mathematics"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">LMS Destination</span>
                  <select
                    value={routineLmsPath}
                    onChange={(e) => setRoutineLmsPath(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="/courses">LMS Course Library (/courses)</option>
                    <option value="/classroom">Live Whiteboard Room (/classroom)</option>
                    <option value="/portal">Student LMS Portal (/portal)</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Routine Topic / Task</span>
                <input
                  required
                  value={routineTitle}
                  onChange={(e) => setRoutineTitle(e.target.value)}
                  placeholder="e.g. Algebra Interactive Slides & Practice Quiz"
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Add to Weekly LMS Routine
              </button>
            </form>

            <div className="lg:col-span-7 bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <h2 className="font-serif text-xl font-bold text-brand-navy">
                Published Weekly LMS Routine ({routineSlots.length})
              </h2>
              <div className="divide-y divide-brand-navy/10 max-h-[540px] overflow-y-auto pr-1">
                {routineSlots.map((slot) => (
                  <div key={slot.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-brand-gold">
                        {slot.track} · {slot.day} · {slot.timeSlot} · {slot.activityType}
                      </p>
                      <p className="font-semibold text-sm text-brand-navy">{slot.title}</p>
                      <p className="text-xs text-brand-navy/60">
                        {slot.subject} · {slot.instructorName}
                      </p>
                      {slot.classroomJoinPath && (
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                          <span className="font-mono text-brand-navy/75 tabular-nums">
                            {slot.classroomScheduledAt || 'Virtual Classroom Linked'}
                          </span>
                          <Link
                            to={slot.classroomJoinPath}
                            className="inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-gold"
                          >
                            <Video className="w-3 h-3" /> Open Classroom
                          </Link>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoutineSlot(slot.id)}
                      aria-label={`Remove ${slot.title}`}
                      className="p-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'admissions' && (
          <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-brand-navy">
              BECE, Home Tuition & Online Admission Applications
            </h2>
            {admissions.length === 0 ? (
              <p className="text-sm text-brand-navy/65 py-6">
                No applications submitted yet. Applications submitted through the BECE, Home Tuition, and Online
                Tuition forms will appear here immediately.
              </p>
            ) : (
              <div className="divide-y divide-brand-navy/10">
                {admissions.map((adm) => (
                  <div key={adm.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-brand-gold tabular-nums">{adm.referenceCode}</span>
                        <span>·</span>
                        <span className="uppercase font-semibold text-brand-navy">{adm.type.replace('-', ' ')}</span>
                        <span>·</span>
                        <span className="text-brand-navy/60 tabular-nums">
                          {new Date(adm.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="font-semibold text-brand-navy">{adm.applicantName}</p>
                      <p className="text-xs text-brand-navy/65">
                        {adm.contactPhone || 'No phone'} · {adm.contactEmail || 'No email'}
                        {adm.location ? ` · ${adm.location}` : ''}
                        {adm.subjects?.length ? ` · ${adm.subjects.length} BECE subjects` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'pending_review', label: 'Pending' },
                          { id: 'approved', label: 'Approve' },
                          { id: 'tutor_assigned', label: 'Tutor Assigned' },
                          { id: 'enrolled', label: 'Enrolled' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleAdmissionStatus(adm.id, st.id)}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                            adm.status === st.id
                              ? 'bg-brand-navy text-white'
                              : 'bg-brand-offwhite text-brand-navy/70 hover:text-brand-navy'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'grading' && (
          <div className="grid lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <h2 className="font-serif text-xl font-bold text-brand-navy">Assignment Grading Queue</h2>
              {assignments.length === 0 ? (
                <p className="text-sm text-brand-navy/65">No student assignments submitted yet.</p>
              ) : (
                <div className="space-y-4">
                  {assignments.map((a) => {
                    const draft = gradeDrafts[a.id] || {
                      grade: a.grade !== undefined ? String(a.grade) : '85',
                      feedback: a.feedback || '',
                    };
                    return (
                      <div key={a.id} className="p-4 rounded-xl border border-brand-navy/10 bg-brand-offwhite space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-sm text-brand-navy">{a.userName}</p>
                            <p className="text-xs text-brand-navy/60">
                              {a.courseTitle} · {a.lessonTitle}
                            </p>
                          </div>
                          <span className="font-mono text-xs font-semibold text-brand-gold tabular-nums">
                            {a.status === 'graded' ? `Graded: ${a.grade}/100` : 'Pending Grade'}
                          </span>
                        </div>
                        <p className="text-sm text-brand-navy/85 bg-white p-3 rounded-lg border border-brand-navy/10 whitespace-pre-line">
                          {a.submissionText}
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draft.grade}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [a.id]: { ...draft, grade: e.target.value },
                              }))
                            }
                            className="w-24 px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                          />
                          <input
                            type="text"
                            placeholder="Tutor feedback..."
                            value={draft.feedback}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [a.id]: { ...draft, feedback: e.target.value },
                              }))
                            }
                            className="flex-1 px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => handleGradeAssignment(a.id)}
                            className="bg-brand-navy hover:bg-brand-gold text-white px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                          >
                            Save Grade
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-6">
              {isAdmin && (
                <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                      <KeyRound className="w-5 h-5 text-brand-gold" /> Password Recovery Queue
                    </h2>
                    <span className="text-xs font-semibold text-brand-gold tabular-nums">
                      {passwordResets.filter((r) => r.status === 'awaiting_admin_code').length} awaiting
                    </span>
                  </div>
                  <p className="text-xs text-brand-navy/65">
                    Issue a one-time 6-digit recovery code (valid for 15 minutes) for Students or Teachers who requested password help.
                  </p>
                  {passwordResets.length === 0 ? (
                    <p className="text-xs text-brand-navy/60">No password recovery requests logged yet.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {passwordResets.slice(0, 12).map((reqItem) => {
                        const issuedSecret = issuedResetCodes[reqItem.id] || issuedResetCodes[reqItem.userId];
                        const statusText =
                          reqItem.status === 'awaiting_admin_code'
                            ? 'Awaiting Code'
                            : reqItem.status === 'code_issued'
                              ? 'Code Ready'
                              : reqItem.status === 'email_sent'
                                ? 'Email Sent'
                                : reqItem.status === 'used'
                                  ? 'Completed'
                                  : 'Expired';
                        return (
                          <div
                            key={reqItem.id}
                            className="p-3 rounded-lg border border-brand-navy/10 bg-brand-offwhite space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-brand-navy">
                                  {reqItem.userName}{' '}
                                  <span className="font-normal text-brand-navy/60">
                                    ({reqItem.role === 'instructor' ? 'Teacher' : 'Student'})
                                  </span>
                                </p>
                                <p className="text-brand-navy/65">{reqItem.email}</p>
                              </div>
                              <span
                                className={`font-semibold whitespace-nowrap ${
                                  reqItem.status === 'awaiting_admin_code'
                                    ? 'text-amber-700'
                                    : reqItem.status === 'used'
                                      ? 'text-emerald-700'
                                      : 'text-brand-navy/65'
                                }`}
                              >
                                {statusText}
                              </span>
                            </div>

                            {issuedSecret && (
                              <div className="p-2.5 rounded-md bg-white border border-brand-gold/40 flex items-center justify-between gap-2">
                                <div>
                                  <span className="text-[11px] text-brand-navy/60 block">
                                    One-Time 6-Digit Code (15 mins)
                                  </span>
                                  <span className="font-mono text-base font-bold tracking-[0.2em] text-brand-navy tabular-nums">
                                    {issuedSecret.code}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(`pwr_${reqItem.id}`, issuedSecret.code)}
                                  className="inline-flex items-center gap-1 border border-brand-navy/20 hover:border-brand-gold px-2.5 py-1 rounded text-xs font-semibold text-brand-navy"
                                >
                                  <Copy className="w-3 h-3" />
                                  {copiedId === `pwr_${reqItem.id}` ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            )}

                            {reqItem.status !== 'used' && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] text-brand-navy/55">
                                  Expires {formatGhanaDateTime(reqItem.expiresAt)}
                                </span>
                                <button
                                  type="button"
                                  disabled={issuingResetKey === reqItem.id}
                                  onClick={async () => {
                                    setIssuingResetKey(reqItem.id);
                                    setError('');
                                    setNotice('');
                                    try {
                                      const res = await api.issuePasswordResetCode(reqItem.id);
                                      setPasswordResets((prev) =>
                                        prev.map((row) => (row.id === res.request.id ? res.request : row))
                                      );
                                      setIssuedResetCodes((prev) => ({
                                        ...prev,
                                        [res.request.id]: { code: res.recoveryCode, expiresAt: res.expiresAt },
                                        [res.request.userId]: { code: res.recoveryCode, expiresAt: res.expiresAt },
                                      }));
                                      setNotice(
                                        `Issued 15-minute recovery code ${res.recoveryCode} for ${res.request.userName} (${res.request.email}).`
                                      );
                                    } catch (err) {
                                      setError(
                                        err instanceof Error ? err.message : 'Unable to issue recovery code.'
                                      );
                                    } finally {
                                      setIssuingResetKey(null);
                                    }
                                  }}
                                  className="bg-brand-navy hover:bg-brand-gold text-white px-3 py-1.5 rounded-md text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
                                >
                                  {issuingResetKey === reqItem.id
                                    ? 'Generating...'
                                    : reqItem.status === 'code_issued' || reqItem.status === 'email_sent'
                                      ? 'Re-Issue Code'
                                      : 'Issue 15-Min Reset Code'}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                <Users className="w-5 h-5 text-brand-gold" /> Registered Learners & Faculty
              </h2>
              {students.length === 0 ? (
                <p className="text-sm text-brand-navy/65">No registered student accounts yet.</p>
              ) : (
                <div className="divide-y divide-brand-navy/10">
                  {students.map((st) => {
                    const isTeacher = st.role === 'instructor';
                    const isEditingSubjects = editingTeacherId === st.id;
                    const assignedList = Array.isArray(st.assignedSubjects) ? st.assignedSubjects : [];
                    const groupedAll = isEditingSubjects
                      ? groupTeacherSubjectsByLevelAndCategory(getAllCatalogSubjects(courses))
                      : [];
                    const directIssuedSecret = issuedResetCodes[st.id];

                    return (
                      <div key={st.id} className="py-3 space-y-3 text-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-brand-navy">{st.name}</p>
                            <p className="text-xs text-brand-navy/60">
                              {st.email} ·{' '}
                              {isTeacher
                                ? assignedList.length > 0
                                  ? `${assignedList.length} assigned subject(s): ${assignedList.map((s) => s.subjectName).join(', ')}`
                                  : st.subjectSpecialization || 'Faculty Tutor'
                                : `${st.gradeLevel} · ${st.grantedCourseIds?.length || 0} subjects unlocked`}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                            {isAdmin && (st.role === 'student' || isTeacher) && (
                              <button
                                type="button"
                                disabled={issuingResetKey === st.id}
                                onClick={async () => {
                                  setIssuingResetKey(st.id);
                                  setError('');
                                  setNotice('');
                                  try {
                                    const res = await api.issueUserPasswordResetCode(st.id);
                                    setPasswordResets((prev) => [
                                      res.request,
                                      ...prev.filter((row) => row.id !== res.request.id),
                                    ]);
                                    setIssuedResetCodes((prev) => ({
                                      ...prev,
                                      [res.request.id]: { code: res.recoveryCode, expiresAt: res.expiresAt },
                                      [st.id]: { code: res.recoveryCode, expiresAt: res.expiresAt },
                                    }));
                                    setNotice(
                                      `Generated 15-minute password recovery code ${res.recoveryCode} for ${st.name} (${st.email}).`
                                    );
                                  } catch (err) {
                                    setError(
                                      err instanceof Error ? err.message : 'Unable to issue password reset code.'
                                    );
                                  } finally {
                                    setIssuingResetKey(null);
                                  }
                                }}
                                className="text-xs font-semibold border border-brand-navy/20 hover:border-brand-gold px-2.5 py-1 rounded-md text-brand-navy whitespace-nowrap disabled:opacity-60"
                              >
                                {issuingResetKey === st.id ? 'Issuing...' : 'Reset Code'}
                              </button>
                            )}
                            {isAdmin && isTeacher && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingSubjects) {
                                    setEditingTeacherId(null);
                                  } else {
                                    setEditingTeacherId(st.id);
                                    setTeacherSubjectDraft(assignedList);
                                  }
                                }}
                                className="text-xs font-semibold border border-brand-navy/20 hover:border-brand-gold px-2.5 py-1 rounded-md text-brand-navy"
                              >
                                {isEditingSubjects ? 'Close' : 'Assign Subjects'}
                              </button>
                            )}
                            <span className="text-xs font-semibold capitalize text-brand-gold">
                              {isTeacher ? 'Teacher' : st.role}
                            </span>
                          </div>
                        </div>
                        {isAdmin && directIssuedSecret && (
                          <div className="p-2.5 rounded-lg bg-brand-offwhite border border-brand-gold/40 flex items-center justify-between gap-2 text-xs">
                            <span>
                              15-min Recovery Code:{' '}
                              <strong className="font-mono tracking-[0.2em] text-brand-navy tabular-nums">
                                {directIssuedSecret.code}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyText(`usr_pwr_${st.id}`, directIssuedSecret.code)}
                              className="inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-gold"
                            >
                              <Copy className="w-3 h-3" />
                              {copiedId === `usr_pwr_${st.id}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}

                        {isAdmin && isEditingSubjects && (
                          <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/15 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-brand-navy">
                                Select Teaching Subjects for {st.name}
                              </span>
                              <span className="text-xs font-semibold text-brand-gold tabular-nums">
                                {teacherSubjectDraft.length} selected
                              </span>
                            </div>
                            <div className="max-h-56 overflow-y-auto space-y-3 pr-1">
                              {groupedAll.map((lvlGroup) => (
                                <div key={lvlGroup.level} className="space-y-1.5">
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold">
                                    {lvlGroup.sectionHeading}
                                  </p>
                                  {lvlGroup.categories.map((cat) => (
                                    <div key={cat.categoryLabel} className="space-y-1">
                                      <p className="text-[11px] font-semibold text-brand-navy/75">
                                        {cat.categoryLabel}
                                      </p>
                                      <div className="flex flex-wrap gap-1.5">
                                        {cat.subjects.map((subj) => {
                                          const sKey = makeTeacherSubjectKey(subj);
                                          const checked = teacherSubjectDraft.some(
                                            (sel) => makeTeacherSubjectKey(sel) === sKey
                                          );
                                          return (
                                            <button
                                              key={sKey}
                                              type="button"
                                              onClick={() =>
                                                setTeacherSubjectDraft((prev) =>
                                                  checked
                                                    ? prev.filter((item) => makeTeacherSubjectKey(item) !== sKey)
                                                    : [...prev, subj]
                                                )
                                              }
                                              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                                checked
                                                  ? 'bg-brand-navy border-brand-navy text-white'
                                                  : 'bg-white border-brand-navy/20 text-brand-navy hover:border-brand-gold'
                                              }`}
                                            >
                                              {subj.subjectName}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-brand-navy/10">
                              <button
                                type="button"
                                disabled={savingTeacherSubjects}
                                onClick={async () => {
                                  setSavingTeacherSubjects(true);
                                  setError('');
                                  setNotice('');
                                  try {
                                    const res = await api.updateTeacherSubjects(st.id, teacherSubjectDraft);
                                    setStudents((prev) =>
                                      prev.map((row) => (row.id === st.id ? res.teacher : row))
                                    );
                                    setEditingTeacherId(null);
                                    setNotice(
                                      `Updated assigned subjects for ${res.teacher.name} (${res.teacher.assignedSubjects?.length || 0} subject(s)).`
                                    );
                                  } catch (err) {
                                    setError(
                                      err instanceof Error ? err.message : 'Unable to save teacher subjects.'
                                    );
                                  } finally {
                                    setSavingTeacherSubjects(false);
                                  }
                                }}
                                className="bg-brand-navy hover:bg-brand-gold text-white px-4 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60"
                              >
                                {savingTeacherSubjects ? 'Saving...' : 'Save Assigned Subjects'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </div>
          </div>
        )}
        {tab === 'exams' && (
          <div className="grid lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleCreateExamDate}
              className="lg:col-span-5 bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4"
            >
              <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                <Calendar className="w-4 h-4 text-brand-gold" /> Add Key Examination Date
              </h2>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Examination Title</span>
                <input
                  required
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="e.g. 2027 BECE Mock Examination II"
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Curriculum Track</span>
                <select
                  value={examTrack}
                  onChange={(e) => setExamTrack(e.target.value as ExamDate['track'])}
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                >
                  <option value="JHS / BECE">JHS / BECE</option>
                  <option value="SHS / WASSCE">SHS / WASSCE</option>
                  <option value="Upper Primary">Upper Primary</option>
                  <option value="All Tracks">All Tracks</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Exam Date & Start Time</span>
                <input
                  required
                  type="datetime-local"
                  value={examDateInput}
                  onChange={(e) => setExamDateInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Notes (Optional)</span>
                <textarea
                  rows={2}
                  value={examNotes}
                  onChange={(e) => setExamNotes(e.target.value)}
                  placeholder="Papers, reporting time, or preparation instructions"
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                />
              </label>
              <button
                type="submit"
                className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                Publish Exam Date
              </button>
            </form>

            <div className="lg:col-span-7 bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <h2 className="font-serif text-xl font-bold text-brand-navy">Configured Exam Countdowns</h2>
              {examDates.length === 0 ? (
                <p className="text-sm text-brand-navy/65">No examination dates configured yet.</p>
              ) : (
                <div className="divide-y divide-brand-navy/10">
                  {examDates.map((exam) => {
                    const localValue =
                      examDateEdits[exam.id] ?? new Date(exam.examDate).toISOString().slice(0, 16);
                    return (
                      <div key={exam.id} className="py-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-sm text-brand-navy">{exam.title}</p>
                            <p className="text-xs text-brand-navy/60 tabular-nums">
                              {exam.track} · {new Date(exam.examDate).toLocaleString()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteExamDate(exam.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="datetime-local"
                            value={localValue}
                            onChange={(e) =>
                              setExamDateEdits((prev) => ({ ...prev, [exam.id]: e.target.value }))
                            }
                            className="px-3 py-1.5 rounded-lg border border-brand-navy/20 text-xs tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateExamDate(exam.id)}
                            className="bg-brand-offwhite border border-brand-navy/20 hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy"
                          >
                            Update Date
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'classrooms' && isAdmin && (
          <div className="space-y-8">
            {/* Virtual Classrooms Header + Primary Action */}
            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-brand-navy/10 pb-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
                    Ghana Time (GMT / Africa/Accra) · B.H.G Native Teaching Engine
                  </p>
                  <h2 className="font-serif text-2xl font-bold text-brand-navy">
                    B.H.G Virtual Classrooms, Live Monitor &amp; Reminders
                  </h2>
                  <p className="text-xs text-brand-navy/65 mt-1">
                    Create and manage B.H.G Virtual Classrooms, monitor live rooms and attendance, and dispatch
                    automatic teacher and student reminders.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {!desktopAlertsEnabled && typeof Notification !== 'undefined' && (
                    <button
                      type="button"
                      onClick={handleEnableDesktopAlerts}
                      className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3.5 py-2.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                    >
                      <Bell className="w-3.5 h-3.5 text-brand-gold" /> Enable Desktop Alerts
                    </button>
                  )}
                  <Link
                    to="/classroom"
                    className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                  >
                    <Radio className="w-3.5 h-3.5 text-brand-gold" /> Open Classroom Stage
                  </Link>
                  <button
                    type="button"
                    onClick={handleOpenNewScheduleForm}
                    className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                  >
                    + Schedule B.H.G Virtual Classroom
                  </button>
                </div>
              </div>

              {/* Media Engine & Live Monitor KPI Strip */}
              <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-brand-navy flex items-center gap-2">
                    <Video className="w-4 h-4 text-brand-gold" />
                    {mediaStatus?.livekitConfigured ? (
                      <span className="text-emerald-700">
                        B.H.G Virtual Classroom — LiveKit SFU Active
                      </span>
                    ) : (
                      <span className="text-emerald-700">
                        B.H.G Virtual Classroom — Built-In Native WebRTC Active
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-brand-navy/65">
                    {mediaStatus?.message ||
                      'Two-way video, audio-only mode, screen sharing, host moderation, live whiteboard sync, chat, materials, and attendance are active right now.'}
                  </p>
                </div>

                {classroomMonitor && (
                  <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                    <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 font-semibold text-emerald-800">
                      Live: {classroomMonitor.liveCount}
                    </span>
                    <span className="px-3 py-1.5 rounded-lg bg-white border border-brand-navy/15 font-semibold text-brand-navy">
                      Scheduled: {classroomMonitor.scheduledCount}
                    </span>
                    <span className="px-3 py-1.5 rounded-lg bg-white border border-brand-navy/15 font-semibold text-brand-navy/70">
                      Ended: {classroomMonitor.endedCount}
                    </span>
                  </div>
                )}
              </div>

              {/* Scheduling Form */}
              {showScheduleForm && (
                <form
                  onSubmit={handleSubmitVirtualClassroom}
                  className="p-5 sm:p-6 rounded-xl bg-brand-offwhite border border-brand-gold/50 space-y-5"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-brand-navy/10 pb-3">
                    <div>
                      <h3 className="font-serif text-xl font-bold text-brand-navy">
                        {editingClassroomId ? 'Edit B.H.G Virtual Classroom' : 'Schedule a B.H.G Virtual Classroom'}
                      </h3>
                      <p className="text-xs text-brand-navy/65">
                        Follow the structured curriculum order: Educational Level → Class → Category / Programme →
                        Subject → Classroom Details.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowScheduleForm(false);
                        resetScheduleForm();
                      }}
                      className="text-xs font-semibold text-brand-navy/70 hover:text-brand-navy"
                    >
                      Cancel
                    </button>
                  </div>

                  {/* Step 1: Select Educational Level */}
                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-brand-navy">
                      1. Select Educational Level
                    </span>
                    <div className="grid sm:grid-cols-3 gap-3">
                      {(['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'] as const).map((lvl) => {
                        const meta = LEVEL_META[lvl];
                        const active = scheduleLevel === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => handleSelectScheduleLevel(lvl)}
                            className={`text-left p-3.5 rounded-xl border transition-colors ${
                              active
                                ? 'bg-brand-navy border-brand-navy text-white'
                                : 'bg-white border-brand-navy/15 hover:border-brand-gold text-brand-navy'
                            }`}
                          >
                            <p className="font-semibold text-xs">{meta.shortLabel}</p>
                            <p className={`text-[11px] mt-0.5 ${active ? 'text-white/80' : 'text-brand-navy/60'}`}>
                              {meta.classes.join(' · ')}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Educational Level Section Heading */}
                  <div className="p-4 rounded-xl bg-white border border-brand-navy/15 space-y-4">
                    <div className="border-b border-brand-navy/10 pb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold tracking-wider text-brand-gold uppercase">
                          {LEVEL_META[scheduleLevel].sectionHeading}
                        </p>
                        <p className="text-[11px] text-brand-navy/65">{LEVEL_META[scheduleLevel].description}</p>
                      </div>
                    </div>

                    {/* Step 2: Select Class or Grade */}
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-brand-navy">2. Select Class or Grade</span>
                      <div className="flex flex-wrap gap-2">
                        {LEVEL_META[scheduleLevel].classes.map((cls) => (
                          <button
                            key={cls}
                            type="button"
                            onClick={() => setScheduleClass(cls)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                              scheduleClass === cls
                                ? 'bg-brand-gold border-brand-gold text-white'
                                : 'bg-brand-offwhite border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                            }`}
                          >
                            {cls}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Step 3: Select Category & Programme */}
                    {scheduleLevel === 'JHS / BECE' && (
                      <div className="space-y-2">
                        <span className="block text-xs font-semibold text-brand-navy">
                          3. Select JHS Subject Category
                        </span>
                        <div className="grid sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => handleSelectScheduleCategory('jhs_core')}
                            className={`text-left p-3 rounded-lg border transition-colors ${
                              scheduleCategory === 'jhs_core'
                                ? 'bg-brand-navy border-brand-navy text-white'
                                : 'bg-brand-offwhite border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                            }`}
                          >
                            <p className="font-semibold text-xs">A. JHS Core Subjects</p>
                            <p
                              className={`text-[11px] mt-0.5 ${
                                scheduleCategory === 'jhs_core' ? 'text-white/80' : 'text-brand-navy/60'
                              }`}
                            >
                              English Language, Mathematics, Science, Social Studies
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectScheduleCategory('jhs_other')}
                            className={`text-left p-3 rounded-lg border transition-colors ${
                              scheduleCategory === 'jhs_other'
                                ? 'bg-brand-navy border-brand-navy text-white'
                                : 'bg-brand-offwhite border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                            }`}
                          >
                            <p className="font-semibold text-xs">B. JHS Other Subjects</p>
                            <p
                              className={`text-[11px] mt-0.5 ${
                                scheduleCategory === 'jhs_other' ? 'text-white/80' : 'text-brand-navy/60'
                              }`}
                            >
                              French, Ghanaian Language, RME, Computing, Creative Arts, Career Tech, PE &amp; Arabic
                            </p>
                          </button>
                        </div>
                      </div>
                    )}

                    {scheduleLevel === 'SHS / WASSCE' && (
                      <div className="space-y-3">
                        <div className="space-y-2">
                          <span className="block text-xs font-semibold text-brand-navy">
                            3. Select WASSCE Category &amp; Programme
                          </span>
                          <div className="grid sm:grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => handleSelectScheduleCategory('shs_core')}
                              className={`text-left p-3 rounded-lg border transition-colors ${
                                scheduleCategory === 'shs_core'
                                  ? 'bg-brand-navy border-brand-navy text-white'
                                  : 'bg-brand-offwhite border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                              }`}
                            >
                              <p className="font-semibold text-xs">A. WASSCE Core Subjects</p>
                              <p
                                className={`text-[11px] mt-0.5 ${
                                  scheduleCategory === 'shs_core' ? 'text-white/80' : 'text-brand-navy/60'
                                }`}
                              >
                                English Language, Core Mathematics, Social Studies, General Science
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectScheduleCategory('shs_elective')}
                              className={`text-left p-3 rounded-lg border transition-colors ${
                                scheduleCategory === 'shs_elective'
                                  ? 'bg-brand-navy border-brand-navy text-white'
                                  : 'bg-brand-offwhite border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                              }`}
                            >
                              <p className="font-semibold text-xs">B. WASSCE Elective Subjects</p>
                              <p
                                className={`text-[11px] mt-0.5 ${
                                  scheduleCategory === 'shs_elective' ? 'text-white/80' : 'text-brand-navy/60'
                                }`}
                              >
                                Separated by Programme: General Science, General Arts, and Business
                              </p>
                            </button>
                          </div>
                        </div>

                        {scheduleCategory === 'shs_elective' && (
                          <div className="space-y-3 pt-1">
                            <div className="space-y-1.5">
                              <span className="block text-xs font-semibold text-brand-navy">
                                Select SHS Elective Programme
                              </span>
                              <div className="grid sm:grid-cols-3 gap-2.5">
                                {(
                                  [
                                    {
                                      key: 'General Science Programme',
                                      label: 'i. General Science Programme',
                                      desc: 'Physics, Chemistry, Biology, Elective Math, Geography, ICT, General Agriculture',
                                    },
                                    {
                                      key: 'General Arts Programme',
                                      label: 'ii. General Arts Programme',
                                      desc: 'Literature, CRS, Government, History, Economics, Languages, Elective Math, ICT',
                                    },
                                    {
                                      key: 'Business Programme',
                                      label: 'iii. Business Programme',
                                      desc: 'Business Management, Accounting, Cost Accounting, Economics, Secretarial',
                                    },
                                  ] as const
                                ).map((prog) => {
                                  const active = scheduleProgramme === prog.key;
                                  return (
                                    <button
                                      key={prog.key}
                                      type="button"
                                      onClick={() => handleSelectScheduleProgramme(prog.key)}
                                      className={`text-left p-3 rounded-lg border transition-colors ${
                                        active
                                          ? 'bg-brand-gold border-brand-gold text-white'
                                          : 'bg-brand-offwhite border-brand-navy/15 text-brand-navy hover:border-brand-gold'
                                      }`}
                                    >
                                      <p className="font-semibold text-xs">{prog.label}</p>
                                      <p className={`text-[11px] mt-0.5 ${active ? 'text-white/85' : 'text-brand-navy/60'}`}>
                                        {prog.desc}
                                      </p>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {scheduleProgramme === 'Business Programme' && (
                              <div className="space-y-1.5">
                                <span className="block text-xs font-semibold text-brand-navy">
                                  Business Option Filter
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {(
                                    ['All Business Subjects', 'Accounting Option', 'Secretarial Option'] as const
                                  ).map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() => handleSelectScheduleBusinessOption(opt)}
                                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                        scheduleBusinessOption === opt
                                          ? 'bg-brand-navy border-brand-navy text-white'
                                          : 'bg-white border-brand-navy/20 text-brand-navy hover:border-brand-gold'
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Step 4: Select Subject */}
                    <label className="block space-y-1.5 pt-1">
                      <span className="text-xs font-semibold text-brand-navy">
                        4. Select Subject ({LEVEL_META[scheduleLevel].shortLabel}
                        {scheduleLevel === 'JHS / BECE'
                          ? scheduleCategory === 'jhs_core'
                            ? ' — A. JHS Core Subjects'
                            : ' — B. JHS Other Subjects'
                          : scheduleLevel === 'SHS / WASSCE'
                            ? scheduleCategory === 'shs_core'
                              ? ' — A. WASSCE Core Subjects'
                              : ` — ${scheduleProgramme}${
                                  scheduleProgramme === 'Business Programme' &&
                                  scheduleBusinessOption !== 'All Business Subjects'
                                    ? ` (${scheduleBusinessOption})`
                                    : ''
                                }`
                            : ' — Upper Primary Subjects'}
                        )
                      </span>
                      <select
                        required
                        value={scheduleSubjectName}
                        onChange={(e) => handleSelectOrganizedSubject(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm text-brand-navy"
                      >
                        <option value="">-- Choose a subject in this category --</option>
                        {organizedSubjectOptions.map((opt) => (
                          <option key={opt.subjectName} value={opt.subjectName}>
                            {opt.subjectName}
                            {opt.businessOption ? ` [${opt.businessOption}]` : ''}
                          </option>
                        ))}
                      </select>
                      {selectedSubjectOption?.courseTitle && (
                        <p className="text-[11px] text-brand-navy/60">
                          Linked LMS Course Track:{' '}
                          <strong className="text-brand-navy">{selectedSubjectOption.courseTitle}</strong>
                        </p>
                      )}
                    </label>
                  </div>

                  {/* Steps 5–8: Classroom Details */}
                  {scheduleCourseId && scheduleSubjectName && (
                    <div className="space-y-4 pt-2 border-t border-brand-navy/10">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">
                          5. Enter Classroom Topic or Lesson Title
                        </span>
                        <input
                          required
                          type="text"
                          value={scheduleTopic}
                          onChange={(e) => setScheduleTopic(e.target.value)}
                          placeholder={`e.g. ${scheduleSubjectName} Revision & Worked Examples (${scheduleClass})`}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm text-brand-navy"
                        />
                      </label>

                      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-brand-navy">6. Select Lesson Date</span>
                          <input
                            required
                            type="date"
                            value={scheduleDate}
                            onChange={(e) => setScheduleDate(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm text-brand-navy tabular-nums"
                          />
                        </label>

                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-brand-navy">
                            7. Select Start Time <span className="text-brand-gold font-normal">(Ghana GMT)</span>
                          </span>
                          <input
                            required
                            type="time"
                            value={scheduleTime}
                            onChange={(e) => setScheduleTime(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm text-brand-navy tabular-nums"
                          />
                        </label>

                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-brand-navy">Lesson Duration</span>
                          <select
                            value={scheduleDuration}
                            onChange={(e) => setScheduleDuration(Number(e.target.value))}
                            className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm text-brand-navy tabular-nums"
                          >
                            <option value={30}>30 minutes</option>
                            <option value={45}>45 minutes</option>
                            <option value={60}>60 minutes (1 hour)</option>
                            <option value={90}>90 minutes</option>
                            <option value={120}>120 minutes (2 hours)</option>
                          </select>
                        </label>

                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-brand-navy">8. Set Reminder</span>
                          <select
                            value={scheduleReminderLead}
                            onChange={(e) => setScheduleReminderLead(Number(e.target.value) as ReminderLeadMinutes)}
                            className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm text-brand-navy"
                          >
                            <option value={15}>15 minutes before class</option>
                            <option value={30}>30 minutes before class</option>
                            <option value={60}>1 hour before class</option>
                            <option value={0}>Send notification immediately</option>
                          </select>
                        </label>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-brand-navy cursor-pointer">
                        <input
                          type="checkbox"
                          checked={scheduleAllowAudioOnly}
                          onChange={(e) => setScheduleAllowAudioOnly(e.target.checked)}
                          className="w-4 h-4 accent-brand-navy"
                        />
                        Allow low-bandwidth Audio-Only join mode for students
                      </label>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <p className="text-[11px] text-brand-navy/65">
                          Reminder includes {scheduleClass} · {scheduleSubjectName}, Lesson Topic, Ghana GMT Date/Time,
                          and direct B.H.G Virtual Classroom entry link.
                        </p>
                        <button
                          type="submit"
                          disabled={scheduleSubmitting}
                          className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold disabled:opacity-60 text-white px-6 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <Video className="w-4 h-4" />
                          {scheduleSubmitting
                            ? editingClassroomId
                              ? 'Updating Virtual Classroom...'
                              : 'Creating Virtual Classroom...'
                            : editingClassroomId
                              ? 'Save Classroom Changes'
                              : 'Create B.H.G Virtual Classroom'}
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Scheduled & Active B.H.G Virtual Classrooms List */}
            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-4">
                <div>
                  <h3 className="font-serif text-xl font-bold text-brand-navy">
                    B.H.G Virtual Classrooms ({virtualClassrooms.length})
                  </h3>
                  <p className="text-xs text-brand-navy/65">
                    Start or end sessions, monitor live participant counts, send instant reminders, or enter any
                    classroom as administrator.
                  </p>
                </div>
              </div>

              {virtualClassrooms.length === 0 ? (
                <div className="p-8 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-3">
                  <p className="text-sm text-brand-navy/75">
                    No virtual classrooms scheduled yet. Click <strong>+ Schedule B.H.G Virtual Classroom</strong> above
                    to select an educational level, programme, and subject.
                  </p>
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-5">
                  {virtualClassrooms.map((cls) => {
                    const joinPath = cls.joinPath || `/classroom?room=${encodeURIComponent(cls.id)}`;
                    const fullUrl = `${window.location.origin}${joinPath}`;
                    const ghanaLabel = formatGhanaDateTime(cls.startTimeIso);
                    const hierarchyLabel = [
                      cls.level,
                      cls.className,
                      cls.category,
                      cls.programme,
                      cls.businessOption,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const inviteText = `B.H.G Education Consult — Virtual Classroom Invite\nLevel & Programme: ${hierarchyLabel}\nSubject: ${cls.subjectName}\nTopic: ${cls.topic}\nDate & Time: ${ghanaLabel} (${cls.durationMinutes} mins)\nClassroom Link: ${fullUrl}\nAudio-Only Link: ${fullUrl}&mode=audio_only`;
                    const isConfirmingDelete = confirmDeleteClassroomId === cls.id;
                    const monitorInfo = classroomMonitor?.classrooms.find((m) => m.id === cls.id);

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
                                  ? 'Reminder Delivered'
                                  : `Remind ${formatGhanaTimeOnly(cls.remindAtIso)}`}
                              </span>
                            </div>
                          </div>

                          <div>
                            <p className="text-xs font-semibold text-brand-navy/75">{cls.subjectName}</p>
                            <h4 className="font-serif text-lg font-bold text-brand-navy mt-0.5">{cls.topic}</h4>
                          </div>

                          <div className="text-xs text-brand-navy/80 space-y-1 pt-1">
                            <p className="font-semibold text-brand-navy tabular-nums">
                              {ghanaLabel} · {cls.durationMinutes} mins
                            </p>
                            <p className="text-[11px] text-brand-navy/65 tabular-nums">
                              Active now: <strong className="text-brand-navy">{monitorInfo?.activeParticipants ?? 0}</strong>{' '}
                              · Attendance logs: {monitorInfo?.totalAttendanceRecords ?? 0} · Materials:{' '}
                              {monitorInfo?.materialsCount ?? 0} · Chat: {monitorInfo?.messagesCount ?? 0}
                            </p>
                            <p className="text-[11px] text-brand-navy/60">
                              Reminder: {formatReminderLeadLabel(cls.reminderLeadMinutes)} · {cls.teacherCount}{' '}
                              teacher(s) &amp; {cls.studentCount} eligible student(s)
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
                            disabled={togglingClassroomId === cls.id}
                            onClick={() => handleToggleClassroomLive(cls)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
                              cls.status === 'live'
                                ? 'bg-red-600 hover:bg-red-700 text-white'
                                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            }`}
                          >
                            {cls.status === 'live' ? (
                              <>
                                <Square className="w-3 h-3" /> End
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3" /> Start
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyText(`cls-${cls.id}`, inviteText)}
                            className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {copiedId === `cls-${cls.id}` ? 'Copied!' : 'Copy Invite'}
                          </button>

                          <button
                            type="button"
                            disabled={sendingClassroomReminderId === cls.id}
                            onClick={() => handleSendClassroomReminderNow(cls.id)}
                            className="inline-flex items-center gap-1 bg-brand-gold hover:bg-brand-navy text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {sendingClassroomReminderId === cls.id ? 'Sending...' : 'Remind'}
                          </button>

                          {cls.sessionKind === 'meeting' || cls.sessionKind === 'group_call' ? (
                            <Link
                              to={`/meetings?room=${encodeURIComponent(cls.id)}`}
                              className="inline-flex items-center gap-1 border border-brand-gold bg-white hover:bg-brand-gold/10 px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                            >
                              <Video className="w-3.5 h-3.5 text-brand-gold" /> Manage Meeting
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenEditScheduleForm(cls)}
                              className="inline-flex items-center gap-1 border border-brand-navy/20 bg-white hover:border-brand-gold px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                          )}

                          {!isConfirmingDelete ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteClassroomId(cls.id)}
                              className="inline-flex items-center gap-1 border border-red-200 bg-white hover:bg-red-50 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingClassroomId === cls.id}
                                onClick={() => handleDeleteVirtualClassroom(cls.id)}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                              >
                                {deletingClassroomId === cls.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteClassroomId(null)}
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

            {/* Admin Classroom Attendance Log */}
            {classroomMonitor && (
              <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
                <div className="border-b border-brand-navy/10 pb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-xl font-bold text-brand-navy">
                      Recent Virtual Classroom Attendance ({classroomMonitor.recentAttendance.length})
                    </h3>
                    <p className="text-xs text-brand-navy/65">
                      Server-recorded join timestamps, participation mode (Video vs. Audio-Only), and session durations.
                    </p>
                  </div>
                </div>

                {classroomMonitor.recentAttendance.length === 0 ? (
                  <p className="text-sm text-brand-navy/65">
                    No classroom attendance entries logged yet. Entries appear automatically as teachers and students
                    join B.H.G Virtual Classrooms.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-brand-navy/10 text-brand-navy/60 uppercase tracking-wider">
                          <th className="py-2.5 pr-4">Participant</th>
                          <th className="py-2.5 pr-4">Role</th>
                          <th className="py-2.5 pr-4">Mode</th>
                          <th className="py-2.5 pr-4">Joined</th>
                          <th className="py-2.5">Status / Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-navy/10">
                        {classroomMonitor.recentAttendance.slice(0, 20).map((att) => (
                          <tr key={att.id}>
                            <td className="py-2.5 pr-4">
                              <p className="font-semibold text-brand-navy">{att.userName}</p>
                              <p className="text-[11px] text-brand-navy/55">{att.userEmail}</p>
                            </td>
                            <td className="py-2.5 pr-4 capitalize text-brand-navy/80">{att.userRole}</td>
                            <td className="py-2.5 pr-4 text-brand-navy/80">
                              {att.joinMode === 'audio_only' ? 'Audio-Only' : 'Video & Audio'}
                            </td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums text-brand-navy/75">
                              {formatGhanaDateTime(att.joinedAt)}
                            </td>
                            <td className="py-2.5 font-mono tabular-nums">
                              {att.leftAt ? (
                                <span className="text-brand-navy/70">{att.durationMinutes ?? 0} min(s)</span>
                              ) : (
                                <span className="text-emerald-700 font-semibold">Active in Room</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Scheduled & Dispatched Reminders Feed */}
            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-serif text-xl font-bold text-brand-navy">
                    Dispatched Teacher &amp; Student Reminders ({reminders.length})
                  </h3>
                  <p className="text-xs text-brand-navy/65">
                    Automatic notifications scheduled for delivery to Teacher Studios &amp; Student Portals before class
                    starts.
                  </p>
                </div>
              </div>

              {reminders.length === 0 ? (
                <p className="text-sm text-brand-navy/65">
                  No virtual classroom reminders scheduled yet. Schedule a B.H.G Virtual Classroom above to set
                  automatic reminders.
                </p>
              ) : (
                <div className="divide-y divide-brand-navy/10">
                  {reminders.map((rem) => {
                    const roomHref =
                      rem.classroomJoinPath ||
                      (rem.classroomId ? `/classroom?room=${encodeURIComponent(rem.classroomId)}` : '/classroom');
                    const audioHref = `${roomHref}${roomHref.includes('?') ? '&' : '?'}mode=audio_only`;
                    const fullUrl = `${window.location.origin}${roomHref}`;
                    const recipientEmails = Array.isArray(rem.recipientEmails) ? rem.recipientEmails : [];
                    const teacherNames = Array.isArray(rem.teacherNames) ? rem.teacherNames : [];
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
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                                {rem.routineDay ? `${rem.routineDay} Timetable · ` : ''}
                                {rem.level}
                                {rem.className ? ` · ${rem.className}` : ''}
                                {rem.programme ? ` · ${rem.programme}` : rem.category ? ` · ${rem.category}` : ''} ·{' '}
                                {rem.subject} · {rem.scheduledTime}
                              </p>
                              <span
                                className={`text-[11px] font-semibold ${
                                  rem.reminderStatus === 'scheduled' ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                {rem.reminderStatus === 'scheduled' && rem.remindAtIso
                                  ? `Scheduled (${formatGhanaDateTime(rem.remindAtIso)})`
                                  : 'Delivered'}
                              </span>
                            </div>
                            <p className="font-semibold text-sm text-brand-navy mt-0.5">
                              {rem.subject} — {rem.lessonTitle}
                            </p>
                            <p className="text-xs text-brand-navy/60 tabular-nums mt-0.5">
                              Teachers ({rem.teacherCount} account(s): {teacherNames.join(', ')}) · Students (
                              {rem.studentCount} unlocked/enrolled) · Read by {readByUserIds.length}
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

                        <div className="grid md:grid-cols-2 gap-3 text-xs">
                          <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10 space-y-1">
                            <p className="font-semibold text-brand-navy">Teacher Reminder Copy</p>
                            <p className="text-brand-navy/75 leading-relaxed">{rem.teacherReminderMessage}</p>
                          </div>
                          <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10 space-y-1">
                            <p className="font-semibold text-brand-navy">Student Reminder Copy</p>
                            <p className="text-brand-navy/75 leading-relaxed">{rem.studentReminderMessage}</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <Link
                            to={roomHref}
                            className="inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-gold"
                          >
                            <Video className="w-3.5 h-3.5" /> Enter Virtual Classroom
                          </Link>
                          <Link
                            to={audioHref}
                            className="inline-flex items-center gap-1 font-semibold text-brand-navy/75 hover:text-brand-gold"
                          >
                            <Headphones className="w-3.5 h-3.5 text-brand-gold" /> Audio-Only
                          </Link>
                          {mailtoHref && (
                            <a
                              href={mailtoHref}
                              className="inline-flex items-center gap-1 font-semibold text-brand-gold hover:underline"
                            >
                              <Mail className="w-3.5 h-3.5" /> Email All ({recipientEmails.length})
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Optional Admin AI Voice & Timetable Classroom Assistant */}
            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-brand-gold" />
                  <div>
                    <h3 className="font-serif text-lg font-bold text-brand-navy">
                      AI Voice &amp; Weekly Timetable Classroom Assistant (Admin)
                    </h3>
                    <p className="text-xs text-brand-navy/65">
                      Command the AI by voice or text to schedule B.H.G Virtual Classrooms directly from the Weekly
                      Timetable.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAiAssistant((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy"
                >
                  {showAiAssistant ? (
                    <>
                      <ChevronUp className="w-4 h-4" /> Hide AI Assistant
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" /> Open AI Voice Assistant
                    </>
                  )}
                </button>
              </div>

              {showAiAssistant && (
                <div className="pt-4 border-t border-brand-navy/10 grid lg:grid-cols-12 gap-8">
                  <form onSubmit={handleRunAiClassroomCommand} className="lg:col-span-5 space-y-4">
                    <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/15 space-y-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-navy/70 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-brand-gold" /> Trigger Weekly Timetable Day
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          ['Today', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
                        ).map((dayBtn) => (
                          <button
                            key={dayBtn}
                            type="button"
                            disabled={aiLoading || isRecordingVoice || voiceTranscribing}
                            onClick={() => handleTriggerTimetableDay(dayBtn)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                              dayBtn === 'Today'
                                ? 'bg-brand-navy hover:bg-brand-gold text-white'
                                : 'bg-white border border-brand-navy/20 hover:border-brand-gold text-brand-navy'
                            }`}
                          >
                            {dayBtn}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-brand-navy">Optional Course Scope</span>
                      <select
                        value={aiFilterCourseId}
                        onChange={(e) => setAiFilterCourseId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                      >
                        <option value="">All Courses &amp; Weekly Timetable Slots</option>
                        {courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.level} · {c.subject} — {c.title}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-brand-navy">
                        Administrator AI Command (Text or Voice)
                      </span>
                      <textarea
                        required
                        rows={3}
                        value={aiCommand}
                        onChange={(e) => setAiCommand(e.target.value)}
                        placeholder="Speak, click a timetable day above, or type a virtual classroom scheduling command."
                        className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 text-sm"
                      />
                    </label>

                    <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-gold/40 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                          <Mic className="w-3.5 h-3.5 text-brand-gold" /> Voice Command
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-navy/75 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={voiceAutoRun}
                            onChange={(e) => setVoiceAutoRun(e.target.checked)}
                            className="rounded border-brand-navy/30"
                          />
                          Auto-run when stopped
                        </label>
                      </div>

                      {!isRecordingVoice ? (
                        <button
                          type="button"
                          disabled={voiceTranscribing || aiLoading}
                          onClick={handleStartVoiceRecording}
                          className="w-full inline-flex items-center justify-center gap-2 border border-brand-navy/25 bg-white hover:border-brand-gold text-brand-navy px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                        >
                          <Mic className="w-4 h-4 text-brand-gold" />
                          {voiceTranscribing ? 'Transcribing & Processing Voice Command...' : 'Speak Command'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStopVoiceRecording}
                          className="w-full inline-flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          Stop Recording ({recordingSeconds}s / 45s)
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={aiLoading || isRecordingVoice || voiceTranscribing}
                      className="w-full inline-flex items-center justify-center gap-2 bg-brand-navy hover:bg-brand-gold disabled:opacity-60 text-white px-5 py-3 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Sparkles className="w-4 h-4" />
                      {aiLoading ? 'Creating Virtual Classrooms & Dispatching...' : 'Run AI Command'}
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-4">
                    {aiResult ? (
                      <div className="p-5 rounded-xl bg-brand-offwhite border border-brand-gold/40 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-3">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                              Latest AI Execution Summary
                            </p>
                            <p className="text-sm font-medium text-brand-navy mt-1">{aiResult.summary}</p>
                          </div>
                          <button
                            type="button"
                            disabled={speakingSummary}
                            onClick={() => handleSpeakSummary(aiResult.summary)}
                            className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy disabled:opacity-60"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-brand-gold" />
                            {speakingSummary ? 'Speaking...' : 'Read Aloud'}
                          </button>
                        </div>
                        <p className="text-xs text-brand-navy/70">
                          Created {aiResult.updatedLessons.length} B.H.G Virtual Classroom(s) and notified{' '}
                          {aiResult.recipientsNotified} registered account(s). They appear in your B.H.G Virtual
                          Classrooms list above.
                        </p>
                      </div>
                    ) : (
                      <div className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-xs text-brand-navy/70">
                        Trigger a timetable day or speak a voice command on the left to automatically schedule B.H.G
                        Virtual Classrooms from your weekly timetable.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Direct Student Enrollment Modal (Admin Only) */}
        {isAdmin && (
          <DirectStudentEnrollModal
            open={showDirectEnrollModal}
            courses={courses}
            onClose={() => setShowDirectEnrollModal(false)}
            onCreated={async (createdStudent) => {
              await loadAll();
              setNotice(`Enrolled ${createdStudent.name} (${createdStudent.studentCode || createdStudent.email}).`);
            }}
            onOpenStudentProfile={(studentId) => setActiveStudentId(studentId)}
          />
        )}

        {/* Administrator Credential Security & Passcode Rotation Modal (Admin Only) */}
        {isAdmin && (
          <AdminSecurityModal
            open={showSecurityModal}
            onClose={() => setShowSecurityModal(false)}
            onPasscodeRotated={async (token, nextUser, message) => {
              await establishSession(token, nextUser);
              setNotice(message);
              await loadAll();
            }}
          />
        )}

        {/* Full Student Profile & Access Drawer (Admin Only) */}
        {isAdmin && (
          <StudentProfileDrawer
            student={
              activeStudentId
                ? (registrationCentre?.students ?? studentAccounts).find((s) => s.id === activeStudentId) || null
                : null
            }
            courses={courses}
            enrollments={registrationCentre?.enrollments ?? []}
            payments={registrationCentre?.payments ?? adminPayments}
            admissions={registrationCentre?.admissions ?? admissions}
            documents={registrationCentre?.documents ?? []}
            onClose={() => setActiveStudentId(null)}
            onRefresh={loadAll}
            onPreviewDocument={async (doc) => {
              try {
                if (drawerPreviewDoc?.objectUrl) {
                  URL.revokeObjectURL(drawerPreviewDoc.objectUrl);
                }
                const { blob, contentType } = await api.fetchProtectedDocumentBlob(doc.downloadPath, true);
                const objectUrl = URL.createObjectURL(blob);
                setDrawerPreviewDoc({ entry: doc, objectUrl, contentType });
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to preview document.');
              }
            }}
          />
        )}

        {/* Safe Document Preview Modal for StudentProfileDrawer */}
        {drawerPreviewDoc && (
          <div
            className="fixed inset-0 z-[60] bg-brand-navy/75 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-4xl h-[85vh] bg-white rounded-2xl border border-brand-navy/15 shadow-2xl flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 bg-brand-offwhite border-b border-brand-navy/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-brand-navy truncate">{drawerPreviewDoc.entry.originalName}</p>
                  <p className="text-[11px] text-brand-navy/60">
                    {drawerPreviewDoc.entry.applicantName} · {drawerPreviewDoc.contentType}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      api.downloadProtectedDocument(
                        drawerPreviewDoc.entry.downloadPath,
                        drawerPreviewDoc.entry.originalName
                      )
                    }
                    className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3 py-1.5 rounded-lg text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(drawerPreviewDoc.objectUrl);
                      setDrawerPreviewDoc(null);
                    }}
                    className="p-1.5 rounded-lg hover:bg-brand-navy/10"
                    aria-label="Close document preview"
                  >
                    <X className="w-4 h-4 text-brand-navy" />
                  </button>
                </div>
              </div>
              <div className="flex-1 bg-brand-offwhite overflow-auto flex items-center justify-center p-4">
                {drawerPreviewDoc.contentType.startsWith('image/') ? (
                  <img
                    src={drawerPreviewDoc.objectUrl}
                    alt={drawerPreviewDoc.entry.originalName}
                    className="max-w-full max-h-full object-contain rounded-lg border border-brand-navy/10 bg-white"
                  />
                ) : (
                  <iframe
                    src={drawerPreviewDoc.objectUrl}
                    title={drawerPreviewDoc.entry.originalName}
                    className="w-full h-full rounded-lg border border-brand-navy/10 bg-white"
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
