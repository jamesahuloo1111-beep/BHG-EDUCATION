import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  LogOut,
  Plus,
  Radio,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatGhanaDateTime, formatReminderLeadLabel } from '../lib/time';
import { TeacherExamManager } from '../components/exams/TeacherExamManager';
import { BirthdayCelebrationBanner } from '../components/birthdays/BirthdayCelebrationBanner';
import { UpcomingBirthdaysSection } from '../components/birthdays/UpcomingBirthdaysSection';
import { BirthdayProfileCard } from '../components/birthdays/BirthdayProfileCard';
import { TeacherMorningClassPromptSection } from '../components/teacher/TeacherMorningClassPromptSection';
import { TeacherAssignedClassesSection } from '../components/teacher/TeacherAssignedClassesSection';
import { SectionErrorBoundary } from '../components/ErrorBoundary';
import type {
  AiQuestionFormat,
  AiQuestionSetResponse,
  BirthdayFeedPayload,
  LevelTrack,
  LiveSession,
  TeacherDashboardData,
} from '../types/lms';

type TeacherTab = 'overview' | 'assigned_classes' | 'exams' | 'schedule' | 'live' | 'ai' | 'students';

interface NoteUploadFile {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
}

const MAX_NOTE_FILES = 3;
const MAX_NOTE_FILE_BYTES = 6 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      if (idx === -1) {
        reject(new Error(`Unable to read ${file.name}.`));
        return;
      }
      resolve(res.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const TeacherDashboardPage: React.FC = () => {
  const { user, authLoading, sessionExpiredNotice, logout, refreshMe } = useAuth();
  const isStaff = user?.role === 'instructor' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';
  const isVerifiedAccess =
    isAdmin || (user?.role === 'instructor' && user.teacherStatus === 'Verified' && !user.isSuspended);

  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const validTabs: TeacherTab[] = ['overview', 'assigned_classes', 'exams', 'schedule', 'live', 'ai', 'students'];
  const [tab, setTab] = useState<TeacherTab>(() =>
    initialTabParam && validTabs.includes(initialTabParam as TeacherTab)
      ? (initialTabParam as TeacherTab)
      : 'overview'
  );

  useEffect(() => {
    const param = searchParams.get('tab');
    if (param && validTabs.includes(param as TeacherTab)) {
      setTab(param as TeacherTab);
    }
  }, [searchParams]);
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [assignedClassesCount, setAssignedClassesCount] = useState(0);
  const [birthdayFeed, setBirthdayFeed] = useState<BirthdayFeedPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadBirthdayFeed = async () => {
    try {
      const feed = await api.getBirthdayFeed();
      setBirthdayFeed(feed);
    } catch {
      // Non-blocking
    }
  };

  // Quick live class creation state
  const [showNewLiveForm, setShowNewLiveForm] = useState(false);
  const [liveSubjectKey, setLiveSubjectKey] = useState('');
  const [liveTitle, setLiveTitle] = useState('');
  const [liveDate, setLiveDate] = useState('Saturday');
  const [liveTime, setLiveTime] = useState('16:00 GMT');
  const [liveDuration, setLiveDuration] = useState(60);
  const [liveDesc, setLiveDesc] = useState('');
  const [creatingLive, setCreatingLive] = useState(false);

  // Copy state
  const [copiedId, setCopiedId] = useState('');

  // Embedded AI Note-to-Question Generator State
  const [aiSubjectKey, setAiSubjectKey] = useState('');
  const [aiQuestionType, setAiQuestionType] = useState<AiQuestionFormat>('multiple_choice');
  const [aiQuestionCount, setAiQuestionCount] = useState(5);
  const [aiDifficulty, setAiDifficulty] = useState('BECE / WASSCE Exam Standard');
  const [aiNotesText, setAiNotesText] = useState('');
  const [aiExtraInstructions, setAiExtraInstructions] = useState('');
  const [noteFiles, setNoteFiles] = useState<NoteUploadFile[]>([]);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiResult, setAiResult] = useState<AiQuestionSetResponse | null>(null);
  const [editablePaperTitle, setEditablePaperTitle] = useState('');
  const [showAnswerKey, setShowAnswerKey] = useState(true);
  const [publishCourseId, setPublishCourseId] = useState('');
  const [publishModuleId, setPublishModuleId] = useState('');
  const [publishingQuiz, setPublishingQuiz] = useState(false);

  const loadDashboard = async () => {
    try {
      const res = await api.getTeacherDashboard();
      setData(res);
      const safeAssigned = Array.isArray(res?.assignedSubjects) ? res.assignedSubjects : [];
      const safeCourses = Array.isArray(res?.courses) ? res.courses : [];
      if (safeAssigned.length > 0 && !aiSubjectKey) {
        const first = safeAssigned[0];
        const firstKey = `${first.level}::${first.subjectName}::${first.linkedCourseId}`;
        setAiSubjectKey(firstKey);
        setLiveSubjectKey(firstKey);
      }
      if (safeCourses.length > 0 && !publishCourseId) {
        setPublishCourseId(safeCourses[0].id);
        const firstModules = Array.isArray(safeCourses[0]?.modules) ? safeCourses[0].modules : [];
        if (firstModules.length > 0) {
          setPublishModuleId(firstModules[0].id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Teacher Studio.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (isVerifiedAccess) {
      refreshMe().catch(() => {});
      loadDashboard();
      void loadBirthdayFeed();
    } else {
      setLoading(false);
    }
  }, [authLoading, isVerifiedAccess]);

  if (authLoading) {
    return (
      <div className="pt-36 pb-24 px-6 min-h-[70vh] bg-brand-offwhite flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
            Restoring Teacher Studio Session...
          </p>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-5">
        <h1 className="font-serif text-4xl font-bold text-brand-navy">Teachers Studio</h1>
        {sessionExpiredNotice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {sessionExpiredNotice}
          </div>
        )}
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          Sign in with your verified B.H.G teacher account to view your teaching schedule, enrolled student count, live
          classroom, and AI question generator.
        </p>
        <Link
          to="/login?tab=teacher&redirect=/teacher"
          className="inline-flex items-center justify-center min-h-11 bg-brand-navy hover:bg-brand-gold text-white px-6 py-2.5 rounded-lg text-sm font-semibold transition-colors"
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
                ? 'Your teacher application was not approved. Teaching tools, live classrooms, and AI question generation remain restricted.'
                : 'Your teacher application is currently Pending Verification. Once an Administrator reviews your supporting documents and approves your account, full teaching tools will unlock automatically.'}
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

  const assignedSubjects = data?.assignedSubjects || [];
  const courses = data?.courses || [];
  const virtualClassrooms = data?.virtualClassrooms || [];
  const routineSlots = data?.routineSlots || [];
  const liveSessions = data?.liveSessions || [];
  const studentsBySubject = data?.studentsBySubject || [];
  const activeStudentsCount = data?.activeStudentsCount ?? 0;

  const parseSubjectKey = (key: string) => {
    const [level, subjectName, linkedCourseId] = key.split('::');
    return {
      level: (level as LevelTrack) || 'JHS / BECE',
      subjectName: subjectName || assignedSubjects[0]?.subjectName || 'Mathematics',
      courseId: linkedCourseId || courses[0]?.id || '',
    };
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleCreateLiveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setCreatingLive(true);
    try {
      const selected = parseSubjectKey(liveSubjectKey);
      const res = await api.createLiveSession({
        title: liveTitle,
        subject: selected.subjectName,
        level: selected.level,
        scheduledDate: liveDate,
        scheduledTime: liveTime,
        durationMinutes: liveDuration,
        status: 'scheduled',
        description: liveDesc,
      });
      setData((prev) =>
        prev ? { ...prev, liveSessions: [res.session, ...prev.liveSessions] } : prev
      );
      setLiveTitle('');
      setLiveDesc('');
      setShowNewLiveForm(false);
      setNotice(`Scheduled live whiteboard class "${res.session.title}" for ${selected.subjectName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule live class.');
    } finally {
      setCreatingLive(false);
    }
  };

  const handleUpdateLiveStatus = async (sessionId: string, status: LiveSession['status']) => {
    setError('');
    setNotice('');
    try {
      const res = await api.updateLiveSessionStatus(sessionId, status);
      setData((prev) =>
        prev
          ? {
              ...prev,
              liveSessions: prev.liveSessions.map((s) => (s.id === sessionId ? res.session : s)),
            }
          : prev
      );
      setNotice(`Updated live class "${res.session.title}" status to ${status.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update live session status.');
    }
  };

  const handleNoteFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (selected.length === 0) return;

    setError('');
    if (noteFiles.length + selected.length > MAX_NOTE_FILES) {
      setError(`You can upload up to ${MAX_NOTE_FILES} note files per generation.`);
      return;
    }

    const nextFiles: NoteUploadFile[] = [];
    for (const file of selected) {
      const lower = file.name.toLowerCase();
      let mime = file.type.toLowerCase();
      if (mime === 'image/jpg') mime = 'image/jpeg';
      if (!mime && lower.endsWith('.pdf')) mime = 'application/pdf';
      if (!mime && lower.endsWith('.png')) mime = 'image/png';
      if (!mime && (lower.endsWith('.jpg') || lower.endsWith('.jpeg'))) mime = 'image/jpeg';
      if (!mime && lower.endsWith('.txt')) mime = 'text/plain';
      if (!mime && lower.endsWith('.md')) mime = 'text/markdown';

      const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/markdown'];
      if (!allowed.includes(mime)) {
        setError(`"${file.name}" is not supported. Upload PDF, TXT, MD, PNG, or JPG notes.`);
        return;
      }
      if (file.size > MAX_NOTE_FILE_BYTES) {
        setError(`"${file.name}" exceeds the 6 MB limit.`);
        return;
      }
      try {
        const base64Data = await readFileAsBase64(file);
        nextFiles.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          originalName: file.name,
          mimeType: mime,
          sizeBytes: file.size,
          base64Data,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : `Unable to read "${file.name}".`);
        return;
      }
    }

    setNoteFiles((prev) => [...prev, ...nextFiles]);
  };

  const handleGenerateQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (noteFiles.length === 0 && aiNotesText.trim().length < 25) {
      setError('Please upload a lesson note file (PDF, TXT, MD, PNG, JPG) or paste at least 25 characters of notes.');
      return;
    }

    const selected = parseSubjectKey(aiSubjectKey);
    setAiGenerating(true);
    try {
      const res = await api.generateTeacherQuestions({
        subjectName: selected.subjectName,
        level: selected.level,
        courseId: selected.courseId,
        questionType: aiQuestionType,
        questionCount: aiQuestionCount,
        difficulty: aiDifficulty,
        notesText: aiNotesText.trim(),
        extraInstructions: aiExtraInstructions.trim() || undefined,
        files: noteFiles.map((f) => ({
          originalName: f.originalName,
          mimeType: f.mimeType,
          base64Data: f.base64Data,
        })),
      });
      setAiResult(res.result);
      setEditablePaperTitle(res.result.title);

      // Default publish target to the matching course
      const matchCourse =
        courses.find((c) => c.id === selected.courseId) ||
        courses.find(
          (c) =>
            c.level === selected.level &&
            (c.subjectName || c.subject).toLowerCase() === selected.subjectName.toLowerCase()
        ) ||
        courses[0];
      if (matchCourse) {
        setPublishCourseId(matchCourse.id);
        setPublishModuleId(matchCourse.modules[0]?.id || '');
      }

      setNotice(
        `AI generated ${res.result.questions.length} ${res.result.subjectName} question(s) from your uploaded notes.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate questions from your notes.');
    } finally {
      setAiGenerating(false);
    }
  };

  const formatQuestionPaperText = (includeAnswers: boolean): string => {
    if (!aiResult) return '';
    const title = editablePaperTitle.trim() || aiResult.title;
    const lines: string[] = [
      `B.H.G EDUCATION CONSULT — ${aiResult.subjectName.toUpperCase()} (${aiResult.level})`,
      title,
      `Difficulty: ${aiResult.difficulty}`,
      '',
    ];
    aiResult.questions.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.prompt} [${q.marks} ${q.marks === 1 ? 'mark' : 'marks'}]`);
      if (q.kind === 'multiple_choice' && Array.isArray(q.options)) {
        q.options.forEach((opt, optIdx) => {
          lines.push(`   ${String.fromCharCode(65 + optIdx)}. ${opt}`);
        });
      }
      if (includeAnswers) {
        lines.push(`   Answer: ${q.modelAnswer}`);
        lines.push(`   Explanation: ${q.explanation}`);
      }
      lines.push('');
    });
    return lines.join('\n');
  };

  const handleDownloadPaper = () => {
    if (!aiResult) return;
    const text = formatQuestionPaperText(showAnswerKey);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSlug = (editablePaperTitle || aiResult.subjectName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.download = `${safeSlug || 'bhg-questions'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handlePublishToCourse = async (publishKind: 'quiz' | 'assignment') => {
    if (!aiResult || !publishCourseId || !publishModuleId) {
      setError('Select a target course and module before publishing.');
      return;
    }
    setError('');
    setNotice('');
    setPublishingQuiz(true);
    try {
      const title = editablePaperTitle.trim() || aiResult.title;
      const mcQuestions = aiResult.questions.filter(
        (q) => q.kind === 'multiple_choice' && Array.isArray(q.options) && q.options.length === 4
      );

      if (publishKind === 'quiz') {
        if (mcQuestions.length === 0) {
          setError('Graded quizzes require multiple-choice questions. Use "Publish as Assignment" for theory sets.');
          setPublishingQuiz(false);
          return;
        }
        await api.addLesson(publishCourseId, publishModuleId, {
          title,
          type: 'quiz',
          summary: aiResult.sourceSummary,
          content: aiResult.sourceSummary,
          durationMinutes: Math.max(10, mcQuestions.length * 2),
          quizQuestions: mcQuestions.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            options: q.options || [],
            correctIndex: q.correctIndex ?? 0,
            explanation: q.explanation,
          })),
        });
        setNotice(`Published graded quiz "${title}" (${mcQuestions.length} questions) to your course.`);
      } else {
        const assignmentPrompt = formatQuestionPaperText(false);
        await api.addLesson(publishCourseId, publishModuleId, {
          title,
          type: 'assignment',
          summary: aiResult.sourceSummary,
          content: assignmentPrompt,
          assignmentPrompt,
          durationMinutes: 30,
        });
        setNotice(`Published assignment "${title}" to your course.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish question set to course.');
    } finally {
      setPublishingQuiz(false);
    }
  };

  const selectedPublishCourse = courses.find((c) => c.id === publishCourseId) || courses[0];
  const activeLiveCount = liveSessions.filter((s) => s.status !== 'recorded').length;
  const teacherSubjectLabels = Array.from(new Set(assignedSubjects.map((s) => s.subjectName))).join(' · ');

  return (
    <div className="pt-26 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Automatic Birthday Celebration Banner */}
        <SectionErrorBoundary sectionName="Birthday Celebration Banner" silent>
          <BirthdayCelebrationBanner
            feed={birthdayFeed}
            onRefreshFeed={loadBirthdayFeed}
            compact
          />
        </SectionErrorBoundary>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-brand-navy/10">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] uppercase text-brand-gold mb-1">
              Verified Teacher Studio · {user?.name}
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              Teaching Workspace &amp; AI Question Studio
            </h1>
            <p className="text-xs text-brand-navy/65 mt-1.5">
              {assignedSubjects.length > 0
                ? `Assigned Subjects: ${teacherSubjectLabels}`
                : 'Verified faculty workspace for live teaching, schedules, student counts, and AI assessments.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/meetings"
              className="min-h-11 inline-flex items-center gap-1.5 bg-brand-gold hover:bg-brand-gold-light text-brand-navy px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Video className="w-3.5 h-3.5" /> Group Calls &amp; Meetings
            </Link>
            <Link
              to="/teacher/schedule"
              className="min-h-11 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5" /> Schedule Classroom
            </Link>
            <Link
              to="/admin"
              className="min-h-11 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" /> Lessons &amp; Grading
            </Link>
            <button
              type="button"
              onClick={logout}
              className="min-h-11 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>

        {/* Morning Class Prompt & 12-Hour WhatsApp Alerts */}
        <SectionErrorBoundary sectionName="Morning Class Prompts & WhatsApp Alerts">
          <TeacherMorningClassPromptSection teacherName={user?.name} isAdmin={isAdmin} />
        </SectionErrorBoundary>

        {/* 4 Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setTab('students')}
            className="text-left bg-white rounded-xl border border-brand-gold/50 hover:border-brand-gold p-5 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-brand-navy/65 font-medium">Students Teaching Now</p>
              <Users className="w-4 h-4 text-brand-gold shrink-0" />
            </div>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1.5 tabular-nums">
              {loading ? '—' : activeStudentsCount}
            </p>
            <p className="text-[11px] text-brand-navy/55 mt-1">Active across your assigned subjects</p>
          </button>

          <button
            type="button"
            onClick={() => setTab('schedule')}
            className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-5 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-brand-navy/65 font-medium">Scheduled Classes</p>
              <Calendar className="w-4 h-4 text-brand-gold shrink-0" />
            </div>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1.5 tabular-nums">
              {loading ? '—' : virtualClassrooms.length + routineSlots.length}
            </p>
            <p className="text-[11px] text-brand-navy/55 mt-1 tabular-nums">
              {virtualClassrooms.length} Virtual Classrooms · {routineSlots.length} timetable slots
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab('live')}
            className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-5 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-brand-navy/65 font-medium">Live Classroom Sessions</p>
              <Video className="w-4 h-4 text-brand-gold shrink-0" />
            </div>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1.5 tabular-nums">
              {loading ? '—' : activeLiveCount}
            </p>
            <p className="text-[11px] text-brand-navy/55 mt-1">Active &amp; upcoming whiteboard rooms</p>
          </button>

          <button
            type="button"
            onClick={() => setTab('ai')}
            className="text-left bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold p-5 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-brand-navy/65 font-medium">Assignments to Grade</p>
              <ClipboardCheck className="w-4 h-4 text-brand-gold shrink-0" />
            </div>
            <p className="font-serif text-3xl font-bold text-brand-navy mt-1.5 tabular-nums">
              {loading ? '—' : data?.pendingAssignmentsCount ?? 0}
            </p>
            <p className="text-[11px] text-brand-navy/55 mt-1">Or generate AI questions from notes</p>
          </button>
        </div>

        {notice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}

        {/* Workspace Navigation Tabs */}
        <div className="inline-flex flex-wrap gap-1 p-1 bg-white border border-brand-navy/10 rounded-xl">
          {(
            [
              { id: 'overview', label: 'Teacher Overview', icon: BookOpen },
              {
                id: 'assigned_classes',
                label: `My Assigned Classes${assignedClassesCount > 0 ? ` (${assignedClassesCount})` : ''}`,
                icon: Calendar,
              },
              { id: 'exams', label: 'Online Exams & Quizzes', icon: ClipboardCheck },
              { id: 'schedule', label: `Virtual Classrooms (${virtualClassrooms.length + routineSlots.length})`, icon: Calendar },
              { id: 'live', label: `Live Class (${liveSessions.length})`, icon: Video },
              { id: 'ai', label: 'AI Question Builder', icon: Sparkles },
              { id: 'students', label: `My Students (${activeStudentsCount})`, icon: Users },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id ? 'bg-brand-navy text-white' : 'text-brand-navy/70 hover:text-brand-navy'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          ))}
        </div>

        {/* MY ASSIGNED CLASSES (ADMIN-PUBLISHED SCHEDULES ASSIGNED SPECIFICALLY TO THIS TEACHER) */}
        {(tab === 'overview' || tab === 'assigned_classes') && (
          <SectionErrorBoundary sectionName="My Assigned Classes">
            <TeacherAssignedClassesSection
              onLoadedCount={(upcoming) => setAssignedClassesCount(upcoming)}
            />
          </SectionErrorBoundary>
        )}

        {/* ONLINE EXAMINATIONS & QUIZZES WORKSPACE */}
        {tab === 'exams' && (
          <SectionErrorBoundary sectionName="Online Examinations & Quizzes">
            <TeacherExamManager
              assignedSubjects={assignedSubjects}
              courses={courses}
              isAdmin={isAdmin}
            />
          </SectionErrorBoundary>
        )}

        {/* SECTION 1 & 2: SCHEDULE + LIVE CLASS */}
        {(tab === 'overview' || tab === 'schedule' || tab === 'live') && (
          <div
            className={`grid gap-6 items-stretch ${
              tab === 'overview' ? 'lg:grid-cols-12' : 'grid-cols-1'
            }`}
          >
            {/* SCHEDULE PANEL */}
            {(tab === 'overview' || tab === 'schedule') && (
              <section
                className={`${
                  tab === 'overview' ? 'lg:col-span-6' : ''
                } bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5 flex flex-col`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-4">
                  <div>
                    <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                      <Calendar className="w-5 h-5 text-brand-gold" /> My Teaching Schedule
                    </h2>
                    <p className="text-xs text-brand-navy/65 mt-0.5">
                      Upcoming B.H.G Virtual Classrooms and weekly timetable slots for your assigned subjects.
                    </p>
                  </div>
                  <Link
                    to="/teacher/schedule"
                    className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Schedule Classroom
                  </Link>
                </div>

                {loading ? (
                  <p className="text-sm text-brand-navy/60 py-6">Loading your teaching schedule...</p>
                ) : virtualClassrooms.length === 0 && routineSlots.length === 0 ? (
                  <div className="p-6 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-3">
                    <p className="text-sm font-medium text-brand-navy">
                      No upcoming B.H.G Virtual Classrooms or timetable slots yet.
                    </p>
                    <Link
                      to="/teacher/schedule"
                      className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Create First Virtual Classroom
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {virtualClassrooms.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-brand-navy/70">
                          Upcoming B.H.G Virtual Classrooms ({virtualClassrooms.length})
                        </p>
                        <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl bg-brand-offwhite/50">
                          {virtualClassrooms.map((cls) => {
                            const joinPath = cls.joinPath || `/classroom?room=${encodeURIComponent(cls.id)}`;
                            const fullUrl = `${window.location.origin}${joinPath}`;
                            return (
                              <div key={cls.id} className="p-4 space-y-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <p className="text-xs font-semibold text-brand-gold tabular-nums">
                                      {cls.subjectName} · {cls.className || cls.level} ·{' '}
                                      {formatGhanaDateTime(cls.startTimeIso)}
                                    </p>
                                    <p className="font-semibold text-sm text-brand-navy mt-0.5">{cls.topic}</p>
                                  </div>
                                  <span className="text-[11px] font-mono text-brand-navy/70 tabular-nums">
                                    {cls.durationMinutes} mins · {formatReminderLeadLabel(cls.reminderLeadMinutes)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <span className="text-xs text-brand-navy/70">
                                    Status:{' '}
                                    <strong className="uppercase text-brand-navy">
                                      {cls.status === 'live' ? 'Live Now' : cls.status}
                                    </strong>{' '}
                                    · {cls.studentCount} eligible student(s)
                                  </span>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(`cls-${cls.id}`, fullUrl)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-gold"
                                    >
                                      <Copy className="w-3 h-3" />
                                      {copiedId === `cls-${cls.id}` ? 'Copied' : 'Copy Link'}
                                    </button>
                                    <Link
                                      to={joinPath}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                                    >
                                      <Video className="w-3 h-3" /> {cls.status === 'live' ? 'Enter Live Room' : 'Launch Classroom'}
                                    </Link>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {routineSlots.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-brand-navy/70">
                          Weekly Academic Timetable ({routineSlots.length})
                        </p>
                        <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl">
                          {routineSlots.map((slot) => (
                            <div
                              key={slot.id}
                              className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                            >
                              <div>
                                <p className="text-xs font-semibold text-brand-gold tabular-nums">
                                  {slot.day} · {slot.timeSlot} · {slot.track}
                                </p>
                                <p className="font-semibold text-brand-navy text-xs mt-0.5">
                                  {slot.subject} — {slot.title}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                {slot.classroomJoinPath ? (
                                  <Link
                                    to={slot.classroomJoinPath}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                                  >
                                    <Video className="w-3.5 h-3.5" /> Virtual Room Ready
                                  </Link>
                                ) : (
                                  <span className="text-xs text-brand-navy/55">{slot.activityType}</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* LIVE CLASS PANEL */}
            {(tab === 'overview' || tab === 'live') && (
              <section
                className={`${
                  tab === 'overview' ? 'lg:col-span-6' : ''
                } bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5 flex flex-col`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-4">
                  <div>
                    <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                      <Video className="w-5 h-5 text-brand-gold" /> Live Virtual Classroom
                    </h2>
                    <p className="text-xs text-brand-navy/65 mt-0.5">
                      Launch your interactive whiteboard live class or schedule a new live session.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewLiveForm((v) => !v)}
                      className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-navy whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> {showNewLiveForm ? 'Close Form' : 'New Live Class'}
                    </button>
                    <Link
                      to="/classroom"
                      className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      <Radio className="w-3.5 h-3.5" /> Open Whiteboard
                    </Link>
                  </div>
                </div>

                {showNewLiveForm && (
                  <form
                    onSubmit={handleCreateLiveSession}
                    className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/15 space-y-3"
                  >
                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-brand-navy">Assigned Subject</span>
                        <select
                          value={liveSubjectKey}
                          onChange={(e) => setLiveSubjectKey(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                        >
                          {assignedSubjects.map((s) => {
                            const key = `${s.level}::${s.subjectName}::${s.linkedCourseId}`;
                            return (
                              <option key={key} value={key}>
                                {s.subjectName} ({s.level})
                              </option>
                            );
                          })}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-brand-navy">Live Lesson Title</span>
                        <input
                          required
                          value={liveTitle}
                          onChange={(e) => setLiveTitle(e.target.value)}
                          placeholder="e.g. Quadratic Equations Revision Clinic"
                          className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-brand-navy">Day</span>
                        <input
                          required
                          value={liveDate}
                          onChange={(e) => setLiveDate(e.target.value)}
                          placeholder="Saturday"
                          className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-brand-navy">Time (GMT)</span>
                        <input
                          required
                          value={liveTime}
                          onChange={(e) => setLiveTime(e.target.value)}
                          placeholder="16:00 GMT"
                          className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-brand-navy">Minutes</span>
                        <input
                          type="number"
                          min={20}
                          max={180}
                          value={liveDuration}
                          onChange={(e) => setLiveDuration(Number(e.target.value) || 60)}
                          className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                        />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-brand-navy">Agenda / Notes</span>
                      <input
                        value={liveDesc}
                        onChange={(e) => setLiveDesc(e.target.value)}
                        placeholder="Topics and past questions to solve live"
                        className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                      />
                    </label>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={creatingLive}
                        className="min-h-10 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        {creatingLive ? 'Scheduling...' : 'Publish Live Class'}
                      </button>
                    </div>
                  </form>
                )}

                {loading ? (
                  <p className="text-sm text-brand-navy/60 py-6">Loading live classroom sessions...</p>
                ) : liveSessions.length === 0 ? (
                  <div className="p-6 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-3">
                    <p className="text-sm font-medium text-brand-navy">
                      No live whiteboard classes scheduled for your assigned subjects yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowNewLiveForm(true)}
                      className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Schedule Live Class
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl bg-brand-offwhite/40">
                    {liveSessions.map((ses) => (
                      <div key={ses.id} className="p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-brand-gold">
                              {ses.status === 'live'
                                ? 'LIVE NOW'
                                : ses.status === 'scheduled'
                                  ? 'SCHEDULED'
                                  : 'RECORDED'}{' '}
                              · {ses.subject} · {ses.level}
                            </p>
                            <p className="font-semibold text-sm text-brand-navy mt-0.5">{ses.title}</p>
                            <p className="text-xs text-brand-navy/65 mt-0.5 tabular-nums">
                              {ses.scheduledDate} · {ses.scheduledTime} · {ses.durationMinutes} mins
                            </p>
                          </div>
                          <Link
                            to={`/classroom?session=${encodeURIComponent(ses.id)}`}
                            className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                          >
                            <Video className="w-3.5 h-3.5" /> Enter Live Class
                          </Link>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-brand-navy/60 mr-1">Session state:</span>
                          {(['live', 'scheduled', 'recorded'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleUpdateLiveStatus(ses.id, st)}
                              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                                ses.status === st
                                  ? 'bg-brand-navy text-white'
                                  : 'bg-white border border-brand-navy/15 text-brand-navy/70 hover:text-brand-navy'
                              }`}
                            >
                              {st === 'live' ? 'Go Live' : st === 'scheduled' ? 'Scheduled' : 'Recorded'}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* SECTION 3: EMBEDDED AI QUESTION BUILDER (NOTES UPLOAD -> AI QUESTIONS) */}
        {(tab === 'overview' || tab === 'ai') && (
          <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-gold mb-1">
                  Embedded Teaching AI
                </p>
                <h2 className="font-serif text-2xl font-bold text-brand-navy flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-brand-gold" /> AI Question Generator from Uploaded Notes
                </h2>
                <p className="text-xs text-brand-navy/65 mt-1">
                  Upload your lesson notes (PDF, TXT, MD, or photos of handwritten/printed pages) or paste study text.
                  The AI reads your notes and sets exam-ready questions with marking schemes.
                </p>
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-8 items-start">
              {/* Upload & Controls */}
              <form onSubmit={handleGenerateQuestions} className="lg:col-span-5 space-y-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Teaching Subject</span>
                  <select
                    value={aiSubjectKey}
                    onChange={(e) => setAiSubjectKey(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                  >
                    {assignedSubjects.length === 0 ? (
                      <option value="">No subjects assigned</option>
                    ) : (
                      assignedSubjects.map((s) => {
                        const key = `${s.level}::${s.subjectName}::${s.linkedCourseId}`;
                        return (
                          <option key={key} value={key}>
                            {s.subjectName} ({s.level})
                          </option>
                        );
                      })
                    )}
                  </select>
                </label>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-brand-navy">Question Format</span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-brand-offwhite rounded-lg border border-brand-navy/10">
                    {(
                      [
                        { id: 'multiple_choice', label: 'Objective (MCQ)' },
                        { id: 'theory', label: 'Theory / Essay' },
                        { id: 'mixed', label: 'Mixed Paper' },
                      ] as const
                    ).map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setAiQuestionType(fmt.id)}
                        className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                          aiQuestionType === fmt.id
                            ? 'bg-brand-navy text-white'
                            : 'text-brand-navy/70 hover:text-brand-navy'
                        }`}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">Number of Questions</span>
                    <select
                      value={aiQuestionCount}
                      onChange={(e) => setAiQuestionCount(Number(e.target.value))}
                      className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                    >
                      <option value={5}>5 Questions</option>
                      <option value={10}>10 Questions</option>
                      <option value={15}>15 Questions</option>
                      <option value={20}>20 Questions</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">Standard / Level</span>
                    <select
                      value={aiDifficulty}
                      onChange={(e) => setAiDifficulty(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 bg-white text-sm"
                    >
                      <option value="Standard Class Exercise">Class Exercise</option>
                      <option value="BECE / NaCCA Mastery">BECE / NaCCA</option>
                      <option value="WASSCE Exam Standard">WASSCE Standard</option>
                      <option value="Remedial Practice">Remedial Practice</option>
                    </select>
                  </label>
                </div>

                {/* Upload Notes Area */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-brand-navy">
                      Upload Lesson Notes (PDF, TXT, MD, PNG, JPG)
                    </span>
                    <span className="text-[11px] text-brand-navy/55 tabular-nums">
                      {noteFiles.length}/{MAX_NOTE_FILES} files · max 6 MB
                    </span>
                  </div>
                  <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border border-dashed border-brand-navy/25 bg-brand-offwhite hover:border-brand-gold cursor-pointer transition-colors text-center">
                    <Upload className="w-5 h-5 text-brand-gold" />
                    <span className="text-xs font-semibold text-brand-navy">
                      Click to upload lecture notes, PDF handouts, or board photos
                    </span>
                    <span className="text-[11px] text-brand-navy/60">
                      Supports PDF documents, text/markdown notes, and PNG/JPG images
                    </span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.txt,.md,.png,.jpg,.jpeg,application/pdf,text/plain,text/markdown,image/png,image/jpeg"
                      onChange={handleNoteFilesSelect}
                      className="sr-only"
                    />
                  </label>

                  {noteFiles.length > 0 && (
                    <div className="space-y-2">
                      {noteFiles.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-brand-offwhite border border-brand-navy/15 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-brand-gold shrink-0" />
                            <span className="font-medium text-brand-navy truncate">{f.originalName}</span>
                            <span className="text-brand-navy/55 shrink-0 tabular-nums">
                              {formatFileSize(f.sizeBytes)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setNoteFiles((prev) => prev.filter((item) => item.id !== f.id))}
                            aria-label={`Remove ${f.originalName}`}
                            className="p-1 text-red-700 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Or Paste / Supplement Lesson Notes</span>
                  <textarea
                    rows={5}
                    value={aiNotesText}
                    onChange={(e) => setAiNotesText(e.target.value)}
                    placeholder="Paste your topic notes, definitions, formulas, or reading passage here..."
                    className="w-full px-3 py-2.5 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">
                    Optional Instructions for the AI
                  </span>
                  <input
                    value={aiExtraInstructions}
                    onChange={(e) => setAiExtraInstructions(e.target.value)}
                    placeholder="e.g. Focus on Section 2 worked examples and include calculation steps"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>

                <button
                  type="submit"
                  disabled={aiGenerating || assignedSubjects.length === 0}
                  className="w-full min-h-11 inline-flex items-center justify-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-5 py-3 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" />
                  {aiGenerating ? 'Reading Notes & Setting Questions...' : 'Generate Questions from Notes'}
                </button>
              </form>

              {/* Generated Output Column */}
              <div className="lg:col-span-7 space-y-4">
                {aiGenerating ? (
                  <div className="p-10 rounded-xl border border-brand-navy/10 bg-brand-offwhite text-center space-y-3">
                    <Sparkles className="w-6 h-6 text-brand-gold mx-auto" />
                    <p className="font-serif text-lg font-bold text-brand-navy">
                      Analyzing your uploaded notes...
                    </p>
                    <p className="text-xs text-brand-navy/65 max-w-md mx-auto">
                      Crafting {aiQuestionCount} syllabus-aligned questions with verified answers and marking notes.
                    </p>
                  </div>
                ) : !aiResult ? (
                  <div className="p-10 rounded-xl border border-brand-navy/10 bg-brand-offwhite space-y-4">
                    <h3 className="font-serif text-lg font-bold text-brand-navy">
                      Ready to Set Class Questions
                    </h3>
                    <p className="text-sm text-brand-navy/70 leading-relaxed">
                      Upload a PDF handout, textbook photo, or typed notes on the left. Once generated, you can review
                      the questions, toggle the marking scheme, download a printable question sheet, or publish
                      directly into your B.H.G course for students.
                    </p>
                    <div className="grid sm:grid-cols-3 gap-3 pt-2 text-xs text-brand-navy/75">
                      <div className="p-3 rounded-lg bg-white border border-brand-navy/10">
                        <p className="font-semibold text-brand-navy">01. Upload Notes</p>
                        <p className="mt-1">PDF, TXT, Markdown, or photos of class notes.</p>
                      </div>
                      <div className="p-3 rounded-lg bg-white border border-brand-navy/10">
                        <p className="font-semibold text-brand-navy">02. AI Sets Paper</p>
                        <p className="mt-1">Objective MCQs, theory questions, or mixed papers.</p>
                      </div>
                      <div className="p-3 rounded-lg bg-white border border-brand-navy/10">
                        <p className="font-semibold text-brand-navy">03. Publish or Export</p>
                        <p className="mt-1">Send straight to your LMS course or download.</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-brand-navy/15 bg-brand-offwhite/60 p-5 space-y-5">
                    {/* Paper Header + Action Buttons */}
                    <div className="space-y-3 border-b border-brand-navy/10 pb-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-brand-gold">
                          {aiResult.subjectName} · {aiResult.level} · {aiResult.difficulty} ·{' '}
                          <span className="tabular-nums">{aiResult.questions.length} Questions</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAnswerKey((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                        >
                          {showAnswerKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {showAnswerKey ? 'Hide Marking Scheme' : 'Show Marking Scheme'}
                        </button>
                      </div>
                      <input
                        value={editablePaperTitle}
                        onChange={(e) => setEditablePaperTitle(e.target.value)}
                        aria-label="Assessment Title"
                        className="w-full px-3 py-2 rounded-lg border border-brand-navy/15 bg-white font-serif text-lg font-bold text-brand-navy"
                      />
                      <p className="text-xs text-brand-navy/70">{aiResult.sourceSummary}</p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleCopy('paper-student', formatQuestionPaperText(false))}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-gold"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === 'paper-student' ? 'Copied Questions' : 'Copy Questions'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy('paper-key', formatQuestionPaperText(true))}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-gold"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === 'paper-key' ? 'Copied With Answers' : 'Copy With Answers'}
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadPaper}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-gold"
                        >
                          <Download className="w-3.5 h-3.5" /> Download (.txt)
                        </button>
                      </div>
                    </div>

                    {/* Questions List */}
                    <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                      {aiResult.questions.map((q, idx) => (
                        <div
                          key={q.id}
                          className="p-4 rounded-xl bg-white border border-brand-navy/10 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-semibold text-brand-navy leading-snug">
                              <span className="font-mono text-brand-gold mr-2 tabular-nums">
                                {String(idx + 1).padStart(2, '0')}.
                              </span>
                              {q.prompt}
                            </p>
                            <span className="text-[11px] font-mono text-brand-navy/60 whitespace-nowrap shrink-0 tabular-nums">
                              [{q.marks} {q.marks === 1 ? 'mark' : 'marks'}]
                            </span>
                          </div>

                          {q.kind === 'multiple_choice' && Array.isArray(q.options) && (
                            <div className="grid sm:grid-cols-2 gap-1.5 pl-6">
                              {q.options.map((opt, optIdx) => {
                                const isCorrect = showAnswerKey && q.correctIndex === optIdx;
                                return (
                                  <div
                                    key={optIdx}
                                    className={`px-3 py-1.5 rounded-lg text-xs border ${
                                      isCorrect
                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                                        : 'bg-brand-offwhite/60 border-brand-navy/10 text-brand-navy/85'
                                    }`}
                                  >
                                    <span className="font-mono mr-1.5">{String.fromCharCode(65 + optIdx)}.</span>
                                    {opt}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {showAnswerKey && (
                            <div className="pl-6 pt-1 space-y-1 text-xs">
                              <p className="text-emerald-900 font-medium">
                                <span className="font-semibold">Model Answer:</span> {q.modelAnswer}
                              </p>
                              <p className="text-brand-navy/65">
                                <span className="font-semibold text-brand-navy">Explanation:</span> {q.explanation}
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Publish Directly to Assigned Course */}
                    {courses.length > 0 && (
                      <div className="p-4 rounded-xl bg-white border border-brand-navy/15 space-y-3">
                        <p className="text-xs font-semibold text-brand-navy">
                          Publish Question Set to Your Course Portal
                        </p>
                        <div className="grid sm:grid-cols-2 gap-3">
                          <select
                            value={publishCourseId}
                            onChange={(e) => {
                              const nextCourse = courses.find((c) => c.id === e.target.value);
                              setPublishCourseId(e.target.value);
                              setPublishModuleId(nextCourse?.modules[0]?.id || '');
                            }}
                            className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs"
                          >
                            {courses.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.title}
                              </option>
                            ))}
                          </select>
                          <select
                            value={publishModuleId}
                            onChange={(e) => setPublishModuleId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs"
                          >
                            {(selectedPublishCourse?.modules || []).map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {aiResult.questions.some((q) => q.kind === 'multiple_choice') && (
                            <button
                              type="button"
                              disabled={publishingQuiz}
                              onClick={() => handlePublishToCourse('quiz')}
                              className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {publishingQuiz ? 'Publishing...' : 'Publish as Graded Quiz'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={publishingQuiz}
                            onClick={() => handlePublishToCourse('assignment')}
                            className="inline-flex items-center gap-1.5 border border-brand-navy/25 hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors disabled:opacity-60"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {publishingQuiz ? 'Publishing...' : 'Publish as Assignment'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* SECTION 4: STUDENTS CURRENTLY TEACHING */}
        {(tab === 'overview' || tab === 'students') && (
          <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-4">
              <div>
                <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                  <Users className="w-5 h-5 text-brand-gold" /> Students You Are Teaching ({activeStudentsCount})
                </h2>
                <p className="text-xs text-brand-navy/65 mt-0.5">
                  Live count and roster of enrolled scholars with active access to your assigned subjects.
                </p>
              </div>
              <span className="text-xs font-semibold text-brand-navy tabular-nums">
                Total Active Learners: {activeStudentsCount}
              </span>
            </div>

            {loading ? (
              <p className="text-sm text-brand-navy/60 py-4">Loading student roster...</p>
            ) : studentsBySubject.length === 0 ? (
              <p className="text-sm text-brand-navy/65 py-4">
                No assigned courses or enrolled students yet. Once students unlock your subject package, they will
                appear here automatically.
              </p>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {studentsBySubject.map((grp) => (
                  <div
                    key={`${grp.level}-${grp.subjectName}-${grp.courseId}`}
                    className="p-4 rounded-xl border border-brand-navy/10 bg-brand-offwhite/60 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold text-brand-gold">{grp.level}</p>
                        <h3 className="font-serif text-base font-bold text-brand-navy">{grp.subjectName}</h3>
                        <p className="text-[11px] text-brand-navy/60">{grp.courseTitle}</p>
                      </div>
                      <span className="font-serif text-2xl font-bold text-brand-navy tabular-nums">
                        {grp.studentCount}
                      </span>
                    </div>

                    {grp.students.length === 0 ? (
                      <p className="text-xs text-brand-navy/55 pt-1">
                        0 enrolled students in this subject at the moment.
                      </p>
                    ) : (
                      <div className="divide-y divide-brand-navy/10 border-t border-brand-navy/10 pt-2 max-h-44 overflow-y-auto">
                        {grp.students.map((st) => (
                          <div key={st.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-brand-navy truncate">{st.name}</span>
                            <span className="text-brand-navy/60 shrink-0">{st.gradeLevel}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Community Birthdays & Teacher Birthday Privacy Settings */}
        <div className="space-y-6 pt-2">
          <SectionErrorBoundary sectionName="Upcoming Birthdays" silent>
            <UpcomingBirthdaysSection feed={birthdayFeed} compact />
          </SectionErrorBoundary>
          <SectionErrorBoundary sectionName="Birthday Preferences">
            <BirthdayProfileCard onUpdated={loadBirthdayFeed} />
          </SectionErrorBoundary>
        </div>
      </div>
    </div>
  );
};
