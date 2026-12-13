import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { safeIsoString } from '../../lib/errorReporting';
import { downloadExamResultsExcel, downloadExamResultsPdf } from '../../lib/examReports';
import { formatGhanaDateTime } from '../../lib/time';
import { ExamPreviewModal } from './ExamPreviewModal';
import { ExamResultsPanel } from './ExamResultsPanel';
import type {
  Course,
  ExamKind,
  ExamQuestion,
  ExamQuestionType,
  LevelTrack,
  ManagedExamListItem,
  OnlineExamStatus,
  TeacherAssignedSubject,
  TeacherExamNotification,
  TeacherExamPermissions,
} from '../../types/lms';

interface TeacherExamManagerProps {
  assignedSubjects: TeacherAssignedSubject[];
  courses: Course[];
  isAdmin?: boolean;
}

interface RosterStudent {
  id: string;
  name: string;
  studentCode: string;
  email: string;
  gradeLevel: string;
  grantedCourseIds: string[];
}

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function createDefaultStartIso(): string {
  const d = new Date(Date.now() + 5 * 60_000);
  d.setSeconds(0, 0);
  return d.toISOString();
}

function createDefaultCloseIso(): string {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  d.setSeconds(0, 0);
  return d.toISOString();
}

function makeEmptyQuestion(type: ExamQuestionType): ExamQuestion {
  const id = `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (type === 'multiple_choice') {
    return {
      id,
      type,
      prompt: '',
      marks: 2,
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      explanation: '',
    };
  }
  if (type === 'true_false') {
    return {
      id,
      type,
      prompt: '',
      marks: 1,
      correctBoolean: true,
      explanation: '',
    };
  }
  if (type === 'fill_in_the_gap') {
    return {
      id,
      type,
      prompt: '',
      marks: 2,
      acceptedAnswers: [''],
      caseSensitive: false,
      explanation: '',
    };
  }
  return {
    id,
    type: 'theory',
    prompt: '',
    marks: 10,
    modelAnswer: '',
    explanation: '',
  };
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      if (idx === -1) {
        reject(new Error(`Unable to read "${file.name}".`));
        return;
      }
      resolve(result.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export const TeacherExamManager: React.FC<TeacherExamManagerProps> = ({
  assignedSubjects,
  courses,
  isAdmin = false,
}) => {
  const [exams, setExams] = useState<ManagedExamListItem[]>([]);
  const [permissions, setPermissions] = useState<TeacherExamPermissions>({
    canCreateExams: true,
    canPublishExams: true,
  });
  const [studentRoster, setStudentRoster] = useState<RosterStudent[]>([]);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<TeacherExamNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // View mode
  const [statusFilter, setStatusFilter] = useState<'all' | OnlineExamStatus>('all');
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [activeResultsExamId, setActiveResultsExamId] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  // Builder Form State
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ExamKind>('examination');
  const [subject, setSubject] = useState('');
  const [level, setLevel] = useState<LevelTrack>('JHS / BECE');
  const [courseId, setCourseId] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState(
    'Answer all questions carefully. Your progress is saved automatically every few seconds, and the examination will submit automatically when the countdown timer expires.'
  );
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [startsAtInput, setStartsAtInput] = useState(() => toDatetimeLocalValue(createDefaultStartIso()));
  const [closesAtInput, setClosesAtInput] = useState(() => toDatetimeLocalValue(createDefaultCloseIso()));
  const [passPercentage, setPassPercentage] = useState(50);
  const [allowStudentReview, setAllowStudentReview] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [assignedClasses, setAssignedClasses] = useState<string[]>([]);
  const [assignedStudentIds, setAssignedStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [questions, setQuestions] = useState<ExamQuestion[]>([makeEmptyQuestion('multiple_choice')]);
  const [uploadingImageForQId, setUploadingImageForQId] = useState<string | null>(null);
  const [savingExam, setSavingExam] = useState(false);
  const [exportingExamId, setExportingExamId] = useState<string | null>(null);

  const loadManagedExams = async () => {
    try {
      const res = await api.getManagedExams();
      setExams(Array.isArray(res?.exams) ? res.exams : []);
      if (res?.permissions) setPermissions(res.permissions);
      setStudentRoster(Array.isArray(res?.studentRoster) ? res.studentRoster : []);
      setAvailableClasses(Array.isArray(res?.availableClasses) ? res.availableClasses : []);
      setNotifications(Array.isArray(res?.notifications) ? res.notifications : []);
      setUnreadCount(Number(res?.unreadNotificationCount) || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load online examinations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadManagedExams();
  }, []);

  const resetBuilder = () => {
    const firstSubject = assignedSubjects[0];
    setEditingExamId(null);
    setTitle('');
    setKind('examination');
    setSubject(firstSubject?.subjectName || courses[0]?.subjectName || courses[0]?.subject || 'Mathematics');
    setLevel(firstSubject?.level || courses[0]?.level || 'JHS / BECE');
    setCourseId(firstSubject?.linkedCourseId || courses[0]?.id || '');
    setDescription('');
    setInstructions(
      'Answer all questions carefully. Your progress is saved automatically, and your script will submit automatically when the countdown timer expires.'
    );
    setDurationMinutes(45);
    setStartsAtInput(toDatetimeLocalValue(createDefaultStartIso()));
    setClosesAtInput(toDatetimeLocalValue(createDefaultCloseIso()));
    setPassPercentage(50);
    setAllowStudentReview(true);
    setShuffleQuestions(false);
    setAssignedClasses([]);
    setAssignedStudentIds([]);
    setStudentSearch('');
    setQuestions([makeEmptyQuestion('multiple_choice')]);
    setShowPreview(false);
  };

  const openCreateBuilder = () => {
    setError('');
    setNotice('');
    resetBuilder();
    setShowBuilder(true);
  };

  const openEditBuilder = (exam: ManagedExamListItem) => {
    setError('');
    setNotice('');
    setEditingExamId(exam.id);
    setTitle(exam.title);
    setKind(exam.kind);
    setSubject(exam.subject);
    setLevel(exam.level);
    setCourseId(exam.courseId || '');
    setDescription(exam.description);
    setInstructions(exam.instructions);
    setDurationMinutes(exam.durationMinutes);
    setStartsAtInput(toDatetimeLocalValue(exam.startsAt));
    setClosesAtInput(toDatetimeLocalValue(exam.closesAt));
    setPassPercentage(exam.passPercentage);
    setAllowStudentReview(exam.allowStudentReview);
    setShuffleQuestions(exam.shuffleQuestions);
    setAssignedClasses(exam.assignedClasses);
    setAssignedStudentIds(exam.assignedStudentIds);
    setQuestions(exam.questions.length > 0 ? exam.questions : [makeEmptyQuestion('multiple_choice')]);
    setShowBuilder(true);
  };

  const updateQuestion = (qId: string, updater: (prev: ExamQuestion) => ExamQuestion) => {
    setQuestions((prev) => prev.map((q) => (q.id === qId ? updater(q) : q)));
  };

  const handleUploadDiagram = async (qId: string, file: File | undefined) => {
    if (!file) return;
    setError('');
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    const mime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
    if (mime && !allowed.includes(mime)) {
      setError('Question diagrams must be PNG, JPG, or WEBP images.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Diagram image must be under 5 MB.');
      return;
    }

    setUploadingImageForQId(qId);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await api.uploadExamQuestionImage({
        originalName: file.name,
        mimeType: mime || 'image/png',
        base64Data,
      });
      updateQuestion(qId, (q) => ({ ...q, image: res.image }));
      setNotice(`Attached diagram "${file.name}" to question.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload diagram image.');
    } finally {
      setUploadingImageForQId(null);
    }
  };

  const toggleClassAssignment = (cls: string) => {
    setAssignedClasses((prev) => (prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]));
  };

  const toggleStudentAssignment = (studentId: string) => {
    setAssignedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const handleSaveExam = async (targetStatus: OnlineExamStatus) => {
    setError('');
    setNotice('');

    if (!title.trim() || title.trim().length < 3) {
      setError('Please enter an examination title (at least 3 characters).');
      return;
    }
    if (!subject.trim()) {
      setError('Please specify the subject.');
      return;
    }
    if (!startsAtInput || !closesAtInput) {
      setError('Please set both start and closing date/time.');
      return;
    }
    const startsIso = safeIsoString(startsAtInput);
    const closesIso = safeIsoString(closesAtInput);
    if (!startsIso || !closesIso) {
      setError('Please enter valid start and closing dates and times.');
      return;
    }
    if (Date.parse(closesIso) <= Date.parse(startsIso)) {
      setError('Closing time must be later than the start time.');
      return;
    }
    if (assignedClasses.length === 0 && assignedStudentIds.length === 0 && !courseId) {
      setError('Assign this examination to at least one class/grade, individual student, or subject course.');
      return;
    }
    if (questions.length === 0) {
      setError('Add at least one question before saving.');
      return;
    }

    const sanitizedQuestions: ExamQuestion[] = questions.map((q) => {
      if (q.type === 'fill_in_the_gap') {
        const cleanedAccepted = (q.acceptedAnswers || [])
          .flatMap((a) => a.split(','))
          .map((s) => s.trim())
          .filter(Boolean);
        return { ...q, acceptedAnswers: cleanedAccepted };
      }
      return q;
    });

    setSavingExam(true);
    try {
      const payload = {
        title: title.trim(),
        kind,
        subject: subject.trim(),
        courseId: courseId || undefined,
        level,
        description: description.trim(),
        instructions: instructions.trim(),
        status: targetStatus,
        durationMinutes: Math.max(1, Number(durationMinutes) || 30),
        startsAt: startsIso,
        closesAt: closesIso,
        passPercentage: Math.max(1, Math.min(100, Number(passPercentage) || 50)),
        allowStudentReview,
        shuffleQuestions,
        assignedClasses,
        assignedStudentIds,
        questions: sanitizedQuestions,
      };

      if (editingExamId) {
        const res = await api.updateOnlineExam(editingExamId, payload);
        setExams((prev) => prev.map((e) => (e.id === editingExamId ? res.exam : e)));
        setNotice(
          targetStatus === 'published'
            ? `Published examination "${res.exam.title}" to assigned students.`
            : `Saved changes to "${res.exam.title}".`
        );
      } else {
        const res = await api.createOnlineExam(payload);
        setExams((prev) => [res.exam, ...prev]);
        setNotice(
          targetStatus === 'published'
            ? `Created and published "${res.exam.title}" (${res.exam.metrics.assignedStudentsCount} assigned student(s)).`
            : `Saved draft examination "${res.exam.title}". Preview and publish when ready.`
        );
      }

      setShowPreview(false);
      setShowBuilder(false);
      await loadManagedExams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save examination.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleStatusChange = async (exam: ManagedExamListItem, nextStatus: OnlineExamStatus) => {
    setError('');
    setNotice('');
    try {
      const res = await api.updateOnlineExam(exam.id, { status: nextStatus });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? res.exam : e)));
      setNotice(`Updated "${exam.title}" status to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update examination status.');
    }
  };

  const handleDeleteExam = async (exam: ManagedExamListItem) => {
    setError('');
    setNotice('');
    try {
      await api.deleteOnlineExam(exam.id);
      setExams((prev) => prev.filter((e) => e.id !== exam.id));
      setNotice(`Deleted examination "${exam.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete examination.');
    }
  };

  const handleQuickExport = async (exam: ManagedExamListItem, format: 'pdf' | 'xlsx') => {
    setExportingExamId(exam.id);
    setError('');
    try {
      const res = await api.getExamResults(exam.id);
      if (format === 'pdf') {
        downloadExamResultsPdf(res.exam, res.results);
      } else {
        downloadExamResultsExcel(res.exam, res.results);
      }
      setNotice(`Downloaded ${format.toUpperCase()} results report for "${exam.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export report.');
    } finally {
      setExportingExamId(null);
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await api.markExamNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore non-critical
    }
  };

  if (activeResultsExamId) {
    return (
      <ExamResultsPanel
        examId={activeResultsExamId}
        onBack={() => setActiveResultsExamId(null)}
        onUpdated={() => loadManagedExams()}
      />
    );
  }

  const filteredExams = exams.filter((e) => statusFilter === 'all' || e.status === statusFilter);
  const filteredRoster = studentRoster.filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      s.gradeLevel.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q)
    );
  });

  const builderTotalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
  const subjectSuggestions = Array.from(
    new Set([
      ...assignedSubjects.map((s) => s.subjectName),
      ...courses.map((c) => c.subjectName || c.subject),
    ])
  ).filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-gold mb-1">
              Online Assessment Centre
            </p>
            <h2 className="font-serif text-2xl font-bold text-brand-navy">
              Online Examinations &amp; Quizzes
            </h2>
            <p className="text-xs text-brand-navy/65 mt-1">
              Build timed examinations with multiple-choice, true/false, fill-in-the-gap, and theory questions,
              attach diagrams, monitor integrity alerts, mark theory scripts, and export PDF/Excel reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowNotifications((prev) => !prev);
                if (unreadCount > 0) handleMarkNotificationsRead();
              }}
              className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
            >
              <Bell className="w-3.5 h-3.5 text-brand-gold" />
              Alerts {unreadCount > 0 ? `(${unreadCount} New)` : `(${notifications.length})`}
            </button>
            {permissions.canCreateExams ? (
              <button
                type="button"
                onClick={showBuilder ? () => setShowBuilder(false) : openCreateBuilder}
                className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
              >
                {showBuilder ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                {showBuilder ? 'Close Editor' : 'Create Examination / Quiz'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200">
                <Lock className="w-3.5 h-3.5" /> Exam creation disabled by Administration
              </span>
            )}
          </div>
        </div>

        {notice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}

        {/* Notifications Drawer */}
        {showNotifications && (
          <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/12 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy">
                Submission &amp; Security Violation Notifications ({notifications.length})
              </p>
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                className="text-xs font-semibold text-brand-navy/60 hover:text-brand-navy"
              >
                Dismiss
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-brand-navy/65">No submission or security notifications yet.</p>
            ) : (
              <div className="divide-y divide-brand-navy/10 max-h-64 overflow-y-auto">
                {notifications.map((n) => (
                  <div key={n.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                    <div className="flex items-start gap-2 max-w-2xl">
                      {n.kind === 'security_violation' ? (
                        <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="text-brand-navy font-medium">{n.message}</p>
                        <p className="text-[11px] text-brand-navy/55 tabular-nums mt-0.5">
                          {formatGhanaDateTime(n.createdAt)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveResultsExamId(n.examId)}
                      className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline shrink-0"
                    >
                      Open Results
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* EXAM BUILDER FORM */}
        {showBuilder && (
          <div className="p-6 rounded-xl bg-brand-offwhite border border-brand-navy/15 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-brand-navy">
                  {editingExamId ? 'Edit Examination / Quiz' : 'Create New Examination / Quiz'}
                </h3>
                <p className="text-xs text-brand-navy/65">
                  Configure schedule, assign classes or specific students, add questions &amp; diagrams, and preview
                  before publishing.
                </p>
              </div>
              <span className="text-xs font-semibold text-brand-gold tabular-nums">
                {questions.length} Question{questions.length === 1 ? '' : 's'} · {builderTotalMarks} Total Marks
              </span>
            </div>

            {/* Section A: Basic Details & Schedule */}
            <div className="grid md:grid-cols-3 gap-4">
              <label className="md:col-span-2 block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Examination / Quiz Title *</span>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. JHS 3 Mid-Term Core Mathematics Examination"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Assessment Type</span>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as ExamKind)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                >
                  <option value="examination">Online Examination</option>
                  <option value="quiz">Timed Quiz</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Subject *</span>
                <input
                  list="bhg-exam-subjects"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Mathematics, Integrated Science"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                />
                <datalist id="bhg-exam-subjects">
                  {subjectSuggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Academic Track</span>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as LevelTrack)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                >
                  <option value="Upper Primary">Upper Primary</option>
                  <option value="JHS / BECE">JHS / BECE</option>
                  <option value="SHS / WASSCE">SHS / WASSCE</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Linked Course (optional)</span>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                >
                  <option value="">None (use classes / students below)</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.level})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Schedule & Timing */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Start Date &amp; Time *</span>
                <input
                  type="datetime-local"
                  required
                  value={startsAtInput}
                  onChange={(e) => setStartsAtInput(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Closing Date &amp; Time *</span>
                <input
                  type="datetime-local"
                  required
                  value={closesAtInput}
                  onChange={(e) => setClosesAtInput(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Duration (Minutes) *</span>
                <input
                  type="number"
                  min={1}
                  max={360}
                  required
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                  className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Pass Mark (%)</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={passPercentage}
                  onChange={(e) => setPassPercentage(Number(e.target.value) || 50)}
                  className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                />
              </label>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-brand-navy">Examination Instructions (Shown Before Start)</span>
                <textarea
                  rows={3}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                />
              </label>

              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Brief Description (optional)</span>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Topics covered or assessment scope..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                  />
                </label>

                <div className="flex flex-wrap gap-5 pt-1 text-xs text-brand-navy">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={allowStudentReview}
                      onChange={(e) => setAllowStudentReview(e.target.checked)}
                      className="rounded border-brand-navy/30"
                    />
                    Allow students to review answers after submission
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={shuffleQuestions}
                      onChange={(e) => setShuffleQuestions(e.target.checked)}
                      className="rounded border-brand-navy/30"
                    />
                    Shuffle question order per student
                  </label>
                </div>
              </div>
            </div>

            {/* Section B: Assign Classes & Individual Students */}
            <div className="bg-white rounded-xl border border-brand-navy/10 p-4 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-brand-gold" />
                <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-navy">
                  Assign Examination to Classes / Grades or Individual Students
                </h4>
              </div>

              <div className="space-y-2">
                <p className="text-xs text-brand-navy/70">Select target classes / grades:</p>
                <div className="flex flex-wrap gap-2">
                  {availableClasses.map((cls) => {
                    const active = assignedClasses.includes(cls);
                    return (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => toggleClassAssignment(cls)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-brand-navy text-white border-brand-navy'
                            : 'bg-brand-offwhite text-brand-navy/80 border-brand-navy/15 hover:border-brand-navy'
                        }`}
                      >
                        {cls}
                      </button>
                    );
                  })}
                </div>
              </div>

              {studentRoster.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-brand-navy/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-brand-navy/70">
                      And/or assign specific students ({assignedStudentIds.length} selected):
                    </p>
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Filter students by name, ID, or class..."
                      className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-brand-offwhite text-xs w-64"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto p-1">
                    {filteredRoster.map((st) => {
                      const checked = assignedStudentIds.includes(st.id);
                      return (
                        <label
                          key={st.id}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-brand-gold bg-brand-gold/10 text-brand-navy font-semibold'
                              : 'border-brand-navy/10 bg-brand-offwhite/50 text-brand-navy/80'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentAssignment(st.id)}
                          />
                          <span className="truncate">
                            {st.name}{' '}
                            <span className="text-brand-navy/55 font-normal">
                              ({st.studentCode} · {st.gradeLevel})
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Section C: Question Builder */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-serif text-lg font-bold text-brand-navy">
                    Examination Questions ({questions.length})
                  </h4>
                  <p className="text-xs text-brand-navy/65">
                    Multiple-choice, True/False, and Fill-in-the-Gap are marked automatically; Theory questions are
                    marked manually in the Results panel.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['multiple_choice', '+ Multiple Choice'],
                      ['true_false', '+ True / False'],
                      ['fill_in_the_gap', '+ Fill-in-the-Gap'],
                      ['theory', '+ Theory'],
                    ] as const
                  ).map(([qType, label]) => (
                    <button
                      key={qType}
                      type="button"
                      onClick={() => setQuestions((prev) => [...prev, makeEmptyQuestion(qType)])}
                      className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-gold text-xs font-semibold text-brand-navy transition-colors"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {questions.map((q, qIdx) => (
                  <div
                    key={q.id}
                    className="bg-white rounded-xl border border-brand-navy/12 p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs font-bold text-brand-navy tabular-nums">Question {qIdx + 1}</span>
                        <select
                          value={q.type}
                          onChange={(e) => {
                            const nextType = e.target.value as ExamQuestionType;
                            const fresh = makeEmptyQuestion(nextType);
                            updateQuestion(q.id, (prev) => ({
                              ...fresh,
                              id: prev.id,
                              prompt: prev.prompt,
                              marks: prev.marks,
                              image: prev.image,
                            }));
                          }}
                          className="px-2.5 py-1.5 rounded-md border border-brand-navy/20 bg-brand-offwhite text-xs font-semibold text-brand-navy"
                        >
                          <option value="multiple_choice">Multiple Choice</option>
                          <option value="true_false">True / False</option>
                          <option value="fill_in_the_gap">Fill-in-the-Gap</option>
                          <option value="theory">Theory / Essay</option>
                        </select>
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy">
                          Marks:
                          <input
                            type="number"
                            step="0.5"
                            min={0.5}
                            max={100}
                            value={q.marks}
                            onChange={(e) =>
                              updateQuestion(q.id, (prev) => ({
                                ...prev,
                                marks: Math.max(0.5, Number(e.target.value) || 1),
                              }))
                            }
                            className="w-18 px-2 py-1 rounded-md border border-brand-navy/20 bg-white text-xs tabular-nums"
                          />
                        </label>
                      </div>

                      {questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setQuestions((prev) => prev.filter((item) => item.id !== q.id))}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      )}
                    </div>

                    {/* Question Prompt */}
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-brand-navy">Question Prompt *</span>
                      <textarea
                        rows={2}
                        required
                        value={q.prompt}
                        onChange={(e) => updateQuestion(q.id, (prev) => ({ ...prev, prompt: e.target.value }))}
                        placeholder={
                          q.type === 'fill_in_the_gap'
                            ? 'e.g. The SI unit of electric current is the ______.'
                            : 'Enter the question clearly...'
                        }
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                      />
                    </label>

                    {/* Optional Diagram / Image Upload */}
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-brand-offwhite hover:border-brand-gold text-xs font-semibold text-brand-navy cursor-pointer transition-colors">
                        <ImagePlus className="w-3.5 h-3.5 text-brand-gold" />
                        {uploadingImageForQId === q.id
                          ? 'Uploading diagram...'
                          : q.image
                            ? 'Replace Diagram / Image'
                            : 'Attach Diagram / Image'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            handleUploadDiagram(q.id, f);
                          }}
                        />
                      </label>
                      {q.image && (
                        <button
                          type="button"
                          onClick={() => updateQuestion(q.id, (prev) => ({ ...prev, image: undefined }))}
                          className="text-xs font-semibold text-red-700 hover:underline"
                        >
                          Remove Diagram
                        </button>
                      )}
                    </div>

                    {q.image?.imageUrl && (
                      <div className="flex flex-wrap items-start gap-4 p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                        <img
                          src={q.image.imageUrl}
                          alt={q.image.caption || q.image.originalName}
                          className="max-h-36 rounded-md border border-brand-navy/15 object-contain bg-white p-1"
                        />
                        <div className="flex-1 min-w-48 space-y-1.5">
                          <p className="text-xs font-semibold text-brand-navy">{q.image.originalName}</p>
                          <input
                            type="text"
                            value={q.image.caption || ''}
                            onChange={(e) =>
                              updateQuestion(q.id, (prev) => ({
                                ...prev,
                                image: prev.image ? { ...prev.image, caption: e.target.value } : undefined,
                              }))
                            }
                            placeholder="Optional figure caption (e.g. Figure 1: Right-angled triangle ABC)"
                            className="w-full px-3 py-1.5 rounded-md border border-brand-navy/20 bg-white text-xs"
                          />
                        </div>
                      </div>
                    )}

                    {/* Type-Specific Answer Configuration */}
                    {q.type === 'multiple_choice' && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-brand-navy">
                          Answer Options (select the radio button for the correct answer):
                        </p>
                        {(q.options || []).map((opt, optIdx) => (
                          <div key={optIdx} className="flex items-center gap-2.5">
                            <input
                              type="radio"
                              name={`correct-${q.id}`}
                              checked={q.correctOptionIndex === optIdx}
                              onChange={() =>
                                updateQuestion(q.id, (prev) => ({ ...prev, correctOptionIndex: optIdx }))
                              }
                            />
                            <span className="font-mono text-xs font-bold text-brand-navy w-5">
                              {String.fromCharCode(65 + optIdx)}.
                            </span>
                            <input
                              value={opt}
                              onChange={(e) =>
                                updateQuestion(q.id, (prev) => {
                                  const nextOpts = [...(prev.options || [])];
                                  nextOpts[optIdx] = e.target.value;
                                  return { ...prev, options: nextOpts };
                                })
                              }
                              placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                              className="flex-1 px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                            />
                            {(q.options?.length || 0) > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuestion(q.id, (prev) => {
                                    const nextOpts = (prev.options || []).filter((_, i) => i !== optIdx);
                                    const nextCorrect = Math.min(
                                      prev.correctOptionIndex || 0,
                                      Math.max(0, nextOpts.length - 1)
                                    );
                                    return { ...prev, options: nextOpts, correctOptionIndex: nextCorrect };
                                  })
                                }
                                className="p-1.5 text-brand-navy/50 hover:text-red-700"
                                aria-label="Remove option"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                        {(q.options?.length || 0) < 6 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, (prev) => ({
                                ...prev,
                                options: [...(prev.options || []), ''],
                              }))
                            }
                            className="text-xs font-semibold text-brand-navy hover:text-brand-gold"
                          >
                            + Add Option
                          </button>
                        )}
                      </div>
                    )}

                    {q.type === 'true_false' && (
                      <div className="flex items-center gap-6 text-xs font-semibold text-brand-navy">
                        <span>Correct Answer:</span>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name={`tf-${q.id}`}
                            checked={q.correctBoolean === true}
                            onChange={() => updateQuestion(q.id, (prev) => ({ ...prev, correctBoolean: true }))}
                          />
                          True
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name={`tf-${q.id}`}
                            checked={q.correctBoolean === false}
                            onChange={() => updateQuestion(q.id, (prev) => ({ ...prev, correctBoolean: false }))}
                          />
                          False
                        </label>
                      </div>
                    )}

                    {q.type === 'fill_in_the_gap' && (
                      <div className="space-y-2">
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-brand-navy">
                            Accepted Answer(s) (separate alternative acceptable answers with commas) *
                          </span>
                          <input
                            value={(q.acceptedAnswers || []).join(', ')}
                            onChange={(e) =>
                              updateQuestion(q.id, (prev) => ({
                                ...prev,
                                acceptedAnswers: [e.target.value],
                              }))
                            }
                            placeholder="e.g. ampere, amperes, A"
                            className="w-full px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                          />
                        </label>
                        <label className="inline-flex items-center gap-2 text-xs text-brand-navy/80 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(q.caseSensitive)}
                            onChange={(e) =>
                              updateQuestion(q.id, (prev) => ({ ...prev, caseSensitive: e.target.checked }))
                            }
                          />
                          Require exact letter capitalization (case-sensitive)
                        </label>
                      </div>
                    )}

                    {q.type === 'theory' && (
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-brand-navy">
                          Marking Guide / Model Answer (for teacher reference during manual marking)
                        </span>
                        <textarea
                          rows={2}
                          value={q.modelAnswer || ''}
                          onChange={(e) => updateQuestion(q.id, (prev) => ({ ...prev, modelAnswer: e.target.value }))}
                          placeholder="Outline key points or step-by-step marking scheme..."
                          className="w-full px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                        />
                      </label>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Builder Footer Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-brand-navy/10">
              <button
                type="button"
                onClick={() => setShowPreview(true)}
                className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/25 bg-white hover:border-brand-gold px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
              >
                <Eye className="w-3.5 h-3.5 text-brand-gold" /> Preview Examination Before Publishing
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingExam}
                  onClick={() => handleSaveExam('draft')}
                  className="min-h-10 px-4 py-2 rounded-lg border border-brand-navy/25 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy transition-colors disabled:opacity-60"
                >
                  {savingExam ? 'Saving...' : 'Save as Draft'}
                </button>
                {(isAdmin || permissions.canPublishExams) ? (
                  <button
                    type="button"
                    disabled={savingExam}
                    onClick={() => handleSaveExam('published')}
                    className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {savingExam ? 'Publishing...' : 'Publish to Students'}
                  </button>
                ) : (
                  <span className="text-xs text-amber-800 font-medium">
                    Direct publishing requires Administrator approval — save as Draft.
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 p-1 bg-brand-offwhite border border-brand-navy/10 rounded-lg">
            {(['all', 'published', 'draft', 'closed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${
                  statusFilter === st ? 'bg-brand-navy text-white' : 'text-brand-navy/70 hover:text-brand-navy'
                }`}
              >
                {st} ({st === 'all' ? exams.length : exams.filter((e) => e.status === st).length})
              </button>
            ))}
          </div>
          <span className="text-xs text-brand-navy/60 tabular-nums">
            Showing {filteredExams.length} examination{filteredExams.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Examinations List */}
        {loading ? (
          <p className="text-sm text-brand-navy/60 py-6">Loading online examinations...</p>
        ) : filteredExams.length === 0 ? (
          <div className="p-8 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-3">
            <p className="text-sm font-medium text-brand-navy">
              No online examinations or quizzes found in this category.
            </p>
            {permissions.canCreateExams && (
              <button
                type="button"
                onClick={openCreateBuilder}
                className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Create Your First Online Examination
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl">
            {filteredExams.map((exam) => (
              <div key={exam.id} className="p-5 space-y-3 hover:bg-brand-offwhite/40 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold tabular-nums">
                      {exam.status} · {exam.kind === 'quiz' ? 'Timed Quiz' : 'Online Exam'} · {exam.subject} ·{' '}
                      {exam.level}
                    </p>
                    <h3 className="font-serif text-lg font-bold text-brand-navy">{exam.title}</h3>
                    <p className="text-xs text-brand-navy/70 tabular-nums">
                      <Clock className="w-3.5 h-3.5 inline mr-1 text-brand-gold" />
                      {exam.durationMinutes} mins · Opens {formatGhanaDateTime(exam.startsAt)} · Closes{' '}
                      {formatGhanaDateTime(exam.closesAt)}
                    </p>
                    <p className="text-xs text-brand-navy/65 tabular-nums">
                      {exam.questions.length} Questions · {exam.totalMarks} Total Marks · Pass {exam.passPercentage}% ·{' '}
                      Assigned to {exam.metrics.assignedStudentsCount} student(s)
                      {exam.assignedClasses.length > 0 ? ` (${exam.assignedClasses.join(', ')})` : ''}
                    </p>
                  </div>

                  {/* Quick Metrics Strip */}
                  <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums text-brand-navy/80">
                    <div>
                      <span className="block text-[10px] uppercase text-brand-navy/55">Submitted</span>
                      <strong className="text-sm text-brand-navy">
                        {exam.metrics.submittedCount}/{exam.metrics.assignedStudentsCount}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-brand-navy/55">Avg Score</span>
                      <strong className="text-sm text-brand-navy">
                        {exam.metrics.submittedCount > 0 ? `${exam.metrics.averagePercentage}%` : '—'}
                      </strong>
                    </div>
                    {exam.metrics.awaitingTheoryCount > 0 && (
                      <div className="text-amber-800">
                        <span className="block text-[10px] uppercase">Pending Theory</span>
                        <strong className="text-sm">{exam.metrics.awaitingTheoryCount}</strong>
                      </div>
                    )}
                    {exam.metrics.totalViolations > 0 && (
                      <div className="text-red-700">
                        <span className="block text-[10px] uppercase">Violations</span>
                        <strong className="text-sm inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> {exam.metrics.totalViolations}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-navy/8">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveResultsExamId(exam.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                    >
                      <BarChart3 className="w-3.5 h-3.5" /> Results &amp; Theory Marking ({exam.metrics.submittedCount})
                    </button>
                    <button
                      type="button"
                      disabled={exportingExamId === exam.id}
                      onClick={() => handleQuickExport(exam, 'pdf')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy"
                    >
                      <FileText className="w-3.5 h-3.5 text-brand-gold" /> PDF
                    </button>
                    <button
                      type="button"
                      disabled={exportingExamId === exam.id}
                      onClick={() => handleQuickExport(exam, 'xlsx')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditBuilder(exam)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-gold text-xs font-semibold text-brand-navy"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                    {exam.status === 'draft' && (isAdmin || permissions.canPublishExams) && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(exam, 'published')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" /> Publish
                      </button>
                    )}
                    {exam.status === 'published' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(exam, 'closed')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold transition-colors"
                      >
                        Close Exam
                      </button>
                    )}
                    {exam.status === 'closed' && (isAdmin || permissions.canPublishExams) && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(exam, 'published')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-brand-navy text-xs font-semibold"
                      >
                        Reopen
                      </button>
                    )}
                    {(exam.metrics.startedCount === 0 || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(exam)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Preview Modal */}
      {showPreview && (
        <ExamPreviewModal
          title={title}
          kind={kind}
          subject={subject}
          level={level}
          instructions={instructions}
          durationMinutes={durationMinutes}
          startsAt={safeIsoString(startsAtInput)}
          closesAt={safeIsoString(closesAtInput)}
          passPercentage={passPercentage}
          allowStudentReview={allowStudentReview}
          assignedClasses={assignedClasses}
          assignedStudentCount={assignedStudentIds.length}
          questions={questions}
          onClose={() => setShowPreview(false)}
          onPublishNow={() => handleSaveExam('published')}
          canPublish={isAdmin || permissions.canPublishExams}
          publishing={savingExam}
        />
      )}
    </div>
  );
};
