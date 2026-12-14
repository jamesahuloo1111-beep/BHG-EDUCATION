import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  GraduationCap,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  AdminSchedulingOverviewResponse,
  AdminSchedulingStudentRow,
  AdminSchedulingTeacherRow,
  ClassScheduleRecord,
  LevelTrack,
  ScheduleConflictItem,
  ScheduleMeetingPlatform,
  SchedulingCatalogSubject,
} from '../../types/lms';

type HubSection = 'overview' | 'students' | 'teachers' | 'schedules' | 'requests';
type ScheduleFilterMode = 'all' | 'upcoming' | 'needs_teacher' | 'cancelled';

const SECTION_ORDER = [
  'Upper Primary',
  'JHS Core Subjects',
  'JHS Elective Subjects',
  'WASSCE / SHS Core Subjects',
  'WASSCE General Science',
  'WASSCE General Arts',
  'WASSCE Business',
  'WASSCE Elective Subjects',
];

const CLASS_SUGGESTIONS: Record<LevelTrack, string[]> = {
  'Upper Primary': ['Basic 4', 'Basic 5', 'Basic 6', 'Upper Primary Combined'],
  'JHS / BECE': ['JHS 1', 'JHS 2', 'JHS 3', 'JHS / BECE Candidates'],
  'SHS / WASSCE': [
    'SHS 1',
    'SHS 2',
    'SHS 3',
    'SHS 3 General Science',
    'SHS 3 General Arts',
    'SHS 3 Business',
    'WASSCE Candidates',
  ],
};

const PLATFORMS: ScheduleMeetingPlatform[] = [
  'Google Meet',
  'Zoom',
  'Microsoft Teams',
  'B.H.G Virtual Classroom',
  'Other',
];

function getTodayGhanaIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Accra' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export const AdminEnrollmentScheduleHub: React.FC = () => {
  const [data, setData] = useState<AdminSchedulingOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [section, setSection] = useState<HubSection>('overview');
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilterMode>('all');
  const [onlyTeachersWithLessons, setOnlyTeachersWithLessons] = useState(false);

  // Student search & enrollment drawer
  const [studentSearch, setStudentSearch] = useState('');
  const [showPendingStudents, setShowPendingStudents] = useState(false);
  const [activeStudent, setActiveStudent] = useState<AdminSchedulingStudentRow | null>(null);
  const [selectedStudentSubjectKeys, setSelectedStudentSubjectKeys] = useState<string[]>([]);
  const [studentSubjectFilterLevel, setStudentSubjectFilterLevel] = useState<string>('ALL');
  const [savingStudentEnrollments, setSavingStudentEnrollments] = useState(false);

  // Teacher assignment state
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherAddSubjectMap, setTeacherAddSubjectMap] = useState<Record<string, string>>({});
  const [assigningTeacherId, setAssigningTeacherId] = useState('');

  // Create / Edit Class Schedule form state
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [schedLevel, setSchedLevel] = useState<LevelTrack>('JHS / BECE');
  const [schedClassName, setSchedClassName] = useState('JHS 2');
  const [schedSubjectKey, setSchedSubjectKey] = useState('');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedTeacherId, setSchedTeacherId] = useState('');
  const [schedDate, setSchedDate] = useState(getTodayGhanaIso());
  const [schedStartTime, setSchedStartTime] = useState('16:00');
  const [schedEndTime, setSchedEndTime] = useState('17:00');
  const [schedPlatform, setSchedPlatform] = useState<ScheduleMeetingPlatform>('Google Meet');
  const [schedMeetingLink, setSchedMeetingLink] = useState('');
  const [schedDescription, setSchedDescription] = useState('');
  const [schedInstructions, setSchedInstructions] = useState('');
  const [schedAllowNotes, setSchedAllowNotes] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [checkingConflicts, setCheckingConflicts] = useState(false);
  const [detectedConflicts, setDetectedConflicts] = useState<ScheduleConflictItem[]>([]);

  // Cancel schedule modal
  const [cancellingSchedule, setCancellingSchedule] = useState<ClassScheduleRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Resolve teacher change request state
  const [resolvingRequestId, setResolvingRequestId] = useState('');
  const [requestNoteMap, setRequestNoteMap] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminSchedulingOverview();
      setData(res);
      if (activeStudent) {
        const refreshed =
          res.approvedStudents.find((s) => s.id === activeStudent.id) ||
          res.pendingStudents.find((s) => s.id === activeStudent.id) ||
          null;
        setActiveStudent(refreshed);
        if (refreshed) {
          setSelectedStudentSubjectKeys(refreshed.enrollments.map((e) => e.subjectKey));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load enrollment and scheduling overview.');
    } finally {
      setLoading(false);
    }
  }, [activeStudent?.id]);

  useEffect(() => {
    void loadData();
  }, []);

  const groupedCatalog = useMemo(() => {
    const items = data?.catalogSubjects || [];
    const groups = new Map<string, SchedulingCatalogSubject[]>();
    for (const s of items) {
      const list = groups.get(s.sectionLabel) || [];
      list.push(s);
      groups.set(s.sectionLabel, list);
    }
    return SECTION_ORDER.filter((label) => groups.has(label)).map((label) => ({
      label,
      subjects: groups.get(label) || [],
    }));
  }, [data?.catalogSubjects]);

  const subjectsForScheduleLevel = useMemo(() => {
    return (data?.catalogSubjects || []).filter((s) => s.level === schedLevel);
  }, [data?.catalogSubjects, schedLevel]);

  // Keep schedSubjectKey valid when level changes
  useEffect(() => {
    if (!editingScheduleId && subjectsForScheduleLevel.length > 0) {
      if (!subjectsForScheduleLevel.some((s) => s.subjectKey === schedSubjectKey)) {
        setSchedSubjectKey(subjectsForScheduleLevel[0].subjectKey);
      }
    }
  }, [subjectsForScheduleLevel, schedSubjectKey, editingScheduleId]);

  // Verified teachers authorized specifically for the currently selected schedule subject
  const eligibleTeachersForSelectedSubject = useMemo(() => {
    if (!data || !schedSubjectKey) return [];
    return data.verifiedTeachers.filter((t) =>
      t.authorizedSubjects.some((s) => s.subjectKey === schedSubjectKey)
    );
  }, [data, schedSubjectKey]);

  // Keep selected teacher valid when subject changes
  useEffect(() => {
    if (
      schedTeacherId &&
      !eligibleTeachersForSelectedSubject.some((t) => t.id === schedTeacherId)
    ) {
      setSchedTeacherId('');
    }
  }, [eligibleTeachersForSelectedSubject, schedTeacherId]);

  const filteredApprovedStudents = useMemo(() => {
    const list = showPendingStudents ? data?.pendingStudents || [] : data?.approvedStudents || [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.gradeLevel.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q)
    );
  }, [data, showPendingStudents, studentSearch]);

  const filteredVerifiedTeachers = useMemo(() => {
    let list = data?.verifiedTeachers || [];
    if (onlyTeachersWithLessons) {
      list = list.filter((t) => t.assignedLessonsCount > 0);
    }
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.authorizedSubjects.some((s) => s.subjectName.toLowerCase().includes(q))
    );
  }, [data, teacherSearch, onlyTeachersWithLessons]);

  const filteredSchedules = useMemo(() => {
    const list = data?.schedules || [];
    const nowMs = Date.now();
    if (scheduleFilter === 'upcoming') {
      return list.filter((s) => s.status === 'published' && Date.parse(s.endTimeIso) >= nowMs);
    }
    if (scheduleFilter === 'cancelled') {
      return list.filter((s) => s.status === 'cancelled');
    }
    if (scheduleFilter === 'needs_teacher') {
      const verifiedIds = new Set((data?.verifiedTeachers || []).map((t) => t.id));
      return list.filter((s) => s.status !== 'cancelled' && (!s.teacherId || !verifiedIds.has(s.teacherId)));
    }
    return list;
  }, [data, scheduleFilter]);

  const openStudentEnrollmentDrawer = (student: AdminSchedulingStudentRow) => {
    setActiveStudent(student);
    setSelectedStudentSubjectKeys(student.enrollments.map((e) => e.subjectKey));
    setError('');
    setNotice('');
  };

  const toggleStudentSubjectKey = (subjectKey: string) => {
    setSelectedStudentSubjectKeys((prev) =>
      prev.includes(subjectKey) ? prev.filter((k) => k !== subjectKey) : [...prev, subjectKey]
    );
  };

  const handleSaveStudentEnrollments = async () => {
    if (!activeStudent) return;
    setSavingStudentEnrollments(true);
    setError('');
    setNotice('');
    try {
      const res = await api.updateStudentSubjectEnrollments(
        activeStudent.id,
        selectedStudentSubjectKeys
      );
      setNotice(
        `Saved subject enrollment for ${activeStudent.name} (${res.enrollments.length} active subject${res.enrollments.length === 1 ? '' : 's'}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save student subject enrollments.');
    } finally {
      setSavingStudentEnrollments(false);
    }
  };

  const handleApprovePendingStudent = async (student: AdminSchedulingStudentRow) => {
    setError('');
    setNotice('');
    try {
      await api.approveStudentForEnrollment(student.id);
      setNotice(`${student.name} is now approved and eligible for subject enrollment.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve student.');
    }
  };

  const handleRemoveSingleEnrollment = async (studentId: string, enrollmentId: string, subjectName: string) => {
    setError('');
    setNotice('');
    try {
      await api.removeStudentSubjectEnrollment(studentId, enrollmentId);
      setNotice(`Removed ${subjectName} from student enrollments.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove subject enrollment.');
    }
  };

  const handleAssignTeacherSubject = async (teacher: AdminSchedulingTeacherRow) => {
    const chosenKey =
      teacherAddSubjectMap[teacher.id] ||
      teacher.authorizedSubjects.find(
        (s) => !teacher.activeAssignments.some((a) => a.subjectKey === s.subjectKey)
      )?.subjectKey ||
      '';
    if (!chosenKey) {
      setError(`No additional authorized subjects available to assign for ${teacher.name}.`);
      return;
    }
    setAssigningTeacherId(teacher.id);
    setError('');
    setNotice('');
    try {
      const res = await api.createTeacherSubjectAssignment(teacher.id, chosenKey);
      setNotice(`Assigned ${teacher.name} to teach ${res.assignment.subjectName} (${res.assignment.level}).`);
      setTeacherAddSubjectMap((prev) => ({ ...prev, [teacher.id]: '' }));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign teacher to subject.');
    } finally {
      setAssigningTeacherId('');
    }
  };

  const handleRemoveTeacherAssignment = async (assignmentId: string, label: string) => {
    setError('');
    setNotice('');
    try {
      await api.removeTeacherSubjectAssignment(assignmentId);
      setNotice(`Removed teaching assignment: ${label}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove teacher assignment.');
    }
  };

  const resetScheduleForm = () => {
    setEditingScheduleId(null);
    setSchedTitle('');
    setSchedTeacherId('');
    setSchedDescription('');
    setSchedInstructions('');
    setSchedMeetingLink('');
    setDetectedConflicts([]);
  };

  const startEditingSchedule = (schedule: ClassScheduleRecord) => {
    setEditingScheduleId(schedule.id);
    setSchedLevel(schedule.level);
    setSchedClassName(schedule.className);
    setSchedSubjectKey(schedule.subjectKey);
    setSchedTitle(schedule.title);
    setSchedTeacherId(schedule.teacherId);
    setSchedDate(schedule.scheduledDate);
    setSchedStartTime(schedule.startTime);
    setSchedEndTime(schedule.endTime);
    setSchedPlatform(schedule.meetingPlatform);
    setSchedMeetingLink(schedule.meetingLink);
    setSchedDescription(schedule.description || '');
    setSchedInstructions(schedule.instructions || '');
    setSchedAllowNotes(schedule.allowTeacherNotes);
    setDetectedConflicts([]);
    setSection('schedules');
    setNotice(`Editing "${schedule.title}". You may update timing, link, or reassign to another verified subject teacher.`);
  };

  const handleCheckConflicts = async () => {
    if (!schedTeacherId || !schedDate || !schedStartTime || !schedEndTime) {
      setError('Select a subject, assigned teacher, date, start time, and end time to check conflicts.');
      return;
    }
    setCheckingConflicts(true);
    setError('');
    try {
      const res = await api.checkClassScheduleConflicts({
        teacherId: schedTeacherId,
        level: schedLevel,
        className: schedClassName,
        subjectKey: schedSubjectKey,
        scheduledDate: schedDate,
        startTime: schedStartTime,
        endTime: schedEndTime,
        meetingLink:
          schedMeetingLink.trim() || (schedPlatform === 'B.H.G Virtual Classroom' ? '/classroom' : ''),
        excludeScheduleId: editingScheduleId || undefined,
      });
      setDetectedConflicts(res.conflicts);
      if (!res.hasConflict) {
        setNotice('No schedule conflicts detected. This lesson is safe to publish.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run conflict check.');
    } finally {
      setCheckingConflicts(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setDetectedConflicts([]);

    if (!schedTeacherId) {
      setError('A verified teacher authorized for the selected subject is required before publishing.');
      return;
    }
    const effectiveLink =
      schedMeetingLink.trim() || (schedPlatform === 'B.H.G Virtual Classroom' ? '/classroom' : '');
    if (!effectiveLink) {
      setError('Provide a meeting link (e.g. https://meet.google.com/...) before publishing.');
      return;
    }

    setSavingSchedule(true);
    try {
      // Run conflict check first so admin receives full conflict breakdown
      const conflictRes = await api.checkClassScheduleConflicts({
        teacherId: schedTeacherId,
        level: schedLevel,
        className: schedClassName,
        subjectKey: schedSubjectKey,
        scheduledDate: schedDate,
        startTime: schedStartTime,
        endTime: schedEndTime,
        meetingLink: effectiveLink,
        excludeScheduleId: editingScheduleId || undefined,
      });
      if (conflictRes.hasConflict) {
        setDetectedConflicts(conflictRes.conflicts);
        setError(
          `Publishing blocked by ${conflictRes.conflicts.length} schedule conflict(s). Resolve the conflict before publishing.`
        );
        setSavingSchedule(false);
        return;
      }

      if (editingScheduleId) {
        const res = await api.updateClassSchedule(editingScheduleId, {
          className: schedClassName,
          title: schedTitle,
          description: schedDescription,
          instructions: schedInstructions,
          teacherId: schedTeacherId,
          scheduledDate: schedDate,
          startTime: schedStartTime,
          endTime: schedEndTime,
          meetingPlatform: schedPlatform,
          meetingLink: effectiveLink,
          allowTeacherNotes: schedAllowNotes,
        });
        setNotice(
          res.teacherChanged
            ? `Updated "${res.schedule.title}" and reassigned teacher to ${res.schedule.teacherName}. Previous teacher's access was revoked and all affected users were notified.`
            : `Updated class schedule "${res.schedule.title}" and notified affected users.`
        );
      } else {
        const res = await api.createClassSchedule({
          subjectKey: schedSubjectKey,
          className: schedClassName,
          title: schedTitle,
          description: schedDescription,
          instructions: schedInstructions,
          teacherId: schedTeacherId,
          scheduledDate: schedDate,
          startTime: schedStartTime,
          endTime: schedEndTime,
          meetingPlatform: schedPlatform,
          meetingLink: effectiveLink,
          allowTeacherNotes: schedAllowNotes,
        });
        setNotice(
          `Published "${res.schedule.title}" with ${res.schedule.teacherName}. Automatically notified the teacher and ${res.notifiedStudentsCount} enrolled student(s).`
        );
      }
      resetScheduleForm();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save class schedule.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleConfirmCancelSchedule = async () => {
    if (!cancellingSchedule) return;
    setError('');
    setNotice('');
    try {
      const res = await api.cancelClassSchedule(
        cancellingSchedule.id,
        cancelReason.trim() || 'Cancelled by B.H.G Administration'
      );
      setNotice(
        `Cancelled "${cancellingSchedule.title}". Notified ${cancellingSchedule.teacherName} and ${res.notifiedStudentsCount} enrolled student(s).`
      );
      setCancellingSchedule(null);
      setCancelReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel class schedule.');
    }
  };

  const handleResolveChangeRequest = async (
    requestId: string,
    decision: 'approved' | 'declined',
    applyRequestedTime: boolean
  ) => {
    setResolvingRequestId(requestId);
    setError('');
    setNotice('');
    try {
      await api.resolveScheduleChangeRequest(requestId, {
        decision,
        adminResponseNote: requestNoteMap[requestId] || '',
        applyRequestedTime,
      });
      setNotice(
        decision === 'approved'
          ? 'Schedule change request approved and teacher notified.'
          : 'Schedule change request declined and teacher notified.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve schedule change request.');
    } finally {
      setResolvingRequestId('');
    }
  };

  const handleMarkAllAdminNotifsRead = async () => {
    try {
      await api.markAllScheduleNotificationsRead();
      await loadData();
    } catch {
      // ignore non-critical error
    }
  };

  const summary = data?.summary;
  const unreadAdminNotifs = (data?.notifications || []).filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      {/* Header & Section Switcher */}
      <div className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-gold">
              B.H.G Academic Operations
            </p>
            <h2 className="font-serif text-2xl font-bold text-brand-navy mt-0.5">
              Student Enrollment, Teacher Assignment &amp; Class Scheduling
            </h2>
            <p className="text-xs text-brand-navy/65 mt-1 max-w-3xl">
              Enroll approved students into structured B.H.G subjects, assign verified teachers only to their
              authorized subjects, and publish conflict-checked class schedules with automatic notifications.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Data
          </button>
        </div>

        {/* Sub-navigation tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-brand-navy/10">
          {(
            [
              { id: 'overview', label: 'Administrator Overview', icon: GraduationCap },
              {
                id: 'students',
                label: `Approved Students (${summary?.totalApprovedStudents ?? 0})`,
                icon: Users,
              },
              {
                id: 'teachers',
                label: `Teacher Assignment (${summary?.totalVerifiedTeachers ?? 0})`,
                icon: UserCheck,
              },
              {
                id: 'schedules',
                label: `Class Schedule Management (${summary?.totalScheduledLessons ?? 0})`,
                icon: Calendar,
              },
              {
                id: 'requests',
                label: `Change Requests & Alerts (${(summary?.pendingChangeRequestsCount ?? 0) + unreadAdminNotifs})`,
                icon: Bell,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                if (item.id === 'teachers') setOnlyTeachersWithLessons(false);
                if (item.id === 'schedules') setScheduleFilter('all');
              }}
              className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                section === item.id
                  ? 'bg-brand-navy text-white'
                  : 'bg-brand-offwhite text-brand-navy/75 hover:text-brand-navy hover:bg-brand-navy/5'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 hover:text-emerald-950">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-red-600 hover:text-red-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* =====================================================================
          CLICKABLE 8-CARD ADMINISTRATOR OVERVIEW KPI SUMMARY
         ===================================================================== */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => {
            setShowPendingStudents(false);
            setSection('students');
          }}
          className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Approved Students</span>
            <Users className="w-4 h-4 text-brand-gold shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.totalApprovedStudents ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">
            {summary?.pendingStudentsCount ? `${summary.pendingStudentsCount} awaiting approval` : 'Click to manage'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setOnlyTeachersWithLessons(false);
            setSection('teachers');
          }}
          className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Verified Teachers</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.totalVerifiedTeachers ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">Eligible for assignment</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowPendingStudents(false);
            setSection('students');
          }}
          className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Available Subjects</span>
            <BookOpen className="w-4 h-4 text-brand-gold shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.totalAvailableSubjects ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">Upper Primary, JHS &amp; WASSCE</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowPendingStudents(false);
            setSection('students');
          }}
          className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Subject Enrollments</span>
            <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.totalStudentSubjectEnrollments ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">Active student-subject links</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setScheduleFilter('all');
            setSection('schedules');
          }}
          className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Scheduled Lessons</span>
            <Calendar className="w-4 h-4 text-brand-gold shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.totalScheduledLessons ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">All active schedules</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setScheduleFilter('upcoming');
            setSection('schedules');
          }}
          className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Upcoming Lessons</span>
            <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.upcomingLessonsCount ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">Published &amp; upcoming</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setOnlyTeachersWithLessons(true);
            setSection('teachers');
          }}
          className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Teachers With Lessons</span>
            <UserCheck className="w-4 h-4 text-brand-gold shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.teachersWithAssignedLessonsCount ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">Click to filter teachers</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setScheduleFilter('needs_teacher');
            setSection('schedules');
          }}
          className={`text-left bg-white rounded-xl border p-4 transition-colors ${
            (summary?.lessonsRequiringTeacherCount ?? 0) > 0
              ? 'border-amber-400 bg-amber-50/40'
              : 'border-brand-navy/10 hover:border-brand-gold'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-brand-navy/65">Needing Teacher</span>
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-1 tabular-nums">
            {loading ? '—' : summary?.lessonsRequiringTeacherCount ?? 0}
          </p>
          <p className="text-[11px] text-brand-navy/55 mt-0.5">Lessons requiring assignment</p>
        </button>
      </div>

      {/* =====================================================================
          SECTION 1: OVERVIEW SNAPSHOT
         ===================================================================== */}
      {section === 'overview' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Quick Actions & Upcoming Schedules */}
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-brand-navy">Upcoming Scheduled Classes</h3>
              <button
                type="button"
                onClick={() => setSection('schedules')}
                className="text-xs font-semibold text-brand-gold hover:underline"
              >
                + Schedule New Lesson
              </button>
            </div>
            {(data?.schedules || []).filter((s) => s.status === 'published').length === 0 ? (
              <p className="text-sm text-brand-navy/60 py-6 text-center bg-brand-offwhite rounded-lg">
                No published class schedules yet. Open <strong>Class Schedule Management</strong> to publish
                your first lesson.
              </p>
            ) : (
              <div className="divide-y divide-brand-navy/10">
                {(data?.schedules || [])
                  .filter((s) => s.status === 'published')
                  .slice(0, 6)
                  .map((s) => (
                    <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-brand-gold">
                          {s.subjectName} · {s.className} · {s.scheduledDate} ({s.startTime}–{s.endTime})
                        </p>
                        <p className="text-sm font-semibold text-brand-navy truncate">{s.title}</p>
                        <p className="text-xs text-brand-navy/65">
                          Teacher: <strong className="text-brand-navy">{s.teacherName}</strong> ·{' '}
                          {s.enrolledStudentCount} enrolled student(s) · {s.meetingPlatform}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => startEditingSchedule(s)}
                        className="text-xs font-semibold text-brand-navy border border-brand-navy/20 hover:border-brand-gold px-2.5 py-1.5 rounded-lg"
                      >
                        Manage
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Pending Change Requests & Recent Schedule Notifications */}
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-brand-navy">
                Teacher Change Requests &amp; Schedule Alerts
              </h3>
              <button
                type="button"
                onClick={() => setSection('requests')}
                className="text-xs font-semibold text-brand-gold hover:underline"
              >
                View All
              </button>
            </div>
            {(data?.changeRequests || []).filter((r) => r.status === 'pending').length > 0 && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">
                  {(data?.changeRequests || []).filter((r) => r.status === 'pending').length} pending teacher
                  schedule change request(s) awaiting your decision.
                </p>
              </div>
            )}
            {(data?.notifications || []).length === 0 ? (
              <p className="text-sm text-brand-navy/60 py-6 text-center bg-brand-offwhite rounded-lg">
                Automatic alerts for teacher assignments, published lessons, and change requests will appear here.
              </p>
            ) : (
              <div className="divide-y divide-brand-navy/10 max-h-72 overflow-y-auto">
                {(data?.notifications || []).slice(0, 8).map((n) => (
                  <div key={n.id} className="py-2.5 space-y-0.5">
                    <p className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                      {!n.read && <span className="w-2 h-2 rounded-full bg-brand-gold shrink-0" />}
                      {n.title}
                    </p>
                    <p className="text-xs text-brand-navy/65">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 2: APPROVED STUDENTS & MULTI-SUBJECT ENROLLMENT
         ===================================================================== */}
      {section === 'students' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-brand-navy">
                  {showPendingStudents ? 'Pending / Suspended Students' : 'APPROVED STUDENTS'}
                </h3>
                <p className="text-xs text-brand-navy/65 mt-0.5">
                  Only approved students are eligible for normal subject enrollment. Select any approved student
                  to assign multiple subjects across Upper Primary, JHS, and WASSCE tracks.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPendingStudents(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    !showPendingStudents
                      ? 'bg-brand-navy text-white'
                      : 'border border-brand-navy/20 text-brand-navy'
                  }`}
                >
                  Approved ({data?.approvedStudents.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setShowPendingStudents(true)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    showPendingStudents
                      ? 'bg-amber-600 text-white'
                      : 'border border-brand-navy/20 text-brand-navy'
                  }`}
                >
                  Awaiting Approval ({data?.pendingStudents.length ?? 0})
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-brand-navy/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search students by full name, email address, student ID, or class level..."
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-brand-navy/20 text-sm text-brand-navy focus:outline-none focus:border-brand-gold"
              />
            </div>

            {filteredApprovedStudents.length === 0 ? (
              <p className="text-sm text-brand-navy/60 text-center py-8 bg-brand-offwhite rounded-lg">
                No students match your current filter.
              </p>
            ) : (
              <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl overflow-hidden">
                {filteredApprovedStudents.map((student) => (
                  <div
                    key={student.id}
                    className="p-4 bg-white hover:bg-brand-offwhite/40 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm text-brand-navy">{student.name}</p>
                        <span className="font-mono text-[11px] text-brand-navy/60">{student.studentCode}</span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                            student.isApproved
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {student.isApproved ? 'Approved' : student.admissionStatus}
                        </span>
                      </div>
                      <p className="text-xs text-brand-navy/65">
                        {student.email} · Level / Class:{' '}
                        <strong className="text-brand-navy">{student.gradeLevel}</strong>
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {student.enrollments.length === 0 ? (
                          <span className="text-xs italic text-brand-navy/50">No subjects enrolled yet</span>
                        ) : (
                          student.enrollments.map((enr) => (
                            <span
                              key={enr.id}
                              className="inline-flex items-center gap-1 text-[11px] bg-brand-offwhite border border-brand-navy/15 text-brand-navy px-2 py-0.5 rounded"
                            >
                              {enr.subjectName} ({enr.level.split(' ')[0]})
                              <button
                                type="button"
                                title={`Remove ${enr.subjectName}`}
                                onClick={() =>
                                  void handleRemoveSingleEnrollment(student.id, enr.id, enr.subjectName)
                                }
                                className="text-red-600 hover:text-red-800 ml-0.5"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {student.isApproved ? (
                        <button
                          type="button"
                          onClick={() => openStudentEnrollmentDrawer(student)}
                          className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <BookOpen className="w-3.5 h-3.5" /> Manage Subjects ({student.enrollments.length})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleApprovePendingStudent(student)}
                          className="min-h-10 inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve Student
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Student Profile & Multi-Subject Enrollment Editor Modal */}
          {activeStudent && (
            <div className="fixed inset-0 z-50 bg-brand-navy/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
              <div className="bg-white rounded-2xl border border-brand-navy/15 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="p-5 border-b border-brand-navy/10 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-gold">
                      Subject Enrollment Management
                    </p>
                    <h3 className="font-serif text-xl font-bold text-brand-navy mt-0.5">
                      {activeStudent.name} · {activeStudent.gradeLevel}
                    </h3>
                    <p className="text-xs text-brand-navy/65 mt-0.5">
                      {activeStudent.email} · {activeStudent.studentCode} · Selected:{' '}
                      <strong>{selectedStudentSubjectKeys.length} subject(s)</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveStudent(null)}
                    className="p-2 rounded-lg hover:bg-brand-offwhite text-brand-navy"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="px-5 py-3 bg-brand-offwhite border-b border-brand-navy/10 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-brand-navy/70">Filter Track:</span>
                  {['ALL', 'Upper Primary', 'JHS / BECE', 'SHS / WASSCE'].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setStudentSubjectFilterLevel(lvl)}
                      className={`px-2.5 py-1 rounded text-xs font-semibold ${
                        studentSubjectFilterLevel === lvl
                          ? 'bg-brand-navy text-white'
                          : 'bg-white border border-brand-navy/15 text-brand-navy'
                      }`}
                    >
                      {lvl === 'ALL' ? 'All B.H.G Levels' : lvl}
                    </button>
                  ))}
                </div>

                <div className="p-5 overflow-y-auto space-y-5 flex-1">
                  {groupedCatalog
                    .filter(
                      (g) =>
                        studentSubjectFilterLevel === 'ALL' ||
                        g.subjects.some((s) => s.level === studentSubjectFilterLevel)
                    )
                    .map((group) => (
                      <div key={group.label} className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-[0.12em] text-brand-gold">
                          {group.label}
                        </h4>
                        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2">
                          {group.subjects.map((subj) => {
                            const checked = selectedStudentSubjectKeys.includes(subj.subjectKey);
                            return (
                              <label
                                key={subj.subjectKey}
                                className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs transition-colors ${
                                  checked
                                    ? 'bg-brand-navy/5 border-brand-gold text-brand-navy font-semibold'
                                    : 'bg-white border-brand-navy/15 text-brand-navy/80 hover:border-brand-navy/35'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleStudentSubjectKey(subj.subjectKey)}
                                  className="mt-0.5 accent-brand-navy"
                                />
                                <span className="leading-snug">{subj.subjectName}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>

                <div className="p-4 sm:p-5 border-t border-brand-navy/10 bg-brand-offwhite flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-brand-navy/65">
                    Duplicate enrollments are automatically prevented. Changes sync immediately to Student My
                    Subjects &amp; My Class Schedule.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveStudent(null)}
                      className="px-4 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={savingStudentEnrollments}
                      onClick={() => void handleSaveStudentEnrollments()}
                      className="px-4 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      {savingStudentEnrollments ? 'Saving Enrollments...' : 'Save Subject Enrollments'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          SECTION 3: TEACHER ASSIGNMENT (VERIFIED TEACHERS & AUTHORIZED SUBJECTS ONLY)
         ===================================================================== */}
      {section === 'teachers' && (
        <div className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-serif text-xl font-bold text-brand-navy">TEACHER ASSIGNMENT</h3>
              <p className="text-xs text-brand-navy/65 mt-0.5">
                Only verified and approved teachers appear here. Each teacher can only be assigned to subjects
                they are qualified and authorized to teach.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-brand-navy cursor-pointer">
              <input
                type="checkbox"
                checked={onlyTeachersWithLessons}
                onChange={(e) => setOnlyTeachersWithLessons(e.target.checked)}
                className="accent-brand-navy"
              />
              Show only teachers with assigned lessons
            </label>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-brand-navy/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={teacherSearch}
              onChange={(e) => setTeacherSearch(e.target.value)}
              placeholder="Search verified teachers by name, email, or authorized subject..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-brand-navy/20 text-sm text-brand-navy focus:outline-none focus:border-brand-gold"
            />
          </div>

          {filteredVerifiedTeachers.length === 0 ? (
            <p className="text-sm text-brand-navy/60 text-center py-8 bg-brand-offwhite rounded-lg">
              No verified teachers match this filter. Approve teacher applications in the Teacher Applications
              tab first.
            </p>
          ) : (
            <div className="space-y-4">
              {filteredVerifiedTeachers.map((teacher) => {
                const assignableSubjects = teacher.authorizedSubjects.filter(
                  (s) => !teacher.activeAssignments.some((a) => a.subjectKey === s.subjectKey)
                );
                return (
                  <div
                    key={teacher.id}
                    className="p-4 sm:p-5 rounded-xl border border-brand-navy/12 bg-brand-offwhite/40 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-base text-brand-navy">{teacher.name}</h4>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded">
                            <ShieldCheck className="w-3 h-3" /> {teacher.teacherStatus}
                          </span>
                        </div>
                        <p className="text-xs text-brand-navy/65 mt-0.5">
                          {teacher.email} {teacher.phone ? `· ${teacher.phone}` : ''}
                        </p>
                      </div>
                      <div className="text-xs text-brand-navy/70 tabular-nums">
                        <strong>{teacher.assignedLessonsCount}</strong> scheduled lesson(s) ·{' '}
                        <strong>{teacher.upcomingLessonsCount}</strong> upcoming
                      </div>
                    </div>

                    {/* Authorized / Qualified Subjects */}
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-brand-navy/55">
                        Authorized / Qualified Subjects ({teacher.authorizedSubjects.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {teacher.authorizedSubjects.length === 0 ? (
                          <span className="text-xs italic text-amber-800">
                            No authorized subjects configured yet — assign subjects via Teacher Applications review.
                          </span>
                        ) : (
                          teacher.authorizedSubjects.map((s) => (
                            <span
                              key={s.subjectKey}
                              className="text-[11px] bg-white border border-brand-navy/15 text-brand-navy px-2 py-0.5 rounded"
                            >
                              {s.subjectName} · {s.level}
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Current Active Teaching Assignments */}
                    <div className="space-y-1.5 pt-1 border-t border-brand-navy/10">
                      <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-brand-gold">
                        Current Teaching Assignments ({teacher.activeAssignments.length})
                      </p>
                      {teacher.activeAssignments.length === 0 ? (
                        <p className="text-xs text-brand-navy/55">
                          No formal subject assignments added yet. Assign an authorized subject below.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {teacher.activeAssignments.map((a) => (
                            <span
                              key={a.id}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-navy text-white px-2.5 py-1 rounded-lg"
                            >
                              {a.subjectName} ({a.level})
                              <button
                                type="button"
                                title="Remove subject assignment"
                                onClick={() =>
                                  void handleRemoveTeacherAssignment(a.id, `${teacher.name} — ${a.subjectName}`)
                                }
                                className="text-brand-gold hover:text-white"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Assign Another Authorized Subject */}
                    {assignableSubjects.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <select
                          value={teacherAddSubjectMap[teacher.id] || assignableSubjects[0].subjectKey}
                          onChange={(e) =>
                            setTeacherAddSubjectMap((prev) => ({ ...prev, [teacher.id]: e.target.value }))
                          }
                          className="min-h-10 flex-1 min-w-52 px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs text-brand-navy"
                        >
                          {assignableSubjects.map((s) => (
                            <option key={s.subjectKey} value={s.subjectKey}>
                              {s.subjectName} — {s.level} ({s.sectionLabel})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={assigningTeacherId === teacher.id}
                          onClick={() => void handleAssignTeacherSubject(teacher)}
                          className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" /> Assign Subject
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

      {/* =====================================================================
          SECTION 4: CLASS SCHEDULE MANAGEMENT (REQUIRED TEACHER + CONFLICT CHECK)
         ===================================================================== */}
      {section === 'schedules' && (
        <div className="grid xl:grid-cols-12 gap-6 items-start">
          {/* Create / Edit Form */}
          <form
            onSubmit={handleSaveSchedule}
            className="xl:col-span-5 bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-brand-navy/10">
              <div>
                <h3 className="font-serif text-lg font-bold text-brand-navy">
                  {editingScheduleId ? 'Edit / Reassign Class Schedule' : 'Create Class Schedule'}
                </h3>
                <p className="text-xs text-brand-navy/60">
                  Every lesson requires an authorized verified teacher. Different lessons of the same subject
                  can be assigned to different teachers.
                </p>
              </div>
              {editingScheduleId && (
                <button
                  type="button"
                  onClick={resetScheduleForm}
                  className="text-xs font-semibold text-brand-navy/70 hover:text-brand-navy underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Academic Level</label>
                <select
                  value={schedLevel}
                  disabled={Boolean(editingScheduleId)}
                  onChange={(e) => {
                    const nextLvl = e.target.value as LevelTrack;
                    setSchedLevel(nextLvl);
                    setSchedClassName(CLASS_SUGGESTIONS[nextLvl][0]);
                  }}
                  className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy bg-white disabled:bg-brand-offwhite"
                >
                  <option value="Upper Primary">Upper Primary</option>
                  <option value="JHS / BECE">JHS / BECE</option>
                  <option value="SHS / WASSCE">SHS / WASSCE</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Class / Group</label>
                <input
                  type="text"
                  list="bhg-class-suggestions"
                  required
                  value={schedClassName}
                  onChange={(e) => setSchedClassName(e.target.value)}
                  placeholder="e.g. JHS 2, SHS 3 Science"
                  className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
                <datalist id="bhg-class-suggestions">
                  {CLASS_SUGGESTIONS[schedLevel].map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">Subject</label>
              <select
                required
                disabled={Boolean(editingScheduleId)}
                value={schedSubjectKey}
                onChange={(e) => setSchedSubjectKey(e.target.value)}
                className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy bg-white disabled:bg-brand-offwhite"
              >
                {subjectsForScheduleLevel.map((s) => (
                  <option key={s.subjectKey} value={s.subjectKey}>
                    {s.subjectName} — {s.sectionLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Assigned Verified Teacher (Required)
              </label>
              <select
                required
                value={schedTeacherId}
                onChange={(e) => setSchedTeacherId(e.target.value)}
                className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy bg-white"
              >
                <option value="">
                  {eligibleTeachersForSelectedSubject.length === 0
                    ? 'No verified teachers authorized for this subject'
                    : 'Select verified teacher for this lesson...'}
                </option>
                {eligibleTeachersForSelectedSubject.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.email})
                  </option>
                ))}
              </select>
              {eligibleTeachersForSelectedSubject.length === 0 && (
                <p className="text-[11px] text-amber-800 mt-1">
                  Approve a teacher qualified for this subject first — schedules cannot be published without a
                  valid verified teacher.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Lesson / Meeting Title
              </label>
              <input
                type="text"
                required
                value={schedTitle}
                onChange={(e) => setSchedTitle(e.target.value)}
                placeholder="e.g. Algebra Foundations & Word Problems"
                className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Date (Ghana)</label>
                <input
                  type="date"
                  required
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full min-h-10 px-2.5 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={schedStartTime}
                  onChange={(e) => setSchedStartTime(e.target.value)}
                  className="w-full min-h-10 px-2.5 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">End Time</label>
                <input
                  type="time"
                  required
                  value={schedEndTime}
                  onChange={(e) => setSchedEndTime(e.target.value)}
                  className="w-full min-h-10 px-2.5 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Meeting Platform</label>
                <select
                  value={schedPlatform}
                  onChange={(e) => setSchedPlatform(e.target.value as ScheduleMeetingPlatform)}
                  className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy bg-white"
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Meeting Link</label>
                <input
                  type="text"
                  required={schedPlatform !== 'B.H.G Virtual Classroom'}
                  value={schedMeetingLink}
                  onChange={(e) => setSchedMeetingLink(e.target.value)}
                  placeholder={
                    schedPlatform === 'B.H.G Virtual Classroom'
                      ? '/classroom (auto-filled)'
                      : 'https://meet.google.com/abc-defg-hij'
                  }
                  className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">Lesson Description</label>
              <textarea
                rows={2}
                value={schedDescription}
                onChange={(e) => setSchedDescription(e.target.value)}
                placeholder="Topics covered in this lesson..."
                className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Student &amp; Classroom Instructions
              </label>
              <textarea
                rows={2}
                value={schedInstructions}
                onChange={(e) => setSchedInstructions(e.target.value)}
                placeholder="Preparation materials, textbook pages, or join instructions..."
                className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-brand-navy cursor-pointer">
              <input
                type="checkbox"
                checked={schedAllowNotes}
                onChange={(e) => setSchedAllowNotes(e.target.checked)}
                className="accent-brand-navy"
              />
              Allow assigned teacher to add lesson notes &amp; attachments
            </label>

            {detectedConflicts.length > 0 && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-1.5">
                <p className="text-xs font-bold text-red-800 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> Schedule Conflict Detected
                </p>
                {detectedConflicts.map((c, idx) => (
                  <p key={`${c.conflictingScheduleId}-${idx}`} className="text-xs text-red-700">
                    • {c.reason}
                  </p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                disabled={checkingConflicts}
                onClick={() => void handleCheckConflicts()}
                className="min-h-10 px-3.5 py-2 rounded-lg border border-brand-navy/25 text-xs font-semibold text-brand-navy hover:border-brand-gold"
              >
                {checkingConflicts ? 'Checking...' : 'Check Conflicts'}
              </button>
              <button
                type="submit"
                disabled={savingSchedule || !schedTeacherId}
                className="min-h-10 flex-1 inline-flex items-center justify-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Calendar className="w-3.5 h-3.5" />
                {savingSchedule
                  ? 'Saving...'
                  : editingScheduleId
                    ? 'Save & Notify Changes'
                    : 'Publish Class Schedule'}
              </button>
            </div>
          </form>

          {/* Published Schedules Directory */}
          <div className="xl:col-span-7 bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-brand-navy/10">
              <h3 className="font-serif text-lg font-bold text-brand-navy">
                Scheduled Classes ({filteredSchedules.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'upcoming', label: 'Upcoming' },
                    { id: 'needs_teacher', label: 'Needs Teacher' },
                    { id: 'cancelled', label: 'Cancelled' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setScheduleFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                      scheduleFilter === f.id
                        ? 'bg-brand-navy text-white'
                        : 'bg-brand-offwhite text-brand-navy/70 hover:text-brand-navy'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredSchedules.length === 0 ? (
              <p className="text-sm text-brand-navy/60 text-center py-10 bg-brand-offwhite rounded-lg">
                No class schedules match this filter.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredSchedules.map((s) => (
                  <div
                    key={s.id}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      s.status === 'cancelled'
                        ? 'bg-red-50/40 border-red-200'
                        : 'bg-brand-offwhite/40 border-brand-navy/12'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-brand-gold tabular-nums">
                          {s.subjectName} · {s.className} ({s.level}) · {s.scheduledDate} · {s.startTime}–
                          {s.endTime} GMT
                        </p>
                        <h4 className="font-semibold text-sm text-brand-navy mt-0.5">{s.title}</h4>
                      </div>
                      <span
                        className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded ${
                          s.status === 'published'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : s.status === 'cancelled'
                              ? 'bg-red-100 text-red-800 border border-red-200'
                              : 'bg-brand-navy/10 text-brand-navy'
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>

                    <div className="text-xs text-brand-navy/75 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Teacher: <strong className="text-brand-navy">{s.teacherName}</strong>
                      </span>
                      <span>
                        Platform: <strong className="text-brand-navy">{s.meetingPlatform}</strong>
                      </span>
                      <span>
                        Enrolled Students: <strong className="text-brand-navy">{s.enrolledStudentCount}</strong>
                      </span>
                    </div>

                    {s.cancellationReason && (
                      <p className="text-xs text-red-700 bg-red-50 px-2.5 py-1.5 rounded border border-red-200">
                        Cancellation Reason: {s.cancellationReason}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-navy/10">
                      <a
                        href={s.meetingLink}
                        target={s.meetingLink.startsWith('/') ? undefined : '_blank'}
                        rel={s.meetingLink.startsWith('/') ? undefined : 'noopener noreferrer'}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                      >
                        <Video className="w-3.5 h-3.5" /> Open Meeting Link{' '}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEditingSchedule(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-gold"
                        >
                          <Edit3 className="w-3 h-3" /> Edit / Reassign Teacher
                        </button>
                        {s.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingSchedule(s);
                              setCancelReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <XCircle className="w-3 h-3" /> Cancel Class
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 5: TEACHER CHANGE REQUESTS & SCHEDULE NOTIFICATIONS
         ===================================================================== */}
      {section === 'requests' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold text-brand-navy">
              Teacher Schedule Change Requests ({data?.changeRequests.length ?? 0})
            </h3>
            {(data?.changeRequests || []).length === 0 ? (
              <p className="text-sm text-brand-navy/60 text-center py-8 bg-brand-offwhite rounded-lg">
                No schedule change requests submitted by teachers yet.
              </p>
            ) : (
              <div className="space-y-3">
                {(data?.changeRequests || []).map((reqItem) => (
                  <div
                    key={reqItem.id}
                    className="p-4 rounded-xl border border-brand-navy/12 bg-brand-offwhite/40 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-brand-gold">
                          {reqItem.subjectName} · {reqItem.className}
                        </p>
                        <p className="font-semibold text-sm text-brand-navy">{reqItem.scheduleTitle}</p>
                        <p className="text-xs text-brand-navy/65">
                          Requested by <strong>{reqItem.teacherName}</strong>
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded ${
                          reqItem.status === 'pending'
                            ? 'bg-amber-100 text-amber-800'
                            : reqItem.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {reqItem.status}
                      </span>
                    </div>
                    <p className="text-xs text-brand-navy/80">
                      Current: {reqItem.currentDate} ({reqItem.currentStartTime}–{reqItem.currentEndTime})
                      {reqItem.requestedDate && (
                        <>
                          {' '}
                          → Proposed:{' '}
                          <strong>
                            {reqItem.requestedDate} ({reqItem.requestedStartTime || reqItem.currentStartTime}–
                            {reqItem.requestedEndTime || reqItem.currentEndTime})
                          </strong>
                        </>
                      )}
                    </p>
                    <p className="text-xs text-brand-navy bg-white p-2.5 rounded border border-brand-navy/10">
                      Reason: {reqItem.reason}
                    </p>
                    {reqItem.status === 'pending' ? (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={requestNoteMap[reqItem.id] || ''}
                          onChange={(e) =>
                            setRequestNoteMap((prev) => ({ ...prev, [reqItem.id]: e.target.value }))
                          }
                          placeholder="Optional response note to teacher..."
                          className="w-full px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs text-brand-navy"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={resolvingRequestId === reqItem.id}
                            onClick={() => void handleResolveChangeRequest(reqItem.id, 'approved', true)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                          >
                            Approve &amp; Apply New Time
                          </button>
                          <button
                            type="button"
                            disabled={resolvingRequestId === reqItem.id}
                            onClick={() => void handleResolveChangeRequest(reqItem.id, 'declined', false)}
                            className="px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 text-xs font-semibold"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ) : (
                      reqItem.adminResponseNote && (
                        <p className="text-xs text-brand-navy/65">
                          Admin Note: {reqItem.adminResponseNote}
                        </p>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-brand-navy">
                Administrator Schedule Notifications ({data?.notifications.length ?? 0})
              </h3>
              {unreadAdminNotifs > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllAdminNotifsRead()}
                  className="text-xs font-semibold text-brand-gold hover:underline"
                >
                  Mark all read ({unreadAdminNotifs})
                </button>
              )}
            </div>
            {(data?.notifications || []).length === 0 ? (
              <p className="text-sm text-brand-navy/60 text-center py-8 bg-brand-offwhite rounded-lg">
                No schedule notifications yet.
              </p>
            ) : (
              <div className="divide-y divide-brand-navy/10 max-h-[32rem] overflow-y-auto">
                {(data?.notifications || []).map((n) => (
                  <div key={n.id} className="py-3 space-y-0.5">
                    <p className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                      {!n.read && <span className="w-2 h-2 rounded-full bg-brand-gold shrink-0" />}
                      {n.title}
                    </p>
                    <p className="text-xs text-brand-navy/70">{n.message}</p>
                    <p className="text-[11px] text-brand-navy/45">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancellingSchedule && (
        <div className="fixed inset-0 z-50 bg-brand-navy/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-brand-navy/15 shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-serif text-lg font-bold text-brand-navy">Cancel Scheduled Class</h4>
                <p className="text-xs text-brand-navy/65 mt-0.5">
                  "{cancellingSchedule.title}" ({cancellingSchedule.scheduledDate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancellingSchedule(null)}
                className="text-brand-navy/60 hover:text-brand-navy"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-brand-navy/75">
              Cancelling this lesson will immediately notify{' '}
              <strong>{cancellingSchedule.teacherName}</strong> and all enrolled{' '}
              <strong>{cancellingSchedule.subjectName}</strong> students.
            </p>
            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Cancellation Reason
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Explain why this class is cancelled or when it will be rescheduled..."
                className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancellingSchedule(null)}
                className="px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy"
              >
                Keep Schedule
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancelSchedule()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
