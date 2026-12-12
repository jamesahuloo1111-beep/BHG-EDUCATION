import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  Lock,
  Maximize2,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatGhanaDateTime } from '../lib/time';
import type {
  ExamAttempt,
  ExamQuestion,
  ExamViolationType,
  OnlineExam,
} from '../types/lms';

type AnswerDraftMap = Record<
  string,
  { selectedOptionIndex?: number; booleanAnswer?: boolean; textAnswer?: string }
>;

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function isQuestionAnswered(q: ExamQuestion, draft: AnswerDraftMap[string] | undefined): boolean {
  if (!draft) return false;
  if (q.type === 'multiple_choice') return typeof draft.selectedOptionIndex === 'number';
  if (q.type === 'true_false') return typeof draft.booleanAnswer === 'boolean';
  return typeof draft.textAnswer === 'string' && draft.textAnswer.trim().length > 0;
}

export const StudentExamRunnerPage: React.FC = () => {
  const { examId = '' } = useParams();
  const { user, authLoading, sessionExpiredNotice } = useAuth();

  const [stage, setStage] = useState<'loading' | 'instructions' | 'active' | 'submitted'>('loading');
  const [examMeta, setExamMeta] = useState<(Omit<OnlineExam, 'questions'> & { questionCount: number }) | null>(null);
  const [activeExam, setActiveExam] = useState<OnlineExam | null>(null);
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  const [answers, setAnswers] = useState<AnswerDraftMap>({});
  const [currentIdx, setCurrentIdx] = useState(0);

  // Timer & Autosave state
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  // Security monitoring state
  const [violationCount, setViolationCount] = useState(0);
  const [securityWarning, setSecurityWarning] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Post-submission Review state
  const [reviewExam, setReviewExam] = useState<OnlineExam | null>(null);
  const [loadingReview, setLoadingReview] = useState(false);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  const answersRef = useRef<AnswerDraftMap>({});
  const attemptRef = useRef<ExamAttempt | null>(null);
  const autoSubmittingRef = useRef(false);
  const lastViolationByTypeRef = useRef<Record<string, number>>({});
  const autosaveTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    attemptRef.current = attempt;
  }, [attempt]);

  const hydrateDraftsFromAttempt = (att: ExamAttempt): AnswerDraftMap => {
    const next: AnswerDraftMap = {};
    for (const [qId, entry] of Object.entries(att.answers || {})) {
      next[qId] = {
        selectedOptionIndex: entry.selectedOptionIndex,
        booleanAnswer: entry.booleanAnswer,
        textAnswer: entry.textAnswer,
      };
    }
    return next;
  };

  // Load exam info on mount
  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== 'student') {
      setStage('instructions');
      return;
    }

    let cancelled = false;
    const loadInfo = async () => {
      setError('');
      try {
        const info = await api.getStudentExamInfo(examId);
        if (cancelled) return;
        setExamMeta(info.exam);

        if (info.attempt && info.attempt.status === 'in_progress') {
          // Immediately resume active timed exam session
          const session = await api.startStudentExam(examId);
          if (cancelled) return;
          setActiveExam(session.exam);
          setAttempt(session.attempt);
          setViolationCount(session.attempt.violationCount || 0);
          setAnswers(hydrateDraftsFromAttempt(session.attempt));
          setRemainingSeconds(session.remainingSeconds);
          setStage(session.autoSubmitted || session.attempt.status !== 'in_progress' ? 'submitted' : 'active');
        } else if (info.attempt && info.attempt.status !== 'in_progress') {
          setAttempt(info.attempt);
          setViolationCount(info.attempt.violationCount || 0);
          setStage('submitted');
        } else {
          setStage('instructions');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load examination details.');
          setStage('instructions');
        }
      }
    };
    loadInfo();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user?.id, user?.role, examId]);

  const logSecurityViolation = useCallback(
    async (type: ExamViolationType, detail: string) => {
      const currentAttempt = attemptRef.current;
      if (!currentAttempt || currentAttempt.status !== 'in_progress') return;

      // Throttle identical event type within 1.5s to prevent blur+visibility double-firing
      const now = Date.now();
      const last = lastViolationByTypeRef.current[type] || 0;
      if (now - last < 1500) return;
      lastViolationByTypeRef.current[type] = now;

      setSecurityWarning(`Security event recorded: ${detail}. Your teacher has been notified.`);
      try {
        const res = await api.recordExamViolation(examId, currentAttempt.id, { type, detail });
        setViolationCount(res.violationCount);
      } catch {
        // Fallback increment locally so student sees warning
        setViolationCount((c) => c + 1);
      }
    },
    [examId]
  );

  const performSubmit = useCallback(
    async (autoSubmitted = false, reason?: string) => {
      const currentAttempt = attemptRef.current;
      if (!currentAttempt || currentAttempt.status !== 'in_progress') return;
      if (autoSubmittingRef.current) return;
      autoSubmittingRef.current = true;
      setSubmitting(true);
      setError('');

      try {
        const res = await api.submitStudentExam(examId, currentAttempt.id, {
          answers: answersRef.current,
          autoSubmitted,
          reason,
        });
        setAttempt(res.attempt);
        setViolationCount(res.attempt.violationCount || 0);
        setConfirmSubmit(false);
        setStage('submitted');
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (err) {
        autoSubmittingRef.current = false;
        setError(err instanceof Error ? err.message : 'Unable to submit examination. Please retry immediately.');
      } finally {
        setSubmitting(false);
      }
    },
    [examId]
  );

  const performAutosave = useCallback(async () => {
    const currentAttempt = attemptRef.current;
    if (!currentAttempt || currentAttempt.status !== 'in_progress') return;
    setSavingStatus('saving');
    try {
      const res = await api.autosaveExamAnswers(examId, currentAttempt.id, answersRef.current);
      if (res.autoSubmitted && res.attempt) {
        setAttempt(res.attempt);
        setStage('submitted');
        return;
      }
      setRemainingSeconds(res.remainingSeconds);
      setSavingStatus('saved');
      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSavedLabel(nowTime);
    } catch {
      setSavingStatus('error');
    }
  }, [examId]);

  // Debounced autosave whenever answers change during active exam
  const updateAnswer = (
    questionId: string,
    patch: { selectedOptionIndex?: number; booleanAnswer?: boolean; textAnswer?: string }
  ) => {
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: { ...prev[questionId], ...patch } };
      answersRef.current = next;
      return next;
    });
    if (autosaveTimeoutRef.current !== null) {
      window.clearTimeout(autosaveTimeoutRef.current);
    }
    autosaveTimeoutRef.current = window.setTimeout(() => {
      performAutosave();
    }, 2000);
  };

  // Countdown tick + periodic server timer sync during active stage
  useEffect(() => {
    if (stage !== 'active') return;

    const tick = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          performSubmit(true, 'Time limit expired');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const periodicSync = window.setInterval(() => {
      performAutosave();
    }, 20_000);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(periodicSync);
      if (autosaveTimeoutRef.current !== null) {
        window.clearTimeout(autosaveTimeoutRef.current);
      }
    };
  }, [stage, performAutosave, performSubmit]);

  // Active Examination Security Monitoring & Deterrence Listeners
  useEffect(() => {
    if (stage !== 'active') return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        logSecurityViolation('tab_switch', 'Switched away from the examination tab');
      }
    };

    const onWindowBlur = () => {
      if (!document.hidden) {
        logSecurityViolation('window_blur', 'Left or unfocused the examination window');
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      logSecurityViolation('context_menu', 'Right-click context menu blocked');
    };

    const onCopyOrCut = (e: ClipboardEvent) => {
      e.preventDefault();
      logSecurityViolation('copy_attempt', 'Attempted to copy or cut examination content');
    };

    const onPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      logSecurityViolation('paste_attempt', 'Attempted to paste content into the examination');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      // PrintScreen key
      if (e.key === 'PrintScreen') {
        e.preventDefault();
        logSecurityViolation('screenshot_shortcut', 'PrintScreen key pressed during examination');
        return;
      }
      // macOS screenshot shortcuts (Cmd+Shift+3 / 4 / 5) or Windows/Browser capture (Ctrl+Shift+S)
      if ((e.metaKey && e.shiftKey && ['3', '4', '5'].includes(key)) || (e.ctrlKey && e.shiftKey && key === 's')) {
        e.preventDefault();
        logSecurityViolation('screenshot_shortcut', 'Screenshot keyboard shortcut detected');
        return;
      }
      // Print attempt (Ctrl+P / Cmd+P)
      if (mod && key === 'p') {
        e.preventDefault();
        logSecurityViolation('print_attempt', 'Print shortcut blocked during examination');
        return;
      }
      // Copy / Cut / Paste shortcuts
      if (mod && (key === 'c' || key === 'x')) {
        e.preventDefault();
        logSecurityViolation('copy_attempt', 'Keyboard copy/cut shortcut blocked');
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        logSecurityViolation('paste_attempt', 'Keyboard paste shortcut blocked');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        logSecurityViolation('screenshot_shortcut', 'PrintScreen key detected');
      }
    };

    const onBeforePrint = () => {
      logSecurityViolation('print_attempt', 'Browser print dialog triggered during examination');
    };

    const onFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFs);
      if (!activeFs) {
        logSecurityViolation('fullscreen_exit', 'Exited fullscreen examination mode');
      }
    };

    // Intercept supported browser screen-capture API if invoked during exam
    const mediaDevices = navigator.mediaDevices as (MediaDevices & { getDisplayMedia?: unknown }) | undefined;
    const originalGetDisplayMedia =
      mediaDevices && typeof mediaDevices.getDisplayMedia === 'function'
        ? mediaDevices.getDisplayMedia.bind(mediaDevices)
        : null;

    if (mediaDevices && originalGetDisplayMedia) {
      try {
        Object.defineProperty(mediaDevices, 'getDisplayMedia', {
          configurable: true,
          writable: true,
          value: async () => {
            logSecurityViolation('display_capture_attempt', 'Browser screen capture API invoked during examination');
            throw new DOMException('Screen capture is disabled during active B.H.G examinations.', 'NotAllowedError');
          },
        });
      } catch {
        // Some browsers disallow overriding getDisplayMedia; ignore gracefully
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopyOrCut);
    document.addEventListener('cut', onCopyOrCut);
    document.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('beforeprint', onBeforePrint);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onCopyOrCut);
      document.removeEventListener('cut', onCopyOrCut);
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('beforeprint', onBeforePrint);
      document.removeEventListener('fullscreenchange', onFullscreenChange);

      if (mediaDevices && originalGetDisplayMedia) {
        try {
          Object.defineProperty(mediaDevices, 'getDisplayMedia', {
            configurable: true,
            writable: true,
            value: originalGetDisplayMedia,
          });
        } catch {
          // ignore restore failure
        }
      }
    };
  }, [stage, logSecurityViolation]);

  const handleStartExam = async () => {
    setStarting(true);
    setError('');
    try {
      const session = await api.startStudentExam(examId);
      setActiveExam(session.exam);
      setAttempt(session.attempt);
      setViolationCount(session.attempt.violationCount || 0);
      setAnswers(hydrateDraftsFromAttempt(session.attempt));
      setRemainingSeconds(session.remainingSeconds);
      if (session.autoSubmitted || session.attempt.status !== 'in_progress') {
        setStage('submitted');
      } else {
        setStage('active');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start examination.');
    } finally {
      setStarting(false);
    }
  };

  const handleEnterFullscreen = () => {
    if (document.documentElement.requestFullscreen) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    }
  };

  const handleLoadReview = async () => {
    if (!attempt) return;
    setLoadingReview(true);
    setError('');
    try {
      const res = await api.getExamAttemptReview(examId, attempt.id);
      setReviewExam(res.exam);
      setAttempt(res.attempt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examination review.');
    } finally {
      setLoadingReview(false);
    }
  };

  if (authLoading || stage === 'loading') {
    return (
      <div className="pt-36 pb-24 px-6 min-h-[70vh] bg-brand-offwhite flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
            Loading B.H.G Online Examination...
          </p>
        </div>
      </div>
    );
  }

  if (!user || user.role !== 'student') {
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-5">
        <h1 className="font-serif text-3xl font-bold text-brand-navy">Student Examination Access</h1>
        {sessionExpiredNotice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {sessionExpiredNotice}
          </div>
        )}
        <p className="text-sm text-brand-navy/70">
          Please sign in with your assigned B.H.G student account to take this examination.
        </p>
        <Link
          to={`/login?tab=student&redirect=${encodeURIComponent(`/exams/${examId}`)}`}
          className="inline-flex items-center justify-center bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors"
        >
          Student Sign In
        </Link>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: PRE-START INSTRUCTIONS SCREEN
  // =========================================================================
  if (stage === 'instructions') {
    const nowMs = Date.now();
    const startsMs = examMeta ? Date.parse(examMeta.startsAt) : 0;
    const closesMs = examMeta ? Date.parse(examMeta.closesAt) : 0;
    const canStartNow =
      Boolean(examMeta) &&
      examMeta!.status === 'published' &&
      nowMs >= startsMs &&
      nowMs < closesMs;

    return (
      <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
        <div className="max-w-3xl mx-auto space-y-6">
          <Link
            to="/portal"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy/70 hover:text-brand-gold"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Student Portal
          </Link>

          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
          )}

          {examMeta && (
            <div className="bg-white rounded-2xl border border-brand-navy/12 overflow-hidden">
              <div className="bg-brand-navy text-white px-7 py-6 space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
                  {examMeta.kind === 'quiz' ? 'Online Quiz' : 'Online Examination'} · {examMeta.subject} ·{' '}
                  {examMeta.level}
                </p>
                <h1 className="font-serif text-2xl md:text-3xl font-bold">{examMeta.title}</h1>
                <p className="text-xs text-white/75">
                  Instructor: {examMeta.teacherName} · Candidate: {user.name} ({user.studentCode || user.gradeLevel})
                </p>
              </div>

              <div className="p-7 space-y-6">
                {/* Key Examination Metadata */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                    <p className="text-[11px] text-brand-navy/60">Duration</p>
                    <p className="font-serif text-xl font-bold text-brand-navy tabular-nums mt-0.5">
                      {examMeta.durationMinutes} mins
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                    <p className="text-[11px] text-brand-navy/60">Questions</p>
                    <p className="font-serif text-xl font-bold text-brand-navy tabular-nums mt-0.5">
                      {examMeta.questionCount}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                    <p className="text-[11px] text-brand-navy/60">Total Marks</p>
                    <p className="font-serif text-xl font-bold text-brand-navy tabular-nums mt-0.5">
                      {examMeta.totalMarks}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                    <p className="text-[11px] text-brand-navy/60">Pass Mark</p>
                    <p className="font-serif text-xl font-bold text-brand-navy tabular-nums mt-0.5">
                      {examMeta.passPercentage}%
                    </p>
                  </div>
                </div>

                <div className="text-xs text-brand-navy/75 tabular-nums flex flex-wrap gap-x-6 gap-y-1 pb-4 border-b border-brand-navy/10">
                  <span>Opens: {formatGhanaDateTime(examMeta.startsAt)}</span>
                  <span>Closes: {formatGhanaDateTime(examMeta.closesAt)}</span>
                  <span>
                    Post-Submission Review: {examMeta.allowStudentReview ? 'Permitted by Teacher' : 'Disabled'}
                  </span>
                </div>

                {/* Instructions */}
                <div className="space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-gold">
                    Examination Instructions
                  </h2>
                  <p className="text-sm text-brand-navy/85 whitespace-pre-wrap leading-relaxed">
                    {examMeta.instructions}
                  </p>
                </div>

                {/* Honest Security & Monitoring Notice */}
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs text-amber-950">
                  <p className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                    Examination Integrity &amp; Security Monitoring Notice
                  </p>
                  <ul className="list-disc pl-5 space-y-1 leading-relaxed text-amber-900">
                    <li>
                      Once you start, a server-controlled countdown timer begins immediately and cannot be paused.
                      Answers are saved automatically and submitted automatically when time expires.
                    </li>
                    <li>
                      Copying, pasting, right-click menus, text selection on questions, printing, and browser screen
                      capture shortcuts are restricted.
                    </li>
                    <li>
                      Switching browser tabs, leaving the examination window, exiting fullscreen, or pressing
                      screenshot/print shortcuts is recorded with timestamps and reported to your teacher.
                    </li>
                    <li>
                      Your candidate identity watermark appears subtly on the examination screen as a browser-level
                      deterrent. (Note: Standard web browsers cannot completely prevent or detect all operating-system
                      or external device screenshots.)
                    </li>
                  </ul>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  {!canStartNow ? (
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-brand-navy/70">
                      <Lock className="w-4 h-4 text-brand-gold" />
                      {examMeta.status === 'closed'
                        ? 'This examination has been closed by the instructor.'
                        : nowMs < startsMs
                          ? `Available starting ${formatGhanaDateTime(examMeta.startsAt)}.`
                          : 'The closing window for this examination has passed.'}
                    </div>
                  ) : (
                    <span className="text-xs text-brand-navy/65">
                      Ensure a stable internet connection before clicking Start Examination.
                    </span>
                  )}

                  {canStartNow && (
                    <button
                      type="button"
                      disabled={starting}
                      onClick={handleStartExam}
                      className="min-h-11 inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-6 py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {starting ? 'Starting Examination...' : 'I Understand — Start Examination'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 2: ACTIVE TIMED EXAMINATION INTERFACE (WITH SECURITY CONTROLS)
  // =========================================================================
  if (stage === 'active' && activeExam && attempt) {
    const questions = activeExam.questions;
    const currentQ = questions[currentIdx] || questions[0];
    const currentDraft = currentQ ? answers[currentQ.id] : undefined;
    const answeredCount = questions.filter((q) => isQuestionAnswered(q, answers[q.id])).length;
    const isUrgentTime = remainingSeconds <= 300;
    const isCriticalTime = remainingSeconds <= 60;
    const watermarkLabel = `${user.name} · ${user.studentCode || user.id.slice(0, 8).toUpperCase()} · BHG EXAM`;

    return (
      <div
        className="pt-22 pb-16 px-4 sm:px-6 min-h-screen bg-brand-offwhite relative select-none no-print"
        onDragStart={(e) => e.preventDefault()}
      >
        {/* Subtle Dynamic Candidate Watermark Overlay (Screenshot Deterrence) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden opacity-[0.045] flex flex-wrap items-center justify-around gap-16 rotate-[-22deg] scale-125"
        >
          {Array.from({ length: 12 }).map((_, idx) => (
            <span key={idx} className="font-mono text-sm font-bold tracking-widest text-brand-navy whitespace-nowrap">
              {watermarkLabel}
            </span>
          ))}
        </div>

        <div className="max-w-6xl mx-auto relative z-20 space-y-5">
          {/* Sticky Top Exam Bar: Title, Countdown Timer, Autosave & Submit */}
          <div className="sticky top-18 z-30 bg-brand-navy text-white rounded-xl px-5 py-3.5 shadow-lg flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-gold truncate">
                {activeExam.subject} · {activeExam.level}
              </p>
              <h1 className="font-serif text-base sm:text-lg font-bold truncate">{activeExam.title}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {/* Autosave status */}
              <span className="text-[11px] text-white/75 inline-flex items-center gap-1 tabular-nums">
                <Save className="w-3.5 h-3.5 text-brand-gold" />
                {savingStatus === 'saving'
                  ? 'Saving...'
                  : savingStatus === 'error'
                    ? 'Retrying save...'
                    : lastSavedLabel
                      ? `Saved ${lastSavedLabel}`
                      : 'Auto-save on'}
              </span>

              {/* Countdown Timer */}
              <div
                className={`px-3.5 py-1.5 rounded-lg font-mono text-base font-bold tabular-nums inline-flex items-center gap-1.5 ${
                  isCriticalTime
                    ? 'bg-red-600 text-white'
                    : isUrgentTime
                      ? 'bg-amber-500 text-brand-navy'
                      : 'bg-white/10 text-white border border-white/20'
                }`}
              >
                <Clock className="w-4 h-4" />
                {formatCountdown(remainingSeconds)}
              </div>

              {!isFullscreen && (
                <button
                  type="button"
                  onClick={handleEnterFullscreen}
                  className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/25 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Fullscreen
                </button>
              )}

              <button
                type="button"
                onClick={() => setConfirmSubmit(true)}
                className="inline-flex items-center gap-1.5 bg-brand-gold hover:bg-brand-gold-light text-brand-navy px-4 py-2 rounded-lg text-xs font-bold transition-colors"
              >
                <Send className="w-3.5 h-3.5" /> Submit Exam
              </button>
            </div>
          </div>

          {/* Security Violation Alert Strip */}
          {(securityWarning || violationCount > 0) && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                {securityWarning || 'Security monitoring has recorded suspicious activity during this attempt.'}
              </span>
              <span className="font-mono font-bold text-red-800 tabular-nums">
                Recorded Events: {violationCount}
              </span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
          )}

          {/* Two-Zone Layout: Question Canvas (left 8 cols) + Question Palette & Progress (right 4 cols) */}
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Active Question Card */}
            {currentQ && (
              <div className="lg:col-span-8 bg-white rounded-2xl border border-brand-navy/12 p-6 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-brand-navy/10">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-navy/70 tabular-nums">
                    Question {currentIdx + 1} of {questions.length} · {currentQ.type.replace(/_/g, ' ')}
                  </span>
                  <span className="text-xs font-semibold text-brand-gold tabular-nums">
                    {currentQ.marks} {currentQ.marks === 1 ? 'Mark' : 'Marks'}
                  </span>
                </div>

                <p className="text-base font-medium text-brand-navy whitespace-pre-wrap leading-relaxed">
                  {currentQ.prompt}
                </p>

                {currentQ.image?.imageUrl && (
                  <figure className="space-y-1.5">
                    <img
                      src={currentQ.image.imageUrl}
                      alt={currentQ.image.caption || `Diagram for question ${currentIdx + 1}`}
                      draggable={false}
                      className="max-h-80 rounded-xl border border-brand-navy/15 object-contain bg-brand-offwhite p-2"
                    />
                    {currentQ.image.caption && (
                      <figcaption className="text-xs text-brand-navy/60">{currentQ.image.caption}</figcaption>
                    )}
                  </figure>
                )}

                {/* Answer Input By Question Type */}
                {currentQ.type === 'multiple_choice' && (
                  <div className="space-y-2.5 pt-2">
                    {(currentQ.options || []).map((opt, optIdx) => {
                      const selected = currentDraft?.selectedOptionIndex === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => updateAnswer(currentQ.id, { selectedOptionIndex: optIdx })}
                          className={`w-full text-left px-4 py-3.5 rounded-xl border text-sm transition-colors flex items-start gap-3 ${
                            selected
                              ? 'border-brand-navy bg-brand-navy text-white font-semibold'
                              : 'border-brand-navy/15 bg-brand-offwhite/60 hover:border-brand-gold text-brand-navy'
                          }`}
                        >
                          <span
                            className={`font-mono text-xs font-bold mt-0.5 ${
                              selected ? 'text-brand-gold' : 'text-brand-navy/70'
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQ.type === 'true_false' && (
                  <div className="grid grid-cols-2 gap-4 pt-2 max-w-md">
                    {[true, false].map((val) => {
                      const selected = currentDraft?.booleanAnswer === val;
                      return (
                        <button
                          key={String(val)}
                          type="button"
                          onClick={() => updateAnswer(currentQ.id, { booleanAnswer: val })}
                          className={`px-5 py-4 rounded-xl border text-sm font-semibold transition-colors ${
                            selected
                              ? 'border-brand-navy bg-brand-navy text-white'
                              : 'border-brand-navy/15 bg-brand-offwhite/60 hover:border-brand-gold text-brand-navy'
                          }`}
                        >
                          {val ? 'True' : 'False'}
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQ.type === 'fill_in_the_gap' && (
                  <div className="space-y-2 pt-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Your Answer:</span>
                      <input
                        type="text"
                        value={currentDraft?.textAnswer || ''}
                        onChange={(e) => updateAnswer(currentQ.id, { textAnswer: e.target.value })}
                        placeholder="Type the missing word, number, or phrase..."
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full px-4 py-3 rounded-xl border border-brand-navy/25 bg-white text-sm text-brand-navy select-text focus:outline-2 focus:outline-brand-gold"
                      />
                    </label>
                    <p className="text-[11px] text-brand-navy/55">
                      {currentQ.caseSensitive
                        ? 'Exact capitalization is required for this question.'
                        : 'Spelling matters; capitalization is ignored.'}
                    </p>
                  </div>
                )}

                {currentQ.type === 'theory' && (
                  <div className="space-y-2 pt-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">
                        Your Written Response (graded by your teacher):
                      </span>
                      <textarea
                        rows={7}
                        value={currentDraft?.textAnswer || ''}
                        onChange={(e) => updateAnswer(currentQ.id, { textAnswer: e.target.value })}
                        placeholder="Write your full working, steps, or essay response here..."
                        className="w-full px-4 py-3 rounded-xl border border-brand-navy/25 bg-white text-sm text-brand-navy select-text leading-relaxed focus:outline-2 focus:outline-brand-gold"
                      />
                    </label>
                    <p className="text-[11px] text-brand-navy/55 tabular-nums">
                      {(currentDraft?.textAnswer || '').length} characters written
                    </p>
                  </div>
                )}

                {/* Navigation Controls */}
                <div className="flex items-center justify-between gap-3 pt-4 border-t border-brand-navy/10">
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => {
                      performAutosave();
                      setCurrentIdx((i) => Math.max(0, i - 1));
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy disabled:opacity-40 hover:border-brand-navy"
                  >
                    <ChevronLeft className="w-4 h-4" /> Previous
                  </button>

                  {currentIdx < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        performAutosave();
                        setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
                      }}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                    >
                      Next Question <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSubmit(true)}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" /> Review &amp; Submit
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Right Sidebar: Question Navigator Palette & Candidate Info */}
            <aside className="lg:col-span-4 space-y-4">
              <div className="bg-white rounded-2xl border border-brand-navy/12 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-brand-navy/10">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-navy">
                    Question Navigator
                  </h2>
                  <span className="text-xs font-semibold text-brand-gold tabular-nums">
                    {answeredCount} / {questions.length} Answered
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {questions.map((q, idx) => {
                    const done = isQuestionAnswered(q, answers[q.id]);
                    const isCurrent = idx === currentIdx;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIdx(idx)}
                        className={`h-10 rounded-lg text-xs font-bold tabular-nums border transition-colors ${
                          isCurrent
                            ? 'bg-brand-navy text-white border-brand-navy ring-2 ring-brand-gold/60'
                            : done
                              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                              : 'bg-brand-offwhite text-brand-navy/70 border-brand-navy/15 hover:border-brand-navy'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[11px] text-brand-navy/65 pt-2 border-t border-brand-navy/10">
                  <span>Candidate: {user.name}</span>
                  <span className="font-mono">{user.studentCode || user.gradeLevel}</span>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-brand-navy/10 p-4 text-[11px] text-brand-navy/70 space-y-1.5">
                <p className="font-semibold text-brand-navy flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-brand-gold" /> Active Monitoring
                </p>
                <p>
                  Stay on this tab until you submit. Leaving the window, switching tabs, or using copy/paste/screenshot
                  shortcuts logs a timestamped alert for your teacher.
                </p>
              </div>
            </aside>
          </div>
        </div>

        {/* Confirm Submission Modal */}
        {confirmSubmit && (
          <div
            className="fixed inset-0 z-50 bg-brand-navy/60 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Examination Submission"
          >
            <div className="bg-white rounded-2xl border border-brand-navy/15 max-w-md w-full p-6 space-y-4 shadow-2xl">
              <h2 className="font-serif text-xl font-bold text-brand-navy">Submit Your Examination?</h2>
              <p className="text-sm text-brand-navy/80">
                You have answered <strong className="tabular-nums">{answeredCount}</strong> out of{' '}
                <strong className="tabular-nums">{questions.length}</strong> questions. Once submitted, you cannot
                change your answers.
              </p>
              {answeredCount < questions.length && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-lg">
                  You still have {questions.length - answeredCount} unanswered question(s) and{' '}
                  {formatCountdown(remainingSeconds)} remaining.
                </p>
              )}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmSubmit(false)}
                  className="px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy"
                >
                  Continue Working
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => performSubmit(false)}
                  className="px-5 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Confirm & Submit Now'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: SUBMITTED RESULT & OPTIONAL STUDENT REVIEW
  // =========================================================================
  const summaryTitle = activeExam?.title || examMeta?.title || 'Online Examination';
  const summarySubject = activeExam?.subject || examMeta?.subject || '';
  const allowReview = activeExam?.allowStudentReview ?? examMeta?.allowStudentReview ?? false;

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-4xl mx-auto space-y-6">
        <Link
          to="/portal"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy/70 hover:text-brand-gold"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Return to Student Portal
        </Link>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
        )}

        {attempt && (
          <div className="bg-white rounded-2xl border border-brand-navy/12 overflow-hidden">
            <div className="bg-brand-navy text-white px-7 py-6 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
                Examination Submitted {summarySubject ? `· ${summarySubject}` : ''}
              </p>
              <h1 className="font-serif text-2xl md:text-3xl font-bold">{summaryTitle}</h1>
              <p className="text-xs text-white/75 tabular-nums">
                Submitted: {attempt.submittedAt ? formatGhanaDateTime(attempt.submittedAt) : 'Recorded'}
                {attempt.autoSubmittedReason ? ` · ${attempt.autoSubmittedReason}` : ''}
              </p>
            </div>

            <div className="p-7 space-y-6">
              <div className="grid sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                  <p className="text-xs text-brand-navy/60">Marks Obtained</p>
                  <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums mt-1">
                    {attempt.totalMarksObtained} / {attempt.totalMarksPossible}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                  <p className="text-xs text-brand-navy/60">Percentage</p>
                  <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums mt-1">
                    {attempt.percentage}%
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                  <p className="text-xs text-brand-navy/60">Status</p>
                  <p className="text-sm font-bold mt-2">
                    {attempt.awaitingTheoryGrading ? (
                      <span className="inline-flex items-center gap-1.5 text-amber-800">
                        <FileText className="w-4 h-4" /> Pending Theory Marking
                      </span>
                    ) : attempt.passed ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" /> PASSED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-red-700">
                        <XCircle className="w-4 h-4" /> FAILED
                      </span>
                    )}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                  <p className="text-xs text-brand-navy/60">Security Events</p>
                  <p
                    className={`font-serif text-2xl font-bold tabular-nums mt-1 ${
                      attempt.violationCount > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {attempt.violationCount}
                  </p>
                </div>
              </div>

              {attempt.awaitingTheoryGrading && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  Your objective questions (Multiple Choice, True/False, and Fill-in-the-Gap) have been automatically
                  marked ({attempt.objectiveMarksObtained} marks so far). Your teacher has been notified to mark your
                  theory responses and finalize your score.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-brand-navy/10">
                {allowReview ? (
                  <button
                    type="button"
                    disabled={loadingReview}
                    onClick={handleLoadReview}
                    className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <Eye className="w-4 h-4" />
                    {loadingReview
                      ? 'Loading Review...'
                      : reviewExam
                        ? 'Refresh Answer Review'
                        : 'Review My Submitted Answers'}
                  </button>
                ) : (
                  <p className="text-xs text-brand-navy/65 inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-brand-gold" /> Answer review has been disabled by your teacher
                    for this examination.
                  </p>
                )}

                <Link
                  to="/portal"
                  className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline"
                >
                  Back to Student Dashboard
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Permitted Answer Review Breakdown */}
        {reviewExam && attempt && (
          <div className="space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brand-navy">Answer Review &amp; Feedback</h2>
            {reviewExam.questions.map((q, idx) => {
              const entry = attempt.answers[q.id];
              return (
                <div key={q.id} className="bg-white rounded-xl border border-brand-navy/12 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-brand-navy/10">
                    <span className="text-xs font-semibold uppercase tracking-wider text-brand-navy/70 tabular-nums">
                      Question {idx + 1} · {q.type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs font-semibold text-brand-gold tabular-nums">
                      {typeof entry?.awardedMarks === 'number'
                        ? `${entry.awardedMarks} / ${q.marks} marks`
                        : `Awaiting Marking (${q.marks} marks)`}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-brand-navy whitespace-pre-wrap">{q.prompt}</p>

                  {q.image?.imageUrl && (
                    <img
                      src={q.image.imageUrl}
                      alt={q.image.caption || `Question ${idx + 1} diagram`}
                      className="max-h-56 rounded-lg border border-brand-navy/15 object-contain bg-brand-offwhite p-1"
                    />
                  )}

                  <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs space-y-1.5">
                    <p className="text-brand-navy">
                      <strong>Your Answer: </strong>
                      {q.type === 'multiple_choice'
                        ? typeof entry?.selectedOptionIndex === 'number' && q.options?.[entry.selectedOptionIndex]
                          ? `${String.fromCharCode(65 + entry.selectedOptionIndex)}. ${q.options[entry.selectedOptionIndex]}`
                          : 'No answer selected'
                        : q.type === 'true_false'
                          ? typeof entry?.booleanAnswer === 'boolean'
                            ? entry.booleanAnswer
                              ? 'True'
                              : 'False'
                            : 'No answer selected'
                          : entry?.textAnswer?.trim() || 'No written answer submitted'}
                    </p>

                    {q.type === 'multiple_choice' &&
                      typeof q.correctOptionIndex === 'number' &&
                      q.options?.[q.correctOptionIndex] && (
                        <p className="text-emerald-800">
                          <strong>Correct Answer: </strong>
                          {String.fromCharCode(65 + q.correctOptionIndex)}. {q.options[q.correctOptionIndex]}
                        </p>
                      )}
                    {q.type === 'true_false' && typeof q.correctBoolean === 'boolean' && (
                      <p className="text-emerald-800">
                        <strong>Correct Answer: </strong>
                        {q.correctBoolean ? 'True' : 'False'}
                      </p>
                    )}
                    {q.type === 'fill_in_the_gap' && q.acceptedAnswers && (
                      <p className="text-emerald-800">
                        <strong>Accepted Answer(s): </strong>
                        {q.acceptedAnswers.join(' / ')}
                      </p>
                    )}
                    {q.type === 'theory' && q.modelAnswer && (
                      <p className="text-emerald-800 whitespace-pre-wrap">
                        <strong>Model Answer: </strong>
                        {q.modelAnswer}
                      </p>
                    )}
                    {entry?.teacherFeedback && (
                      <p className="text-brand-navy pt-1 border-t border-brand-navy/10">
                        <strong>Teacher Feedback: </strong>
                        {entry.teacherFeedback}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
