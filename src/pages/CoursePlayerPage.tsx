import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Headphones,
  HelpCircle,
  Lock,
  MessageSquare,
  NotebookPen,
  PlayCircle,
  Send,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { AssignmentSubmission, Course, Lesson, LessonDiscussion } from '../types/lms';

export const CoursePlayerPage: React.FC = () => {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const { user, authLoading, sessionExpiredNotice, enrollments, upsertEnrollment, enrollInCourse } = useAuth();

  const [course, setCourse] = useState<Course | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [slideIndex, setSlideIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  // Quiz state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizResult, setQuizResult] = useState<{
    score: number;
    total: number;
    percentage: number;
    passed: boolean;
    breakdown: {
      questionId: string;
      selectedIndex: number;
      correctIndex: number;
      isCorrect: boolean;
      explanation: string;
    }[];
  } | null>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  // Assignment state
  const [assignments, setAssignments] = useState<AssignmentSubmission[]>([]);
  const [assignmentText, setAssignmentText] = useState('');
  const [submittingAssignment, setSubmittingAssignment] = useState(false);
  const [assignmentBanner, setAssignmentBanner] = useState('');

  // Notes & Discussion state
  const [activePanel, setActivePanel] = useState<'notes' | 'discussion'>('notes');
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedMsg, setNoteSavedMsg] = useState('');
  const [discussions, setDiscussions] = useState<LessonDiscussion[]>([]);
  const [discussionInput, setDiscussionInput] = useState('');

  const grantedKey = user?.grantedCourseIds?.join(',') || '';

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    setLoading(true);
    setError('');
    setActionError('');
    api
      .getCourse(courseId)
      .then((res) => {
        if (!active) return;
        setCourse(res.course);
        const modules = Array.isArray(res?.course?.modules) ? res.course.modules : [];
        const firstLesson = modules[0]?.lessons?.[0];
        if (firstLesson) {
          setActiveLessonId((prev) => {
            const existsInCourse = modules.some((m) => Array.isArray(m?.lessons) && m.lessons.some((l) => l.id === prev));
            return existsInCourse ? prev : firstLesson.id;
          });
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load course.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseId, user?.id, grantedKey]);

  useEffect(() => {
    if (!user) return;
    api
      .getAssignments()
      .then((res) => setAssignments(Array.isArray(res?.assignments) ? res.assignments : []))
      .catch(() => {});
  }, [user]);

  const enrollment = (Array.isArray(enrollments) ? enrollments : []).find((e) => e.courseId === courseId);
  const allLessons: Lesson[] =
    course && Array.isArray(course.modules)
      ? course.modules.flatMap((m) => (Array.isArray(m?.lessons) ? m.lessons : []))
      : [];
  const activeLesson = allLessons.find((l) => l.id === activeLessonId) || allLessons[0] || null;
  const savedLessonNote = activeLesson ? enrollment?.notesByLesson?.[activeLesson.id] || '' : '';
  const existingLessonAssignmentText =
    activeLesson && courseId
      ? assignments.find((a) => a.courseId === courseId && a.lessonId === activeLesson.id)?.submissionText || ''
      : '';

  useEffect(() => {
    if (!courseId || !activeLesson) return;
    setSlideIndex(0);
    setQuizAnswers({});
    setQuizResult(null);
    setAssignmentBanner('');
    setNoteSavedMsg('');
    setActionError('');
    setNoteDraft(savedLessonNote);
    setAssignmentText(existingLessonAssignmentText);

    if (activeLesson.isLocked) {
      setDiscussions([]);
      return;
    }

    api
      .getDiscussions(courseId, activeLesson.id)
      .then((res) => setDiscussions(Array.isArray(res?.discussions) ? res.discussions : []))
      .catch(() => setDiscussions([]));
  }, [courseId, activeLesson?.id, activeLesson?.isLocked, user?.id]);

  useEffect(() => {
    if (savedLessonNote) {
      setNoteDraft((prev) => (prev ? prev : savedLessonNote));
    }
  }, [savedLessonNote]);

  useEffect(() => {
    if (existingLessonAssignmentText) {
      setAssignmentText((prev) => (prev ? prev : existingLessonAssignmentText));
    }
  }, [existingLessonAssignmentText]);

  if (loading || authLoading) {
    return (
      <div className="pt-28 pb-20 px-6 max-w-7xl mx-auto">
        <div className="h-10 w-64 bg-brand-navy/10 rounded animate-pulse mb-6" />
        <div className="h-96 bg-brand-navy/10 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (error || !course || !activeLesson) {
    const isTrackRestriction = error.toLowerCase().includes('track restricted');
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-4">
        <h2 className="font-serif text-3xl font-bold text-brand-navy">
          {isTrackRestriction ? 'Track Restricted' : 'Classroom Unavailable'}
        </h2>
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          {error || 'Course lessons could not be loaded.'}
        </p>
        <Link
          to="/courses"
          className="inline-block bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors"
        >
          View Your Track Courses
        </Link>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-5">
        <h1 className="font-serif text-3xl font-bold text-brand-navy">Sign In to Access Course Classroom</h1>
        {sessionExpiredNotice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {sessionExpiredNotice}
          </div>
        )}
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          Sign in or create a free B.H.G student account to track your completed lessons, submit quizzes, and earn your
          certificate for <span className="font-semibold text-brand-navy">{course.title}</span>.
        </p>
        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => navigate(`/login?redirect=${encodeURIComponent(`/learn/${course.id}`)}`)}
            className="bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors"
          >
            Sign In / Create Account
          </button>
          <Link
            to={`/courses/${course.id}`}
            className="border border-brand-navy/20 text-brand-navy px-5 py-3 rounded-lg text-sm font-semibold"
          >
            Back to Syllabus
          </Link>
        </div>
      </div>
    );
  }

  const completedIds = Array.isArray(enrollment?.completedLessonIds) ? enrollment.completedLessonIds : [];
  const completedCount = completedIds.length;
  const progressPct = allLessons.length > 0 ? Math.round((completedCount / allLessons.length) * 100) : 0;
  const isLessonComplete = completedIds.includes(activeLesson.id);
  const activeAssignment = assignments.find((a) => a.courseId === course.id && a.lessonId === activeLesson.id);
  const previousQuizSummary = enrollment?.quizScores?.[activeLesson.id];

  const handleMarkComplete = async () => {
    setActionError('');
    try {
      const res = await api.completeLesson(course.id, activeLesson.id);
      upsertEnrollment(res.enrollment);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save progress.');
    }
  };

  const handleDownloadStudySheet = () => {
    const lines = [
      `B.H.G EDUCATION CONSULT — STUDY SHEET`,
      `Course: ${course.title} (${course.level})`,
      `Lesson: ${activeLesson.title}`,
      `Instructor: ${course.instructorName}`,
      `--------------------------------------------------`,
      '',
      activeLesson.summary,
      '',
      ...(activeLesson.keyFormulas?.length
        ? ['KEY FORMULAS & RULES:', ...activeLesson.keyFormulas.map((f) => `• ${f}`), '']
        : []),
      'LESSON NOTES:',
      ...activeLesson.contentMarkdown,
      ...(noteDraft ? ['', 'MY PERSONAL REVISION NOTES:', noteDraft] : []),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${course.id}-${activeLesson.id}-study-notes.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveNote = async () => {
    try {
      if (!enrollment) {
        await enrollInCourse(course.id);
      }
      const res = await api.saveNote(course.id, activeLesson.id, noteDraft);
      upsertEnrollment(res.enrollment);
      setNoteSavedMsg('Study notes saved.');
    } catch (err) {
      setNoteSavedMsg(err instanceof Error ? err.message : 'Could not save notes.');
    }
  };

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson.quizQuestions) return;
    setActionError('');
    setSubmittingQuiz(true);
    try {
      const res = await api.submitQuiz(course.id, activeLesson.id, quizAnswers);
      setQuizResult({
        score: res.score,
        total: res.total,
        percentage: res.percentage,
        passed: res.passed,
        breakdown: res.breakdown,
      });
      upsertEnrollment(res.enrollment);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to grade quiz.');
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingAssignment(true);
    setAssignmentBanner('');
    setActionError('');
    try {
      const res = await api.submitAssignment(course.id, activeLesson.id, assignmentText);
      upsertEnrollment(res.enrollment);
      setAssignments((prev) => {
        const exists = prev.some((a) => a.id === res.assignment.id);
        return exists ? prev.map((a) => (a.id === res.assignment.id ? res.assignment : a)) : [res.assignment, ...prev];
      });
      setAssignmentBanner('Assignment submitted for faculty grading.');
    } catch (err) {
      setAssignmentBanner(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmittingAssignment(false);
    }
  };

  const handlePostDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discussionInput.trim()) return;
    setActionError('');
    try {
      const res = await api.postDiscussion(course.id, activeLesson.id, discussionInput);
      setDiscussions((prev) => [...prev, res.discussion]);
      setDiscussionInput('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to post question.');
    }
  };

  const currentIdx = allLessons.findIndex((l) => l.id === activeLesson.id);
  const prevLesson = currentIdx > 0 ? allLessons[currentIdx - 1] : null;
  const nextLesson = currentIdx >= 0 && currentIdx < allLessons.length - 1 ? allLessons[currentIdx + 1] : null;

  return (
    <div className="pt-22 pb-16 px-4 sm:px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto">
        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-b border-brand-navy/10 mb-6">
          <div className="flex items-center gap-2 text-xs text-brand-navy/65">
            <Link to="/courses" className="hover:text-brand-navy font-medium">
              Courses
            </Link>
            <span>/</span>
            <Link to={`/courses/${course.id}`} className="hover:text-brand-navy font-medium truncate max-w-[200px]">
              {course.title}
            </Link>
            <span>/</span>
            <span className="text-brand-navy font-semibold truncate max-w-[220px]">{activeLesson.title}</span>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-xs font-semibold text-brand-navy tabular-nums">
              Progress: {completedCount}/{allLessons.length} ({progressPct}%)
            </span>
            {enrollment?.certificateId && (
              <Link
                to="/portal"
                className="inline-flex items-center gap-1.5 bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold"
              >
                <Award className="w-3.5 h-3.5" /> View Certificate
              </Link>
            )}
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Left Syllabus Sidebar */}
          <aside className="lg:col-span-4 bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
            <div className="p-5 border-b border-brand-navy/10 space-y-3">
              <p className="text-xs font-medium text-brand-gold">{course.subject}</p>
              <h2 className="font-serif text-lg font-bold text-brand-navy leading-snug">{course.title}</h2>
              <div className="h-2 bg-brand-navy/10 rounded-full overflow-hidden">
                <div className="h-full bg-brand-gold transition-all duration-300" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            <div className="divide-y divide-brand-navy/10 max-h-[640px] overflow-y-auto">
              {(Array.isArray(course.modules) ? course.modules : []).map((mod) => (
                <div key={mod.id} className="p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy/70 px-2">{mod.title}</h3>
                  <div className="space-y-1">
                    {(Array.isArray(mod.lessons) ? mod.lessons : []).map((les) => {
                      const active = les.id === activeLesson.id;
                      const done = completedIds.includes(les.id);
                      const Icon =
                        les.type === 'quiz'
                          ? HelpCircle
                          : les.type === 'assignment'
                            ? FileText
                            : les.type === 'reading'
                              ? BookOpen
                              : PlayCircle;
                      return (
                        <button
                          key={les.id}
                          type="button"
                          onClick={() => setActiveLessonId(les.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-3 transition-colors ${
                            active
                              ? 'bg-brand-navy text-white'
                              : 'hover:bg-brand-offwhite text-brand-navy/85'
                          }`}
                        >
                          {done ? (
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-brand-gold' : 'text-emerald-600'}`}
                            />
                          ) : les.isLocked ? (
                            <Lock
                              className={`w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-brand-gold' : 'text-brand-navy/40'}`}
                            />
                          ) : (
                            <Icon className="w-4 h-4 shrink-0 mt-0.5 text-brand-gold" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium leading-snug">{les.title}</p>
                            <p className={`text-xs mt-0.5 tabular-nums ${active ? 'text-white/70' : 'text-brand-navy/50'}`}>
                              {les.durationMinutes} mins
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>

          {/* Main Learning Workspace */}
          <div className="lg:col-span-8 space-y-6">
            {actionError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-center justify-between gap-3">
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError('')}
                  className="text-red-700 hover:underline font-semibold shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}
            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 md:p-8 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-navy/10 pb-5">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-brand-gold capitalize">
                    {activeLesson.type.replace('_', ' ')} · {activeLesson.durationMinutes} mins
                  </p>
                  <h1 className="font-serif text-2xl md:text-3xl font-bold text-brand-navy">{activeLesson.title}</h1>
                  <p className="text-sm text-brand-navy/70">{activeLesson.summary}</p>
                </div>

                {!activeLesson.isLocked && (
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleDownloadStudySheet}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/15 hover:border-brand-navy text-xs font-semibold text-brand-navy transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" /> Study Sheet
                    </button>
                    {activeLesson.type !== 'quiz' && activeLesson.type !== 'assignment' && (
                      <button
                        type="button"
                        onClick={handleMarkComplete}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                          isLessonComplete
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-brand-navy hover:bg-brand-gold text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isLessonComplete ? 'Completed' : 'Mark Complete'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!activeLesson.isLocked && activeLesson.classroomJoinPath && (
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-gold/40 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
                      <Video className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                        Scheduled B.H.G Virtual Classroom for This Lesson
                      </p>
                      <p className="text-xs text-brand-navy font-medium">
                        {activeLesson.classroomScheduledAt || 'Scheduled Live Session (GMT)'}
                      </p>
                      <p className="text-xs text-brand-navy/65">
                        Join directly inside the B.H.G Virtual Classroom with two-way video or low-bandwidth audio-only mode.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to={activeLesson.classroomJoinPath}
                      className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Video className="w-3.5 h-3.5" /> Join Video Class
                    </Link>
                    <Link
                      to={`${activeLesson.classroomJoinPath}${activeLesson.classroomJoinPath.includes('?') ? '&' : '?'}mode=audio_only`}
                      className="inline-flex items-center gap-1.5 border border-brand-navy/25 hover:border-brand-navy bg-white text-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Headphones className="w-3.5 h-3.5 text-brand-gold" /> Audio-Only
                    </Link>
                  </div>
                </div>
              )}

              {activeLesson.isLocked ? (
                <div className="p-8 rounded-xl bg-brand-offwhite border border-brand-gold/40 text-center space-y-4">
                  <div className="w-12 h-12 rounded-full bg-white border border-brand-gold/40 flex items-center justify-center mx-auto">
                    <Lock className="w-5 h-5 text-brand-gold" />
                  </div>
                  <h2 className="font-serif text-2xl font-bold text-brand-navy">Online Monthly Tuition Plan Required</h2>
                  <p className="text-sm text-brand-navy/75 max-w-lg mx-auto leading-relaxed">
                    {user.subjectAccess?.[course.id]?.status === 'pending'
                      ? `Your tuition plan payment reference (${user.subjectAccess[course.id].paymentReference}) is awaiting confirmation from B.H.G Administration. Full lessons, slides, quizzes, and assignments will unlock automatically once approved.`
                      : `${course.subject} unlocks through an Online Monthly Tuition Plan (Core Only or Core + Electives). Choose a plan to send a payment prompt and unlock your ${course.level} subjects.`}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <Link
                      to={`/packages?courseId=${encodeURIComponent(course.id)}`}
                      className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                    >
                      Choose Online Monthly Tuition Plan
                    </Link>
                    <Link
                      to="/portal"
                      className="border border-brand-navy/20 hover:border-brand-navy text-brand-navy px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                    >
                      Return to Student Portal
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {/* Interactive Slide Deck (for video_lesson with slides) */}
                  {activeLesson.slides && activeLesson.slides.length > 0 && (
                <div className="bg-brand-navy text-white rounded-xl p-6 md:p-8 space-y-5">
                  <div className="flex items-center justify-between gap-4 text-xs text-brand-gold-light">
                    <span className="font-semibold uppercase tracking-wider">Interactive Lecture Deck</span>
                    <span className="font-mono tabular-nums">
                      Slide {slideIndex + 1} / {activeLesson.slides.length}
                    </span>
                  </div>

                  <div className="space-y-4 min-h-[150px]">
                    <h3 className="font-serif text-xl md:text-2xl font-bold text-white">
                      {activeLesson.slides[slideIndex].title}
                    </h3>
                    <p className="text-white/85 text-sm md:text-base leading-relaxed">
                      {activeLesson.slides[slideIndex].keyPoint}
                    </p>
                    {activeLesson.slides[slideIndex].workedExample && (
                      <div className="bg-white/10 border border-white/15 rounded-lg p-4">
                        <p className="text-xs font-semibold text-brand-gold mb-1">Worked Example</p>
                        <p className="font-mono text-xs md:text-sm text-white/90 leading-relaxed">
                          {activeLesson.slides[slideIndex].workedExample}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-white/15">
                    <button
                      type="button"
                      disabled={slideIndex === 0}
                      onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-semibold transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" /> Previous Slide
                    </button>
                    <div className="flex items-center gap-2">
                      {activeLesson.slides.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`Go to slide ${idx + 1}`}
                          onClick={() => setSlideIndex(idx)}
                          className={`h-2 rounded-full transition-all ${
                            idx === slideIndex ? 'w-6 bg-brand-gold' : 'w-2 bg-white/30'
                          }`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={slideIndex >= activeLesson.slides.length - 1}
                      onClick={() => setSlideIndex((i) => Math.min(activeLesson.slides!.length - 1, i + 1))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-gold hover:bg-white hover:text-brand-navy disabled:opacity-40 text-xs font-semibold transition-colors"
                    >
                      Next Slide <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Key Formulas Box */}
              {activeLesson.keyFormulas && activeLesson.keyFormulas.length > 0 && (
                <div className="bg-brand-offwhite rounded-xl border border-brand-gold/35 p-5 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                    Key Formulas & Rules
                  </h4>
                  <ul className="space-y-1.5 font-mono text-xs md:text-sm text-brand-navy/90">
                    {activeLesson.keyFormulas.map((formula, i) => (
                      <li key={i}>• {formula}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Core Lesson Content */}
              <div className="space-y-4 text-brand-navy/80 text-sm md:text-base leading-relaxed">
                {(Array.isArray(activeLesson.contentMarkdown) ? activeLesson.contentMarkdown : []).map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>

              {/* Interactive Quiz View */}
              {activeLesson.type === 'quiz' && activeLesson.quizQuestions && (
                <div className="pt-4 border-t border-brand-navy/10 space-y-6">
                  {previousQuizSummary && !quizResult && (
                    <div className="p-4 rounded-lg bg-brand-offwhite border border-brand-gold/30 flex flex-wrap items-center justify-between gap-3 text-sm">
                      <span className="font-medium text-brand-navy">
                        Best Recorded Score:{' '}
                        <strong className="font-mono tabular-nums">
                          {previousQuizSummary.score}/{previousQuizSummary.total} ({previousQuizSummary.percentage}%)
                        </strong>
                      </span>
                      <span className="text-xs text-brand-navy/60 tabular-nums">
                        Attempts: {previousQuizSummary.attempts}
                      </span>
                    </div>
                  )}

                  {quizResult && (
                    <div
                      className={`p-5 rounded-xl border ${
                        quizResult.passed ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                            {quizResult.passed ? 'Assessment Passed' : 'Review Recommended'}
                          </p>
                          <p className="font-serif text-2xl font-bold text-brand-navy mt-1 tabular-nums">
                            Score: {quizResult.score} / {quizResult.total} ({quizResult.percentage}%)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setQuizResult(null);
                            setQuizAnswers({});
                          }}
                          className="bg-brand-navy text-white px-4 py-2 rounded-lg text-xs font-semibold hover:bg-brand-gold transition-colors"
                        >
                          Retake Quiz
                        </button>
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleSubmitQuiz} className="space-y-6">
                    {activeLesson.quizQuestions.map((q, qIdx) => {
                      const resultItem = quizResult?.breakdown.find((b) => b.questionId === q.id);
                      return (
                        <div key={q.id} className="p-5 rounded-xl border border-brand-navy/10 bg-brand-offwhite space-y-3">
                          <p className="font-semibold text-brand-navy text-sm md:text-base">
                            <span className="font-mono text-brand-gold mr-2 tabular-nums">Q{qIdx + 1}.</span>
                            {q.prompt}
                          </p>
                          <div className="space-y-2">
                            {q.options.map((opt, optIdx) => {
                              const checked = quizAnswers[q.id] === optIdx;
                              const isCorrectOpt = resultItem && resultItem.correctIndex === optIdx;
                              const isWrongSelected =
                                resultItem && resultItem.selectedIndex === optIdx && !resultItem.isCorrect;

                              return (
                                <label
                                  key={optIdx}
                                  className={`flex items-center gap-3 p-3 rounded-lg border text-sm cursor-pointer transition-colors ${
                                    isCorrectOpt
                                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-medium'
                                      : isWrongSelected
                                        ? 'bg-red-50 border-red-300 text-red-900'
                                        : checked
                                          ? 'bg-white border-brand-navy text-brand-navy font-medium'
                                          : 'bg-white border-brand-navy/10 hover:border-brand-navy/30'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={q.id}
                                    disabled={Boolean(quizResult)}
                                    checked={checked}
                                    onChange={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                                    className="w-4 h-4 accent-brand-navy"
                                  />
                                  <span>{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                          {resultItem && (
                            <p className="text-xs text-brand-navy/80 pt-2 border-t border-brand-navy/10 leading-relaxed">
                              <strong>Explanation:</strong> {resultItem.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}

                    {!quizResult && (
                      <button
                        type="submit"
                        disabled={
                          submittingQuiz || Object.keys(quizAnswers).length < activeLesson.quizQuestions.length
                        }
                        className="bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50"
                      >
                        {submittingQuiz ? 'Grading...' : 'Submit & Grade Quiz'}
                      </button>
                    )}
                  </form>
                </div>
              )}

              {/* Assignment Submission View */}
              {activeLesson.type === 'assignment' && (
                <div className="pt-4 border-t border-brand-navy/10 space-y-5">
                  <div className="p-5 rounded-xl bg-brand-offwhite border border-brand-gold/35 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy">Assignment Prompt</h3>
                    <p className="text-sm text-brand-navy/85 whitespace-pre-line leading-relaxed">
                      {activeLesson.assignmentPrompt}
                    </p>
                  </div>

                  {activeAssignment?.status === 'graded' && (
                    <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                          Graded by B.H.G Faculty
                        </span>
                        <span className="font-mono font-bold text-lg text-emerald-900 tabular-nums">
                          {activeAssignment.grade} / 100
                        </span>
                      </div>
                      <p className="text-sm text-emerald-950">{activeAssignment.feedback}</p>
                    </div>
                  )}

                  <form onSubmit={handleSubmitAssignment} className="space-y-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Your Written Working / Response</span>
                      <textarea
                        rows={7}
                        required
                        value={assignmentText}
                        onChange={(e) => setAssignmentText(e.target.value)}
                        placeholder="Type your full step-by-step working or essay here..."
                        className="w-full p-4 rounded-xl border border-brand-navy/20 focus:border-brand-navy outline-none text-sm leading-relaxed"
                      />
                    </label>
                    {assignmentBanner && <p className="text-xs font-medium text-emerald-700">{assignmentBanner}</p>}
                    <button
                      type="submit"
                      disabled={submittingAssignment}
                      className="bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60"
                    >
                      {submittingAssignment
                        ? 'Submitting...'
                        : activeAssignment
                          ? 'Update Submission'
                          : 'Submit for Grading'}
                    </button>
                  </form>
                </div>
              )}
                </>
              )}

              {/* Lesson Next / Previous Stepper */}
              <div className="pt-6 border-t border-brand-navy/10 flex items-center justify-between gap-4">
                {prevLesson ? (
                  <button
                    type="button"
                    onClick={() => setActiveLessonId(prevLesson.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy hover:text-brand-gold transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" /> {prevLesson.title}
                  </button>
                ) : (
                  <span />
                )}

                {nextLesson && (
                  <button
                    type="button"
                    onClick={() => setActiveLessonId(nextLesson.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy hover:text-brand-gold transition-colors"
                  >
                    {nextLesson.title} <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Study Notes & Lesson Q&A Panel */}
            <div className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
              <div className="flex border-b border-brand-navy/10">
                <button
                  type="button"
                  onClick={() => setActivePanel('notes')}
                  className={`flex items-center gap-2 px-6 py-3.5 text-xs font-semibold border-b-2 transition-colors ${
                    activePanel === 'notes'
                      ? 'border-brand-gold text-brand-navy bg-brand-offwhite'
                      : 'border-transparent text-brand-navy/60 hover:text-brand-navy'
                  }`}
                >
                  <NotebookPen className="w-4 h-4" /> Personal Study Notes
                </button>
                <button
                  type="button"
                  onClick={() => setActivePanel('discussion')}
                  className={`flex items-center gap-2 px-6 py-3.5 text-xs font-semibold border-b-2 transition-colors ${
                    activePanel === 'discussion'
                      ? 'border-brand-gold text-brand-navy bg-brand-offwhite'
                      : 'border-transparent text-brand-navy/60 hover:text-brand-navy'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" /> Lesson Q&A ({discussions.length})
                </button>
              </div>

              {activePanel === 'notes' ? (
                <div className="p-6 space-y-4">
                  <textarea
                    rows={4}
                    value={noteDraft}
                    onChange={(e) => {
                      setNoteDraft(e.target.value);
                      setNoteSavedMsg('');
                    }}
                    placeholder="Jot down formulas, mnemonics, or questions to revisit before exams..."
                    className="w-full p-3.5 rounded-lg border border-brand-navy/15 focus:border-brand-navy outline-none text-sm"
                  />
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-emerald-700 font-medium">{noteSavedMsg}</span>
                    <button
                      type="button"
                      onClick={handleSaveNote}
                      className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      Save Notes
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-6 space-y-5">
                  {discussions.length === 0 ? (
                    <p className="text-sm text-brand-navy/60">
                      No questions posted on this lesson yet. Ask a question below and a B.H.G tutor will respond.
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-64 overflow-y-auto">
                      {discussions.map((d) => (
                        <div key={d.id} className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                          <div className="flex items-center justify-between text-xs text-brand-navy/60 mb-1">
                            <span className="font-semibold text-brand-navy">
                              {d.userName}{' '}
                              {d.userRole !== 'student' ? `· ${d.userRole.toUpperCase()}` : ''}
                            </span>
                            <span className="tabular-nums">{new Date(d.createdAt).toLocaleDateString()}</span>
                          </div>
                          <p className="text-sm text-brand-navy/85">{d.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handlePostDiscussion} className="flex gap-3">
                    <input
                      type="text"
                      value={discussionInput}
                      onChange={(e) => setDiscussionInput(e.target.value)}
                      placeholder="Ask a question about this lesson..."
                      className="flex-1 px-3.5 py-2.5 rounded-lg border border-brand-navy/15 focus:border-brand-navy outline-none text-sm"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" /> Post
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
