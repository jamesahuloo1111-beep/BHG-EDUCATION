import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  getDb,
  recordAdminAuditLog,
  resolveWritableDataDir,
  sanitizeText,
  saveDb,
  signScopedToken,
  verifyScopedToken,
  type LmsDatabase,
  type SessionPayload,
  type StoredUser,
} from './db.ts';
import { computeStudentActivationState } from './classScheduling.ts';
import { deletePersistedBlob, loadPersistedBlob, savePersistedBlob } from './storage.ts';
import type {
  AdminExamsOverviewData,
  ExamAnswerEntry,
  ExamAttempt,
  ExamKind,
  ExamQuestion,
  ExamQuestionImageRef,
  ExamQuestionType,
  ExamResultRow,
  ExamSecurityViolation,
  ExamSummaryMetrics,
  ExamViolationType,
  LevelTrack,
  ManagedExamListItem,
  OnlineExam,
  OnlineExamStatus,
  StoredExamMediaAsset,
  StudentAssignedExamItem,
  TeacherExamNotification,
  TeacherExamPermissions,
} from '../types/lms.ts';

interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
}

export interface RegisterExamRoutesDeps {
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void;
  requireVerifiedStaff: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void;
  extractBearer: (req: Request) => SessionPayload | null;
}

const MAX_EXAM_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VALID_LEVELS = new Set<LevelTrack>(['Upper Primary', 'JHS / BECE', 'SHS / WASSCE']);
const VALID_QUESTION_TYPES = new Set<ExamQuestionType>([
  'multiple_choice',
  'true_false',
  'fill_in_the_gap',
  'theory',
]);
const VALID_VIOLATION_TYPES = new Set<ExamViolationType>([
  'tab_switch',
  'window_blur',
  'copy_attempt',
  'paste_attempt',
  'context_menu',
  'screenshot_shortcut',
  'print_attempt',
  'fullscreen_exit',
  'display_capture_attempt',
]);

function paramStr(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

function getExamMediaDir(): string {
  const dir = path.join(resolveWritableDataDir(), 'exam-media');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveSafeMediaPath(storageFileName: string): string | null {
  const baseDir = path.resolve(getExamMediaDir());
  const cleanName = path.basename(storageFileName);
  if (!cleanName || cleanName !== storageFileName || cleanName.includes('..')) {
    return null;
  }
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function detectImageMagicMime(buffer: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function getTeacherExamPermissions(user: StoredUser | undefined): TeacherExamPermissions {
  if (!user) {
    return { canCreateExams: false, canPublishExams: false };
  }
  if (user.role === 'admin') {
    return { canCreateExams: true, canPublishExams: true };
  }
  return {
    canCreateExams: user.examPermissions?.canCreateExams ?? true,
    canPublishExams: user.examPermissions?.canPublishExams ?? true,
    updatedAt: user.examPermissions?.updatedAt,
    updatedBy: user.examPermissions?.updatedBy,
  };
}

function normalizeClassLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isStudentAssignedToExam(student: StoredUser, exam: OnlineExam): boolean {
  if (student.role !== 'student') return false;
  if (student.isSuspended) return false;
  if (!computeStudentActivationState(getDb(), student).isAccountActive) return false;
  if (Array.isArray(exam.assignedStudentIds) && exam.assignedStudentIds.includes(student.id)) {
    return true;
  }
  const studentClass = normalizeClassLabel(student.gradeLevel || '');
  if (studentClass && Array.isArray(exam.assignedClasses) && exam.assignedClasses.length > 0) {
    const matchedClass = exam.assignedClasses.some((cls) => {
      const normalized = normalizeClassLabel(cls);
      if (!normalized) return false;
      if (normalized === studentClass) return true;
      // Support level-track shorthand matches (e.g. 'Upper Primary', 'JHS / BECE', 'SHS / WASSCE')
      if (normalized === 'upper primary' && (studentClass.startsWith('basic') || studentClass.startsWith('primary'))) {
        return true;
      }
      if ((normalized === 'jhs / bece' || normalized === 'all jhs') && studentClass.startsWith('jhs')) {
        return true;
      }
      if ((normalized === 'shs / wassce' || normalized === 'all shs') && studentClass.startsWith('shs')) {
        return true;
      }
      return false;
    });
    if (matchedClass) return true;
  }
  // Fallback: if neither classes nor individual students were listed, match students granted the target course
  if (
    (!exam.assignedClasses || exam.assignedClasses.length === 0) &&
    (!exam.assignedStudentIds || exam.assignedStudentIds.length === 0) &&
    exam.courseId &&
    Array.isArray(student.grantedCourseIds) &&
    student.grantedCourseIds.includes(exam.courseId)
  ) {
    return true;
  }
  return false;
}

function signExamMediaUrl(imageId: string, viewerUserId: string): string {
  const token = signScopedToken(
    'exam-media',
    { imageId, viewerUserId },
    6 * 60 * 60 * 1000 // 6 hours
  );
  return `/api/exams/media/${encodeURIComponent(imageId)}?token=${encodeURIComponent(token)}`;
}

function attachImageUrls(questions: ExamQuestion[], viewerUserId: string): ExamQuestion[] {
  return questions.map((q) => {
    if (!q.image) return q;
    return {
      ...q,
      image: {
        ...q.image,
        imageUrl: signExamMediaUrl(q.image.id, viewerUserId),
      },
    };
  });
}

function sanitizeExamForStudent(
  exam: OnlineExam,
  viewerUserId: string,
  options?: { includeAnswerKeys?: boolean; questionOrder?: string[] }
): OnlineExam {
  const orderedQuestions =
    options?.questionOrder && options.questionOrder.length > 0
      ? options.questionOrder
          .map((qId) => exam.questions.find((q) => q.id === qId))
          .filter((q): q is ExamQuestion => Boolean(q))
          .concat(exam.questions.filter((q) => !options.questionOrder!.includes(q.id)))
      : exam.questions;

  const questions: ExamQuestion[] = orderedQuestions.map((q) => {
    const img: ExamQuestionImageRef | undefined = q.image
      ? {
          ...q.image,
          imageUrl: signExamMediaUrl(q.image.id, viewerUserId),
        }
      : undefined;

    if (options?.includeAnswerKeys) {
      return {
        ...q,
        image: img,
      };
    }

    return {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      marks: q.marks,
      image: img,
      options: q.type === 'multiple_choice' ? q.options : undefined,
      caseSensitive: q.type === 'fill_in_the_gap' ? q.caseSensitive : undefined,
    };
  });

  return {
    ...exam,
    questions,
  };
}

function normalizeGapAnswer(value: string, caseSensitive: boolean): string {
  const collapsed = value.trim().replace(/\s+/g, ' ');
  return caseSensitive ? collapsed : collapsed.toLowerCase();
}

function evaluateAttemptAnswers(exam: OnlineExam, attempt: ExamAttempt): void {
  let objectiveMarks = 0;
  let theoryMarks = 0;
  let totalPossible = 0;
  let hasUnmarkedTheory = false;

  const nextAnswers: Record<string, ExamAnswerEntry> = {};

  for (const q of exam.questions) {
    totalPossible += q.marks;
    const existing = attempt.answers[q.id];
    const entry: ExamAnswerEntry = {
      questionId: q.id,
      selectedOptionIndex: existing?.selectedOptionIndex,
      booleanAnswer: existing?.booleanAnswer,
      textAnswer: existing?.textAnswer,
      maxMarks: q.marks,
      teacherFeedback: existing?.teacherFeedback,
    };

    if (q.type === 'multiple_choice') {
      const isCorrect =
        typeof entry.selectedOptionIndex === 'number' &&
        typeof q.correctOptionIndex === 'number' &&
        entry.selectedOptionIndex === q.correctOptionIndex;
      entry.autoMarked = true;
      entry.isCorrect = isCorrect;
      entry.awardedMarks = isCorrect ? q.marks : 0;
      objectiveMarks += entry.awardedMarks;
    } else if (q.type === 'true_false') {
      const isCorrect =
        typeof entry.booleanAnswer === 'boolean' &&
        typeof q.correctBoolean === 'boolean' &&
        entry.booleanAnswer === q.correctBoolean;
      entry.autoMarked = true;
      entry.isCorrect = isCorrect;
      entry.awardedMarks = isCorrect ? q.marks : 0;
      objectiveMarks += entry.awardedMarks;
    } else if (q.type === 'fill_in_the_gap') {
      // Preserve manual teacher override if already manually graded, otherwise auto-grade
      if (existing?.autoMarked === false && typeof existing.awardedMarks === 'number') {
        entry.autoMarked = false;
        entry.awardedMarks = Math.max(0, Math.min(q.marks, existing.awardedMarks));
        entry.isCorrect = entry.awardedMarks >= q.marks;
      } else {
        const studentText = typeof entry.textAnswer === 'string' ? entry.textAnswer : '';
        const accepted = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [];
        const caseSensitive = Boolean(q.caseSensitive);
        const normalizedStudent = normalizeGapAnswer(studentText, caseSensitive);
        const isCorrect =
          normalizedStudent.length > 0 &&
          accepted.some((ans) => normalizeGapAnswer(ans, caseSensitive) === normalizedStudent);
        entry.autoMarked = true;
        entry.isCorrect = isCorrect;
        entry.awardedMarks = isCorrect ? q.marks : 0;
      }
      objectiveMarks += entry.awardedMarks;
    } else {
      // Theory question: manually marked by teacher
      entry.autoMarked = false;
      if (typeof existing?.awardedMarks === 'number' && Number.isFinite(existing.awardedMarks)) {
        entry.awardedMarks = Math.max(0, Math.min(q.marks, Number(existing.awardedMarks)));
        entry.isCorrect = entry.awardedMarks >= q.marks * 0.5;
        theoryMarks += entry.awardedMarks;
      } else {
        entry.awardedMarks = undefined;
        entry.isCorrect = undefined;
        hasUnmarkedTheory = true;
      }
    }

    nextAnswers[q.id] = entry;
  }

  const totalObtained = Math.round((objectiveMarks + theoryMarks) * 100) / 100;
  const percentage =
    totalPossible > 0 ? Math.round((totalObtained / totalPossible) * 1000) / 10 : 0;

  attempt.answers = nextAnswers;
  attempt.objectiveMarksObtained = Math.round(objectiveMarks * 100) / 100;
  attempt.theoryMarksObtained = Math.round(theoryMarks * 100) / 100;
  attempt.totalMarksObtained = totalObtained;
  attempt.totalMarksPossible = totalPossible;
  attempt.percentage = percentage;
  attempt.passed = totalPossible > 0 && percentage >= exam.passPercentage;
  attempt.awaitingTheoryGrading = hasUnmarkedTheory;
}

function pushTeacherExamNotification(
  db: LmsDatabase,
  input: Omit<TeacherExamNotification, 'id' | 'createdAt' | 'read'>
): TeacherExamNotification {
  const note: TeacherExamNotification = {
    id: `exntf_${crypto.randomUUID()}`,
    ...input,
    createdAt: new Date().toISOString(),
    read: false,
  };
  db.examNotifications.unshift(note);
  if (db.examNotifications.length > 500) {
    db.examNotifications = db.examNotifications.slice(0, 500);
  }
  return note;
}

function finalizeAttempt(
  db: LmsDatabase,
  exam: OnlineExam,
  attempt: ExamAttempt,
  options: { autoSubmitted?: boolean; reason?: string }
): void {
  if (attempt.status !== 'in_progress') {
    return;
  }
  const nowIso = new Date().toISOString();
  evaluateAttemptAnswers(exam, attempt);
  attempt.submittedAt = nowIso;
  attempt.lastSavedAt = nowIso;
  if (options.autoSubmitted) {
    attempt.status = 'auto_submitted';
    attempt.autoSubmittedReason = options.reason || 'Time expired';
  } else {
    attempt.status = attempt.awaitingTheoryGrading ? 'submitted' : 'graded';
  }
  attempt.teacherNotifiedAt = nowIso;

  const scoreSummary = attempt.awaitingTheoryGrading
    ? `${attempt.objectiveMarksObtained}/${attempt.totalMarksPossible} auto-marked (theory awaiting teacher marking)`
    : `${attempt.totalMarksObtained}/${attempt.totalMarksPossible} (${attempt.percentage}% — ${attempt.passed ? 'PASS' : 'FAIL'})`;
  const violationSuffix =
    attempt.violationCount > 0
      ? ` · ${attempt.violationCount} security violation${attempt.violationCount === 1 ? '' : 's'} logged`
      : '';

  pushTeacherExamNotification(db, {
    teacherId: exam.teacherId,
    examId: exam.id,
    examTitle: exam.title,
    attemptId: attempt.id,
    studentName: attempt.studentName,
    studentCode: attempt.studentCode,
    kind: 'submission',
    message: `${attempt.studentName} (${attempt.studentCode}) ${options.autoSubmitted ? 'was auto-submitted for' : 'submitted'} "${exam.title}": ${scoreSummary}${violationSuffix}.`,
    violationCount: attempt.violationCount,
  });
}

function finalizeExpiredAttemptsForExam(db: LmsDatabase, exam: OnlineExam): boolean {
  const nowMs = Date.now();
  let changed = false;
  for (const attempt of db.examAttempts) {
    if (attempt.examId !== exam.id || attempt.status !== 'in_progress') continue;
    const expiresMs = Date.parse(attempt.expiresAt);
    const closesMs = Date.parse(exam.closesAt);
    if ((Number.isFinite(expiresMs) && nowMs >= expiresMs) || (Number.isFinite(closesMs) && nowMs >= closesMs)) {
      finalizeAttempt(db, exam, attempt, {
        autoSubmitted: true,
        reason:
          Number.isFinite(closesMs) && nowMs >= closesMs && (!Number.isFinite(expiresMs) || closesMs <= expiresMs)
            ? 'Examination closing window reached'
            : 'Time limit expired',
      });
      changed = true;
    }
  }
  return changed;
}

function computeExamMetrics(db: LmsDatabase, exam: OnlineExam): ExamSummaryMetrics {
  const assignedStudentsCount = db.users.filter((u) => isStudentAssignedToExam(u, exam)).length;
  const attempts = db.examAttempts.filter((a) => a.examId === exam.id);
  const submitted = attempts.filter((a) => a.status !== 'in_progress');
  const awaitingTheoryCount = submitted.filter((a) => a.awaitingTheoryGrading).length;
  const passedCount = submitted.filter((a) => !a.awaitingTheoryGrading && a.passed).length;
  const failedCount = submitted.filter((a) => !a.awaitingTheoryGrading && !a.passed).length;
  const averagePercentage =
    submitted.length > 0
      ? Math.round((submitted.reduce((acc, a) => acc + a.percentage, 0) / submitted.length) * 10) / 10
      : 0;
  const totalViolations = attempts.reduce((acc, a) => acc + (a.violationCount || 0), 0);

  return {
    assignedStudentsCount,
    startedCount: attempts.length,
    submittedCount: submitted.length,
    awaitingTheoryCount,
    passedCount,
    failedCount,
    averagePercentage,
    totalViolations,
  };
}

function toExamResultRow(exam: OnlineExam, attempt: ExamAttempt): ExamResultRow {
  return {
    attemptId: attempt.id,
    examId: exam.id,
    examTitle: exam.title,
    subject: exam.subject,
    studentId: attempt.studentId,
    studentName: attempt.studentName,
    studentCode: attempt.studentCode,
    studentEmail: attempt.studentEmail,
    studentGradeLevel: attempt.studentGradeLevel,
    status: attempt.status,
    objectiveMarksObtained: attempt.objectiveMarksObtained,
    theoryMarksObtained: attempt.theoryMarksObtained,
    totalMarksObtained: attempt.totalMarksObtained,
    totalMarksPossible: attempt.totalMarksPossible,
    percentage: attempt.percentage,
    passed: attempt.passed,
    awaitingTheoryGrading: attempt.awaitingTheoryGrading,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    autoSubmittedReason: attempt.autoSubmittedReason,
    violationCount: attempt.violationCount,
    violations: Array.isArray(attempt.violations) ? attempt.violations : [],
    answers: attempt.answers || {},
    gradedAt: attempt.gradedAt,
    gradedBy: attempt.gradedBy,
  };
}

function validateAndSanitizeQuestions(
  rawQuestions: unknown,
  db: LmsDatabase
): { questions: ExamQuestion[]; totalMarks: number } | { error: string } {
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    return { error: 'Please add at least one question to the examination.' };
  }
  if (rawQuestions.length > 150) {
    return { error: 'An examination cannot exceed 150 questions.' };
  }

  const questions: ExamQuestion[] = [];
  let totalMarks = 0;

  for (let i = 0; i < rawQuestions.length; i++) {
    const raw = rawQuestions[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') {
      return { error: `Question ${i + 1} is invalid.` };
    }

    const type = raw.type as ExamQuestionType;
    if (!VALID_QUESTION_TYPES.has(type)) {
      return { error: `Question ${i + 1} has an unsupported question type.` };
    }

    const prompt = sanitizeText(raw.prompt, 4000);
    if (prompt.length < 3) {
      return { error: `Question ${i + 1} requires question text.` };
    }

    const marksNum = Number(raw.marks);
    if (!Number.isFinite(marksNum) || marksNum <= 0 || marksNum > 100) {
      return { error: `Question ${i + 1} marks must be between 0.5 and 100.` };
    }
    const marks = Math.round(marksNum * 2) / 2; // allow whole or half marks

    const id =
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? sanitizeText(raw.id, 64)
        : `q_${crypto.randomBytes(4).toString('hex')}_${i + 1}`;

    let image: ExamQuestionImageRef | undefined;
    if (raw.image && typeof raw.image === 'object') {
      const rawImg = raw.image as Record<string, unknown>;
      const imgId = sanitizeText(rawImg.id, 80);
      if (imgId) {
        const storedAsset = db.examMediaAssets.find((a) => a.id === imgId);
        if (storedAsset) {
          image = {
            id: storedAsset.id,
            originalName: storedAsset.originalName,
            mimeType: storedAsset.mimeType,
            sizeBytes: storedAsset.sizeBytes,
            uploadedAt: storedAsset.uploadedAt,
            caption: sanitizeText(rawImg.caption, 200) || undefined,
          };
        }
      }
    }

    const explanation = sanitizeText(raw.explanation, 1500) || undefined;
    const modelAnswer = sanitizeText(raw.modelAnswer, 3000) || undefined;

    if (type === 'multiple_choice') {
      const options = Array.isArray(raw.options)
        ? raw.options.map((opt) => sanitizeText(opt, 500)).filter((opt) => opt.length > 0)
        : [];
      if (options.length < 2 || options.length > 6) {
        return { error: `Question ${i + 1} (Multiple Choice) requires between 2 and 6 answer options.` };
      }
      const correctOptionIndex = Number(raw.correctOptionIndex);
      if (!Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex >= options.length) {
        return { error: `Question ${i + 1} (Multiple Choice) requires a valid correct option.` };
      }
      questions.push({
        id,
        type,
        prompt,
        marks,
        image,
        options,
        correctOptionIndex,
        explanation,
      });
    } else if (type === 'true_false') {
      if (typeof raw.correctBoolean !== 'boolean') {
        return { error: `Question ${i + 1} (True/False) must specify whether True or False is correct.` };
      }
      questions.push({
        id,
        type,
        prompt,
        marks,
        image,
        correctBoolean: raw.correctBoolean,
        explanation,
      });
    } else if (type === 'fill_in_the_gap') {
      const rawAccepted = Array.isArray(raw.acceptedAnswers)
        ? raw.acceptedAnswers
        : typeof raw.acceptedAnswers === 'string'
          ? raw.acceptedAnswers.split(/[,|;\n]/)
          : [];
      const acceptedAnswers = rawAccepted
        .map((a) => sanitizeText(a, 240))
        .filter((a) => a.length > 0)
        .slice(0, 12);
      if (acceptedAnswers.length === 0) {
        return { error: `Question ${i + 1} (Fill-in-the-Gap) requires at least one accepted answer.` };
      }
      questions.push({
        id,
        type,
        prompt,
        marks,
        image,
        acceptedAnswers,
        caseSensitive: Boolean(raw.caseSensitive),
        explanation,
      });
    } else {
      questions.push({
        id,
        type: 'theory',
        prompt,
        marks,
        image,
        modelAnswer,
        explanation,
      });
    }

    totalMarks += marks;
  }

  return { questions, totalMarks: Math.round(totalMarks * 100) / 100 };
}

function validateScheduleWindow(
  startsAtRaw: unknown,
  closesAtRaw: unknown,
  durationRaw: unknown
): { startsAt: string; closesAt: string; durationMinutes: number } | { error: string } {
  const startsMs = Date.parse(String(startsAtRaw || ''));
  const closesMs = Date.parse(String(closesAtRaw || ''));
  if (!Number.isFinite(startsMs)) {
    return { error: 'Please specify a valid examination start date and time.' };
  }
  if (!Number.isFinite(closesMs)) {
    return { error: 'Please specify a valid examination closing date and time.' };
  }
  if (closesMs <= startsMs) {
    return { error: 'Examination closing time must be after the start time.' };
  }
  const durationMinutes = Math.round(Number(durationRaw));
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 360) {
    return { error: 'Examination duration must be between 1 and 360 minutes.' };
  }
  return {
    startsAt: new Date(startsMs).toISOString(),
    closesAt: new Date(closesMs).toISOString(),
    durationMinutes,
  };
}

function canManageExam(session: SessionPayload, exam: OnlineExam): boolean {
  return session.role === 'admin' || exam.teacherId === session.userId;
}

export function registerOnlineExamRoutes(app: Express, deps: RegisterExamRoutesDeps): void {
  const { requireAuth, requireVerifiedStaff, requireAdmin, extractBearer } = deps;

  // ==========================================================================
  // 1. TEACHER / STAFF EXAM MANAGEMENT ENDPOINTS
  // ==========================================================================

  app.get('/api/exams/manage', requireVerifiedStaff, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    const isAdmin = session.role === 'admin';
    const currentUser = db.users.find((u) => u.id === session.userId);
    const permissions = isAdmin
      ? { canCreateExams: true, canPublishExams: true }
      : getTeacherExamPermissions(currentUser);

    const visibleExams = isAdmin
      ? db.onlineExams
      : db.onlineExams.filter((e) => e.teacherId === session.userId);

    let expiredAny = false;
    for (const exam of visibleExams) {
      if (finalizeExpiredAttemptsForExam(db, exam)) {
        expiredAny = true;
      }
    }
    if (expiredAny) {
      saveDb(db);
    }

    const exams: ManagedExamListItem[] = visibleExams
      .slice()
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((exam) => ({
        ...exam,
        questions: attachImageUrls(exam.questions, session.userId),
        metrics: computeExamMetrics(db, exam),
      }));

    const studentRoster = db.users
      .filter((u) => u.role === 'student' && !u.isSuspended)
      .map((u) => ({
        id: u.id,
        name: u.name,
        studentCode: u.studentCode || u.id.slice(0, 8).toUpperCase(),
        email: u.email,
        gradeLevel: u.gradeLevel,
        grantedCourseIds: Array.isArray(u.grantedCourseIds) ? u.grantedCourseIds : [],
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const availableClasses = Array.from(
      new Set([
        'Basic 4',
        'Basic 5',
        'Basic 6',
        'JHS 1',
        'JHS 2',
        'JHS 3',
        'SHS 1',
        'SHS 2',
        'SHS 3',
        ...studentRoster.map((s) => s.gradeLevel).filter(Boolean),
      ])
    );

    const notifications = db.examNotifications
      .filter((n) => isAdmin || n.teacherId === session.userId)
      .slice(0, 50);

    res.json({
      exams,
      permissions,
      studentRoster,
      availableClasses,
      notifications,
      unreadNotificationCount: notifications.filter((n) => !n.read).length,
      serverNow: new Date().toISOString(),
    });
  });

  app.post('/api/exams/upload-image', requireVerifiedStaff, async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    const currentUser = db.users.find((u) => u.id === session.userId);
    const permissions =
      session.role === 'admin' ? { canCreateExams: true, canPublishExams: true } : getTeacherExamPermissions(currentUser);

    if (!permissions.canCreateExams) {
      res.status(403).json({
        error: 'Examination creation is currently disabled for your account by B.H.G Administration.',
      });
      return;
    }

    const originalName = sanitizeText(req.body?.originalName, 160) || 'diagram.png';
    const declaredMime = sanitizeText(req.body?.mimeType, 60).toLowerCase();
    const rawBase64 = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';

    if (!rawBase64) {
      res.status(400).json({ error: 'Please select an image file to upload.' });
      return;
    }

    const cleanBase64 = rawBase64.includes(',') ? rawBase64.slice(rawBase64.indexOf(',') + 1) : rawBase64;
    let buffer: Buffer;
    try {
      buffer = Buffer.from(cleanBase64, 'base64');
    } catch {
      res.status(400).json({ error: 'Invalid image encoding.' });
      return;
    }

    if (buffer.length === 0 || buffer.length > MAX_EXAM_IMAGE_BYTES) {
      res.status(400).json({ error: 'Question diagram images must be under 5 MB.' });
      return;
    }

    const detectedMime = detectImageMagicMime(buffer);
    if (!detectedMime || !ALLOWED_IMAGE_MIMES.has(detectedMime)) {
      res.status(400).json({
        error: 'Only genuine PNG, JPG/JPEG, or WEBP diagram images are accepted.',
      });
      return;
    }
    if (declaredMime && declaredMime !== 'image/jpg' && declaredMime !== detectedMime) {
      res.status(400).json({
        error: 'Image file content does not match its declared type.',
      });
      return;
    }

    const ext = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
    const id = `eximg_${crypto.randomBytes(6).toString('hex')}`;
    const storageFileName = `${id}.${ext}`;
    const targetPath = resolveSafeMediaPath(storageFileName);
    if (!targetPath) {
      res.status(500).json({ error: 'Unable to resolve secure storage path.' });
      return;
    }

    try {
      fs.writeFileSync(targetPath, buffer);
    } catch {
      // On read-only serverless FS, persist to Redis blob store below
    }

    const remoteSaved = await savePersistedBlob('exam-media', storageFileName, buffer);
    if (!remoteSaved && !fs.existsSync(targetPath)) {
      res.status(503).json({ error: 'Unable to store diagram image right now. Please try again.' });
      return;
    }

    const asset: StoredExamMediaAsset = {
      id,
      originalName,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      uploadedAt: new Date().toISOString(),
      storageFileName,
      uploadedByUserId: session.userId,
    };
    db.examMediaAssets.push(asset);
    saveDb(db);

    res.status(201).json({
      image: {
        id: asset.id,
        originalName: asset.originalName,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        uploadedAt: asset.uploadedAt,
        imageUrl: signExamMediaUrl(asset.id, session.userId),
      } satisfies ExamQuestionImageRef,
    });
  });

  app.get('/api/exams/media/:imageId', async (req: Request, res: Response) => {
    const db = getDb();
    const imageId = sanitizeText(paramStr(req.params.imageId), 80);
    const asset = db.examMediaAssets.find((a) => a.id === imageId);
    if (!asset) {
      res.status(404).json({ error: 'Diagram image not found.' });
      return;
    }

    // Authorize via signed token OR authenticated session
    let authorized = false;
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (token) {
      const payload = verifyScopedToken<{ imageId?: string; viewerUserId?: string }>('exam-media', token);
      if (payload && payload.imageId === asset.id && payload.viewerUserId) {
        authorized = true;
      }
    }
    if (!authorized) {
      const session = extractBearer(req);
      if (session) {
        if (session.role === 'admin' || asset.uploadedByUserId === session.userId) {
          authorized = true;
        } else if (session.role === 'student') {
          const student = db.users.find((u) => u.id === session.userId);
          if (student) {
            authorized = db.onlineExams.some(
              (ex) =>
                ex.status !== 'draft' &&
                isStudentAssignedToExam(student, ex) &&
                ex.questions.some((q) => q.image?.id === asset.id)
            );
          }
        }
      }
    }

    if (!authorized) {
      res.status(403).json({ error: 'You are not authorized to view this examination diagram.' });
      return;
    }

    let fileBuffer: Buffer | null = null;
    const localPath = resolveSafeMediaPath(asset.storageFileName);
    if (localPath && fs.existsSync(localPath)) {
      try {
        fileBuffer = fs.readFileSync(localPath);
      } catch {
        fileBuffer = null;
      }
    }
    if (!fileBuffer) {
      fileBuffer = await loadPersistedBlob('exam-media', asset.storageFileName);
    }
    if (!fileBuffer) {
      res.status(404).json({ error: 'Diagram image content is unavailable.' });
      return;
    }

    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(fileBuffer);
  });

  app.post('/api/exams', requireVerifiedStaff, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    const currentUser = db.users.find((u) => u.id === session.userId);
    const permissions =
      session.role === 'admin' ? { canCreateExams: true, canPublishExams: true } : getTeacherExamPermissions(currentUser);

    if (!permissions.canCreateExams) {
      res.status(403).json({
        error: 'Examination creation is currently disabled for your account by B.H.G Administration.',
      });
      return;
    }

    const title = sanitizeText(req.body?.title, 180);
    const subject = sanitizeText(req.body?.subject, 120);
    const kind: ExamKind = req.body?.kind === 'quiz' ? 'quiz' : 'examination';
    const level = (VALID_LEVELS.has(req.body?.level) ? req.body.level : 'JHS / BECE') as LevelTrack;
    const courseId = sanitizeText(req.body?.courseId, 100) || undefined;
    const description = sanitizeText(req.body?.description, 1000);
    const instructions =
      sanitizeText(req.body?.instructions, 3000) ||
      'Read each question carefully. Your answers are saved automatically and the paper will submit automatically when the timer reaches zero.';
    const requestedStatus: OnlineExamStatus =
      req.body?.status === 'published' ? 'published' : 'draft';

    if (requestedStatus === 'published' && !permissions.canPublishExams) {
      res.status(403).json({
        error:
          'Direct publishing is disabled for your account by B.H.G Administration. Save as a draft and request Administrator approval to publish.',
      });
      return;
    }

    if (title.length < 3) {
      res.status(400).json({ error: 'Please enter a descriptive examination title (at least 3 characters).' });
      return;
    }
    if (subject.length < 2) {
      res.status(400).json({ error: 'Please specify the subject for this examination.' });
      return;
    }

    const scheduleResult = validateScheduleWindow(
      req.body?.startsAt,
      req.body?.closesAt,
      req.body?.durationMinutes
    );
    if ('error' in scheduleResult) {
      res.status(400).json({ error: scheduleResult.error });
      return;
    }

    const passPercentage = Math.max(1, Math.min(100, Math.round(Number(req.body?.passPercentage) || 50)));
    const assignedClasses: string[] = Array.isArray(req.body?.assignedClasses)
      ? Array.from(
          new Set(
            req.body.assignedClasses
              .map((c: unknown) => sanitizeText(c, 60))
              .filter((c: string) => c.length > 0)
          )
        )
      : [];
    const assignedStudentIds: string[] = Array.isArray(req.body?.assignedStudentIds)
      ? Array.from(
          new Set(
            req.body.assignedStudentIds
              .map((id: unknown) => sanitizeText(id, 80))
              .filter((id: string) => db.users.some((u) => u.id === id && u.role === 'student'))
          )
        )
      : [];

    if (assignedClasses.length === 0 && assignedStudentIds.length === 0 && !courseId) {
      res.status(400).json({
        error: 'Assign this examination to at least one class/grade, individual student, or subject course.',
      });
      return;
    }

    const questionsResult = validateAndSanitizeQuestions(req.body?.questions, db);
    if ('error' in questionsResult) {
      res.status(400).json({ error: questionsResult.error });
      return;
    }

    const nowIso = new Date().toISOString();
    const exam: OnlineExam = {
      id: `exam_${crypto.randomBytes(6).toString('hex')}`,
      title,
      kind,
      subject,
      courseId,
      level,
      description,
      instructions,
      teacherId: session.userId,
      teacherName: currentUser?.name || session.name || 'B.H.G Instructor',
      status: requestedStatus,
      durationMinutes: scheduleResult.durationMinutes,
      startsAt: scheduleResult.startsAt,
      closesAt: scheduleResult.closesAt,
      passPercentage,
      allowStudentReview: Boolean(req.body?.allowStudentReview),
      shuffleQuestions: Boolean(req.body?.shuffleQuestions),
      assignedClasses,
      assignedStudentIds,
      questions: questionsResult.questions,
      totalMarks: questionsResult.totalMarks,
      createdAt: nowIso,
      updatedAt: nowIso,
      publishedAt: requestedStatus === 'published' ? nowIso : undefined,
    };

    db.onlineExams.unshift(exam);
    saveDb(db);

    res.status(201).json({
      exam: {
        ...exam,
        questions: attachImageUrls(exam.questions, session.userId),
        metrics: computeExamMetrics(db, exam),
      } satisfies ManagedExamListItem,
    });
  });

  app.patch('/api/exams/:examId', requireVerifiedStaff, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    const examId = paramStr(req.params.examId);
    const exam = db.onlineExams.find((e) => e.id === examId);

    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    if (!canManageExam(session, exam)) {
      res.status(403).json({ error: 'You can only manage examinations that you created.' });
      return;
    }

    const currentUser = db.users.find((u) => u.id === session.userId);
    const permissions =
      session.role === 'admin' ? { canCreateExams: true, canPublishExams: true } : getTeacherExamPermissions(currentUser);

    const existingAttempts = db.examAttempts.filter((a) => a.examId === exam.id);
    const hasStartedAttempts = existingAttempts.length > 0;

    if (typeof req.body?.title === 'string') {
      const nextTitle = sanitizeText(req.body.title, 180);
      if (nextTitle.length < 3) {
        res.status(400).json({ error: 'Examination title must be at least 3 characters.' });
        return;
      }
      exam.title = nextTitle;
    }
    if (typeof req.body?.subject === 'string') {
      const nextSubject = sanitizeText(req.body.subject, 120);
      if (nextSubject.length >= 2) exam.subject = nextSubject;
    }
    if (req.body?.kind === 'quiz' || req.body?.kind === 'examination') {
      exam.kind = req.body.kind;
    }
    if (VALID_LEVELS.has(req.body?.level)) {
      exam.level = req.body.level;
    }
    if (typeof req.body?.courseId === 'string') {
      exam.courseId = sanitizeText(req.body.courseId, 100) || undefined;
    }
    if (typeof req.body?.description === 'string') {
      exam.description = sanitizeText(req.body.description, 1000);
    }
    if (typeof req.body?.instructions === 'string') {
      exam.instructions = sanitizeText(req.body.instructions, 3000);
    }
    if (req.body?.passPercentage !== undefined) {
      exam.passPercentage = Math.max(1, Math.min(100, Math.round(Number(req.body.passPercentage) || 50)));
    }
    if (typeof req.body?.allowStudentReview === 'boolean') {
      exam.allowStudentReview = req.body.allowStudentReview;
    }
    if (typeof req.body?.shuffleQuestions === 'boolean') {
      exam.shuffleQuestions = req.body.shuffleQuestions;
    }

    if (
      req.body?.startsAt !== undefined ||
      req.body?.closesAt !== undefined ||
      req.body?.durationMinutes !== undefined
    ) {
      const scheduleResult = validateScheduleWindow(
        req.body?.startsAt ?? exam.startsAt,
        req.body?.closesAt ?? exam.closesAt,
        req.body?.durationMinutes ?? exam.durationMinutes
      );
      if ('error' in scheduleResult) {
        res.status(400).json({ error: scheduleResult.error });
        return;
      }
      exam.startsAt = scheduleResult.startsAt;
      exam.closesAt = scheduleResult.closesAt;
      exam.durationMinutes = scheduleResult.durationMinutes;
    }

    if (Array.isArray(req.body?.assignedClasses)) {
      exam.assignedClasses = Array.from(
        new Set(
          req.body.assignedClasses
            .map((c: unknown) => sanitizeText(c, 60))
            .filter((c: string) => c.length > 0)
        )
      );
    }
    if (Array.isArray(req.body?.assignedStudentIds)) {
      exam.assignedStudentIds = Array.from(
        new Set(
          req.body.assignedStudentIds
            .map((id: unknown) => sanitizeText(id, 80))
            .filter((id: string) => db.users.some((u) => u.id === id && u.role === 'student'))
        )
      );
    }

    if (Array.isArray(req.body?.questions)) {
      if (hasStartedAttempts && session.role !== 'admin') {
        res.status(409).json({
          error: 'Questions cannot be modified after students have already started this examination.',
        });
        return;
      }
      const questionsResult = validateAndSanitizeQuestions(req.body.questions, db);
      if ('error' in questionsResult) {
        res.status(400).json({ error: questionsResult.error });
        return;
      }
      exam.questions = questionsResult.questions;
      exam.totalMarks = questionsResult.totalMarks;
    }

    if (req.body?.status === 'draft' || req.body?.status === 'published' || req.body?.status === 'closed') {
      const nextStatus: OnlineExamStatus = req.body.status;
      if (nextStatus === 'published' && !permissions.canPublishExams) {
        res.status(403).json({
          error: 'Publishing examinations is currently restricted for your account by B.H.G Administration.',
        });
        return;
      }
      if (nextStatus === 'draft' && hasStartedAttempts) {
        res.status(409).json({
          error: 'An examination with student attempts cannot be reverted to draft. Close it instead.',
        });
        return;
      }
      exam.status = nextStatus;
      if (nextStatus === 'published' && !exam.publishedAt) {
        exam.publishedAt = new Date().toISOString();
      }
      if (nextStatus === 'closed') {
        exam.closedAt = new Date().toISOString();
        // Auto-submit any active attempts when the exam is closed
        for (const attempt of existingAttempts) {
          if (attempt.status === 'in_progress') {
            finalizeAttempt(db, exam, attempt, {
              autoSubmitted: true,
              reason: 'Examination closed by instructor/administrator',
            });
          }
        }
      }
    }

    exam.updatedAt = new Date().toISOString();
    saveDb(db);

    res.json({
      exam: {
        ...exam,
        questions: attachImageUrls(exam.questions, session.userId),
        metrics: computeExamMetrics(db, exam),
      } satisfies ManagedExamListItem,
    });
  });

  app.delete('/api/exams/:examId', requireVerifiedStaff, async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    const examId = paramStr(req.params.examId);
    const idx = db.onlineExams.findIndex((e) => e.id === examId);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.onlineExams[idx];
    if (!canManageExam(session, exam)) {
      res.status(403).json({ error: 'You do not have permission to delete this examination.' });
      return;
    }

    const attempts = db.examAttempts.filter((a) => a.examId === exam.id);
    if (attempts.length > 0 && session.role !== 'admin') {
      res.status(409).json({
        error: 'Examinations with recorded student attempts cannot be deleted by teachers. Close the examination instead.',
      });
      return;
    }

    db.onlineExams.splice(idx, 1);
    db.examAttempts = db.examAttempts.filter((a) => a.examId !== exam.id);
    db.examNotifications = db.examNotifications.filter((n) => n.examId !== exam.id);

    // Clean up orphaned diagram assets not used by any other exam
    const usedIds = new Set(
      db.onlineExams.flatMap((e) => e.questions.map((q) => q.image?.id).filter((id): id is string => Boolean(id)))
    );
    const removedAssets = db.examMediaAssets.filter(
      (a) => exam.questions.some((q) => q.image?.id === a.id) && !usedIds.has(a.id)
    );
    for (const asset of removedAssets) {
      const localPath = resolveSafeMediaPath(asset.storageFileName);
      if (localPath && fs.existsSync(localPath)) {
        try {
          fs.unlinkSync(localPath);
        } catch {
          // ignore cleanup failure
        }
      }
      await deletePersistedBlob('exam-media', asset.storageFileName).catch(() => {});
    }
    if (removedAssets.length > 0) {
      const removedSet = new Set(removedAssets.map((a) => a.id));
      db.examMediaAssets = db.examMediaAssets.filter((a) => !removedSet.has(a.id));
    }

    if (session.role === 'admin') {
      recordAdminAuditLog(db, {
        adminUserId: session.userId,
        adminName: session.name,
        action: 'delete_online_exam',
        targetType: 'system',
        targetId: exam.id,
        targetLabel: exam.title,
        details: `Deleted examination "${exam.title}" (${attempts.length} attempt(s) removed).`,
      });
    }

    saveDb(db);
    res.json({ ok: true });
  });

  app.get('/api/exams/:examId/results', requireVerifiedStaff, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    const examId = paramStr(req.params.examId);
    const exam = db.onlineExams.find((e) => e.id === examId);
    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    if (!canManageExam(session, exam)) {
      res.status(403).json({ error: 'You can only view results for your own examinations.' });
      return;
    }

    if (finalizeExpiredAttemptsForExam(db, exam)) {
      saveDb(db);
    }

    const attempts = db.examAttempts
      .filter((a) => a.examId === exam.id)
      .sort((a, b) => Date.parse(b.submittedAt || b.startedAt) - Date.parse(a.submittedAt || a.startedAt));

    const results: ExamResultRow[] = attempts.map((a) => toExamResultRow(exam, a));
    const assignedStudents = db.users
      .filter((u) => isStudentAssignedToExam(u, exam))
      .map((u) => ({
        id: u.id,
        name: u.name,
        studentCode: u.studentCode || u.id.slice(0, 8).toUpperCase(),
        email: u.email,
        gradeLevel: u.gradeLevel,
        hasAttempted: attempts.some((a) => a.studentId === u.id),
      }));

    res.json({
      exam: {
        ...exam,
        questions: attachImageUrls(exam.questions, session.userId),
      },
      metrics: computeExamMetrics(db, exam),
      results,
      assignedStudents,
    });
  });

  app.patch(
    '/api/exams/:examId/attempts/:attemptId/grade',
    requireVerifiedStaff,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const session = req.authUser!;
      const examId = paramStr(req.params.examId);
      const attemptId = paramStr(req.params.attemptId);

      const exam = db.onlineExams.find((e) => e.id === examId);
      if (!exam) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }
      if (!canManageExam(session, exam)) {
        res.status(403).json({ error: 'You can only mark attempts for your own examinations.' });
        return;
      }

      const attempt = db.examAttempts.find((a) => a.id === attemptId && a.examId === exam.id);
      if (!attempt) {
        res.status(404).json({ error: 'Student examination attempt not found.' });
        return;
      }
      if (attempt.status === 'in_progress') {
        res.status(409).json({ error: 'Cannot mark an attempt while the student is still taking the examination.' });
        return;
      }

      const grades = req.body?.grades;
      if (!grades || typeof grades !== 'object' || Array.isArray(grades)) {
        res.status(400).json({ error: 'Please provide question marks to save.' });
        return;
      }

      for (const [questionId, gradeInput] of Object.entries(grades as Record<string, unknown>)) {
        const question = exam.questions.find((q) => q.id === questionId);
        if (!question) continue;
        if (!gradeInput || typeof gradeInput !== 'object') continue;
        const g = gradeInput as { awardedMarks?: unknown; teacherFeedback?: unknown };

        const existing = attempt.answers[questionId] || {
          questionId,
          maxMarks: question.marks,
        };

        if (g.awardedMarks !== undefined && g.awardedMarks !== null && g.awardedMarks !== '') {
          const parsedMarks = Number(g.awardedMarks);
          if (!Number.isFinite(parsedMarks) || parsedMarks < 0 || parsedMarks > question.marks) {
            res.status(400).json({
              error: `Marks for "${question.prompt.slice(0, 40)}" must be between 0 and ${question.marks}.`,
            });
            return;
          }
          existing.awardedMarks = Math.round(parsedMarks * 100) / 100;
          existing.autoMarked = false;
        }
        if (typeof g.teacherFeedback === 'string') {
          existing.teacherFeedback = sanitizeText(g.teacherFeedback, 1000) || undefined;
        }
        attempt.answers[questionId] = existing;
      }

      evaluateAttemptAnswers(exam, attempt);
      attempt.status = attempt.awaitingTheoryGrading ? 'submitted' : 'graded';
      attempt.gradedBy = session.name || 'B.H.G Instructor';
      attempt.gradedAt = new Date().toISOString();

      saveDb(db);

      res.json({
        result: toExamResultRow(exam, attempt),
        metrics: computeExamMetrics(db, exam),
      });
    }
  );

  app.post('/api/exams/notifications/read', requireVerifiedStaff, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    const notificationId = sanitizeText(req.body?.notificationId, 100);

    for (const note of db.examNotifications) {
      if (session.role !== 'admin' && note.teacherId !== session.userId) continue;
      if (!notificationId || note.id === notificationId) {
        note.read = true;
      }
    }
    saveDb(db);
    res.json({ ok: true });
  });

  // ==========================================================================
  // 2. STUDENT EXAMINATION INTERFACE ENDPOINTS (STRICT ISOLATION)
  // ==========================================================================

  app.get('/api/exams/student', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    if (session.role !== 'student') {
      res.status(403).json({ error: 'Student account required to access assigned examinations.' });
      return;
    }

    const student = db.users.find((u) => u.id === session.userId);
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }

    const assignedExams = db.onlineExams.filter(
      (exam) => exam.status !== 'draft' && isStudentAssignedToExam(student, exam)
    );

    let expiredAny = false;
    for (const exam of assignedExams) {
      if (finalizeExpiredAttemptsForExam(db, exam)) {
        expiredAny = true;
      }
    }
    if (expiredAny) {
      saveDb(db);
    }

    const nowMs = Date.now();
    const items: StudentAssignedExamItem[] = assignedExams
      .slice()
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .map((exam) => {
        const attempt = db.examAttempts.find((a) => a.examId === exam.id && a.studentId === student.id) || null;
        const startsMs = Date.parse(exam.startsAt);
        const closesMs = Date.parse(exam.closesAt);

        let availability: StudentAssignedExamItem['availability'];
        if (attempt && attempt.status !== 'in_progress') {
          availability = 'submitted';
        } else if (attempt && attempt.status === 'in_progress') {
          availability = 'in_progress';
        } else if (exam.status === 'closed') {
          availability = 'closed';
        } else if (nowMs < startsMs) {
          availability = 'upcoming';
        } else if (nowMs >= closesMs) {
          availability = 'missed';
        } else {
          availability = 'available';
        }

        const { questions, ...examMeta } = exam;
        return {
          exam: {
            ...examMeta,
            questionCount: questions.length,
          },
          availability,
          attempt: attempt
            ? {
                id: attempt.id,
                status: attempt.status,
                startedAt: attempt.startedAt,
                expiresAt: attempt.expiresAt,
                submittedAt: attempt.submittedAt,
                totalMarksObtained: attempt.totalMarksObtained,
                totalMarksPossible: attempt.totalMarksPossible,
                percentage: attempt.percentage,
                passed: attempt.passed,
                awaitingTheoryGrading: attempt.awaitingTheoryGrading,
                violationCount: attempt.violationCount,
              }
            : null,
        };
      });

    res.json({
      exams: items,
      serverNow: new Date().toISOString(),
    });
  });

  app.get('/api/exams/:examId/student-info', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    if (session.role !== 'student') {
      res.status(403).json({ error: 'Student account required.' });
      return;
    }

    const student = db.users.find((u) => u.id === session.userId);
    const exam = db.onlineExams.find((e) => e.id === paramStr(req.params.examId));
    if (!student || !exam || exam.status === 'draft' || !isStudentAssignedToExam(student, exam)) {
      res.status(403).json({ error: 'This examination is not assigned to your student account.' });
      return;
    }

    if (finalizeExpiredAttemptsForExam(db, exam)) {
      saveDb(db);
    }

    const attempt = db.examAttempts.find((a) => a.examId === exam.id && a.studentId === student.id) || null;
    const { questions, ...examMeta } = exam;
    const nowMs = Date.now();
    const remainingSeconds =
      attempt && attempt.status === 'in_progress'
        ? Math.max(0, Math.floor((Date.parse(attempt.expiresAt) - nowMs) / 1000))
        : 0;

    res.json({
      exam: {
        ...examMeta,
        questionCount: questions.length,
      },
      attempt,
      remainingSeconds,
      serverNow: new Date(nowMs).toISOString(),
    });
  });

  app.post('/api/exams/:examId/start', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;
    if (session.role !== 'student') {
      res.status(403).json({ error: 'Only assigned students can take examinations.' });
      return;
    }

    const student = db.users.find((u) => u.id === session.userId);
    const exam = db.onlineExams.find((e) => e.id === paramStr(req.params.examId));
    if (!student || !exam || exam.status === 'draft' || !isStudentAssignedToExam(student, exam)) {
      res.status(403).json({ error: 'This examination is not assigned to your student account.' });
      return;
    }

    const nowMs = Date.now();
    let attempt = db.examAttempts.find((a) => a.examId === exam.id && a.studentId === student.id);

    if (attempt) {
      if (attempt.status === 'in_progress') {
        const expiresMs = Date.parse(attempt.expiresAt);
        const closesMs = Date.parse(exam.closesAt);
        if (exam.status === 'closed' || nowMs >= expiresMs || nowMs >= closesMs) {
          finalizeAttempt(db, exam, attempt, {
            autoSubmitted: true,
            reason: exam.status === 'closed' ? 'Examination closed' : 'Time limit expired',
          });
          saveDb(db);
          res.json({
            exam: sanitizeExamForStudent(exam, student.id, {
              includeAnswerKeys: exam.allowStudentReview,
              questionOrder: attempt.questionOrder,
            }),
            attempt,
            remainingSeconds: 0,
            serverNow: new Date(nowMs).toISOString(),
            autoSubmitted: true,
          });
          return;
        }
        res.json({
          exam: sanitizeExamForStudent(exam, student.id, {
            includeAnswerKeys: false,
            questionOrder: attempt.questionOrder,
          }),
          attempt,
          remainingSeconds: Math.max(0, Math.floor((expiresMs - nowMs) / 1000)),
          serverNow: new Date(nowMs).toISOString(),
        });
        return;
      }

      // Already submitted — return sanitized summary (and answer keys only if review is permitted)
      res.json({
        exam: sanitizeExamForStudent(exam, student.id, {
          includeAnswerKeys: exam.allowStudentReview,
          questionOrder: attempt.questionOrder,
        }),
        attempt,
        remainingSeconds: 0,
        serverNow: new Date(nowMs).toISOString(),
      });
      return;
    }

    // Starting a brand-new attempt
    if (exam.status !== 'published') {
      res.status(403).json({ error: 'This examination is currently closed.' });
      return;
    }
    const startsMs = Date.parse(exam.startsAt);
    const closesMs = Date.parse(exam.closesAt);
    if (nowMs < startsMs) {
      res.status(403).json({ error: 'This examination has not opened yet. Please wait until the scheduled start time.' });
      return;
    }
    if (nowMs >= closesMs) {
      res.status(403).json({ error: 'The closing time for this examination has already passed.' });
      return;
    }

    const expiresMs = Math.min(nowMs + exam.durationMinutes * 60_000, closesMs);
    const questionOrder = exam.questions.map((q) => q.id);
    if (exam.shuffleQuestions && questionOrder.length > 1) {
      for (let i = questionOrder.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [questionOrder[i], questionOrder[j]] = [questionOrder[j], questionOrder[i]];
      }
    }

    const nowIso = new Date(nowMs).toISOString();
    attempt = {
      id: `att_${crypto.randomBytes(6).toString('hex')}`,
      examId: exam.id,
      studentId: student.id,
      studentName: student.name,
      studentCode: student.studentCode || student.id.slice(0, 8).toUpperCase(),
      studentEmail: student.email,
      studentGradeLevel: student.gradeLevel || 'Student',
      status: 'in_progress',
      startedAt: nowIso,
      expiresAt: new Date(expiresMs).toISOString(),
      questionOrder,
      answers: {},
      objectiveMarksObtained: 0,
      theoryMarksObtained: 0,
      totalMarksObtained: 0,
      totalMarksPossible: exam.totalMarks,
      percentage: 0,
      passed: false,
      awaitingTheoryGrading: exam.questions.some((q) => q.type === 'theory'),
      violations: [],
      violationCount: 0,
      lastSavedAt: nowIso,
    };

    db.examAttempts.push(attempt);
    saveDb(db);

    res.status(201).json({
      exam: sanitizeExamForStudent(exam, student.id, {
        includeAnswerKeys: false,
        questionOrder: attempt.questionOrder,
      }),
      attempt,
      remainingSeconds: Math.max(0, Math.floor((expiresMs - nowMs) / 1000)),
      serverNow: nowIso,
    });
  });

  app.put(
    '/api/exams/:examId/attempts/:attemptId/save',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const session = req.authUser!;
      const exam = db.onlineExams.find((e) => e.id === paramStr(req.params.examId));
      const attempt = db.examAttempts.find(
        (a) => a.id === paramStr(req.params.attemptId) && a.examId === paramStr(req.params.examId)
      );

      if (!exam || !attempt) {
        res.status(404).json({ error: 'Examination attempt not found.' });
        return;
      }
      if (attempt.studentId !== session.userId) {
        res.status(403).json({ error: 'You cannot access or modify another student’s examination attempt.' });
        return;
      }
      if (attempt.status !== 'in_progress') {
        res.status(409).json({
          error: 'This examination has already been submitted.',
          attempt,
        });
        return;
      }

      // Apply incoming answers if still within grace window (5s network grace)
      const nowMs = Date.now();
      const expiresMs = Date.parse(attempt.expiresAt);
      const closesMs = Date.parse(exam.closesAt);
      const isExpired = exam.status === 'closed' || nowMs >= expiresMs || nowMs >= closesMs;

      const rawAnswers = req.body?.answers;
      if (rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers) && nowMs <= expiresMs + 5000) {
        for (const [qId, val] of Object.entries(rawAnswers as Record<string, unknown>)) {
          const question = exam.questions.find((q) => q.id === qId);
          if (!question || !val || typeof val !== 'object') continue;
          const entry = val as {
            selectedOptionIndex?: unknown;
            booleanAnswer?: unknown;
            textAnswer?: unknown;
          };
          const clean: ExamAnswerEntry = {
            questionId: question.id,
            maxMarks: question.marks,
          };
          if (question.type === 'multiple_choice' && Number.isInteger(entry.selectedOptionIndex)) {
            const idx = Number(entry.selectedOptionIndex);
            if (idx >= 0 && idx < (question.options?.length || 0)) {
              clean.selectedOptionIndex = idx;
            }
          } else if (question.type === 'true_false' && typeof entry.booleanAnswer === 'boolean') {
            clean.booleanAnswer = entry.booleanAnswer;
          } else if (
            (question.type === 'fill_in_the_gap' || question.type === 'theory') &&
            typeof entry.textAnswer === 'string'
          ) {
            clean.textAnswer = entry.textAnswer.slice(0, question.type === 'theory' ? 8000 : 300);
          }
          attempt.answers[question.id] = clean;
        }
      }

      if (isExpired) {
        finalizeAttempt(db, exam, attempt, {
          autoSubmitted: true,
          reason: exam.status === 'closed' ? 'Examination closed' : 'Time limit expired',
        });
        saveDb(db);
        res.json({
          autoSubmitted: true,
          attempt,
          remainingSeconds: 0,
          serverNow: new Date(nowMs).toISOString(),
        });
        return;
      }

      attempt.lastSavedAt = new Date(nowMs).toISOString();
      saveDb(db);

      res.json({
        autoSubmitted: false,
        lastSavedAt: attempt.lastSavedAt,
        remainingSeconds: Math.max(0, Math.floor((expiresMs - nowMs) / 1000)),
        serverNow: new Date(nowMs).toISOString(),
      });
    }
  );

  app.post(
    '/api/exams/:examId/attempts/:attemptId/violation',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const session = req.authUser!;
      const exam = db.onlineExams.find((e) => e.id === paramStr(req.params.examId));
      const attempt = db.examAttempts.find(
        (a) => a.id === paramStr(req.params.attemptId) && a.examId === paramStr(req.params.examId)
      );

      if (!exam || !attempt) {
        res.status(404).json({ error: 'Examination attempt not found.' });
        return;
      }
      if (attempt.studentId !== session.userId) {
        res.status(403).json({ error: 'Unauthorized attempt access.' });
        return;
      }
      if (attempt.status !== 'in_progress') {
        res.json({ ok: true, violationCount: attempt.violationCount });
        return;
      }

      const type = req.body?.type as ExamViolationType;
      if (!VALID_VIOLATION_TYPES.has(type)) {
        res.status(400).json({ error: 'Invalid security event type.' });
        return;
      }

      const detail = sanitizeText(req.body?.detail, 300) || `Security event detected (${type.replace(/_/g, ' ')})`;
      const nowIso = new Date().toISOString();
      const violation: ExamSecurityViolation = {
        id: `vio_${crypto.randomBytes(5).toString('hex')}`,
        type,
        detail,
        occurredAt: nowIso,
      };

      if (!Array.isArray(attempt.violations)) {
        attempt.violations = [];
      }
      if (attempt.violations.length < 200) {
        attempt.violations.push(violation);
      }
      attempt.violationCount = attempt.violations.length;

      pushTeacherExamNotification(db, {
        teacherId: exam.teacherId,
        examId: exam.id,
        examTitle: exam.title,
        attemptId: attempt.id,
        studentName: attempt.studentName,
        studentCode: attempt.studentCode,
        kind: 'security_violation',
        message: `Security alert in "${exam.title}": ${attempt.studentName} (${attempt.studentCode}) — ${detail} (Total: ${attempt.violationCount}).`,
        violationCount: attempt.violationCount,
      });

      saveDb(db);

      res.status(201).json({
        violation,
        violationCount: attempt.violationCount,
      });
    }
  );

  app.post(
    '/api/exams/:examId/attempts/:attemptId/submit',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const session = req.authUser!;
      const exam = db.onlineExams.find((e) => e.id === paramStr(req.params.examId));
      const attempt = db.examAttempts.find(
        (a) => a.id === paramStr(req.params.attemptId) && a.examId === paramStr(req.params.examId)
      );

      if (!exam || !attempt) {
        res.status(404).json({ error: 'Examination attempt not found.' });
        return;
      }
      if (attempt.studentId !== session.userId) {
        res.status(403).json({ error: 'You cannot submit another student’s examination.' });
        return;
      }

      if (attempt.status !== 'in_progress') {
        res.json({
          attempt,
          allowStudentReview: exam.allowStudentReview,
        });
        return;
      }

      const nowMs = Date.now();
      const expiresMs = Date.parse(attempt.expiresAt);
      const rawAnswers = req.body?.answers;
      // Accept final payload if within 15s of expiry (handles network latency on auto-submit)
      if (rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers) && nowMs <= expiresMs + 15_000) {
        for (const [qId, val] of Object.entries(rawAnswers as Record<string, unknown>)) {
          const question = exam.questions.find((q) => q.id === qId);
          if (!question || !val || typeof val !== 'object') continue;
          const entry = val as {
            selectedOptionIndex?: unknown;
            booleanAnswer?: unknown;
            textAnswer?: unknown;
          };
          const clean: ExamAnswerEntry = {
            questionId: question.id,
            maxMarks: question.marks,
          };
          if (question.type === 'multiple_choice' && Number.isInteger(entry.selectedOptionIndex)) {
            const idx = Number(entry.selectedOptionIndex);
            if (idx >= 0 && idx < (question.options?.length || 0)) {
              clean.selectedOptionIndex = idx;
            }
          } else if (question.type === 'true_false' && typeof entry.booleanAnswer === 'boolean') {
            clean.booleanAnswer = entry.booleanAnswer;
          } else if (
            (question.type === 'fill_in_the_gap' || question.type === 'theory') &&
            typeof entry.textAnswer === 'string'
          ) {
            clean.textAnswer = entry.textAnswer.slice(0, question.type === 'theory' ? 8000 : 300);
          }
          attempt.answers[question.id] = clean;
        }
      }

      const isAuto = Boolean(req.body?.autoSubmitted) || nowMs >= expiresMs;
      const reason = sanitizeText(req.body?.reason, 160) || (isAuto ? 'Time limit expired' : undefined);
      finalizeAttempt(db, exam, attempt, {
        autoSubmitted: isAuto,
        reason,
      });

      saveDb(db);

      res.json({
        attempt,
        allowStudentReview: exam.allowStudentReview,
      });
    }
  );

  app.get(
    '/api/exams/:examId/attempts/:attemptId/review',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const session = req.authUser!;
      const exam = db.onlineExams.find((e) => e.id === paramStr(req.params.examId));
      const attempt = db.examAttempts.find(
        (a) => a.id === paramStr(req.params.attemptId) && a.examId === paramStr(req.params.examId)
      );

      if (!exam || !attempt) {
        res.status(404).json({ error: 'Examination attempt not found.' });
        return;
      }

      const isOwnerStudent = session.role === 'student' && attempt.studentId === session.userId;
      const isAuthorizedStaff = canManageExam(session, exam);

      if (!isOwnerStudent && !isAuthorizedStaff) {
        res.status(403).json({ error: 'You are not authorized to view this examination submission.' });
        return;
      }

      if (isOwnerStudent) {
        if (attempt.status === 'in_progress') {
          res.status(403).json({ error: 'Submit your examination before viewing review details.' });
          return;
        }
        if (!exam.allowStudentReview) {
          res.status(403).json({
            error: 'The teacher has disabled answer review for this examination.',
          });
          return;
        }
      }

      res.json({
        exam: sanitizeExamForStudent(exam, session.userId, {
          includeAnswerKeys: true,
          questionOrder: attempt.questionOrder,
        }),
        attempt,
      });
    }
  );

  // ==========================================================================
  // 3. ADMINISTRATOR EXAMINATION MONITORING & TEACHER PERMISSIONS
  // ==========================================================================

  app.get('/api/admin/exams/overview', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const session = req.authUser!;

    let expiredAny = false;
    for (const exam of db.onlineExams) {
      if (finalizeExpiredAttemptsForExam(db, exam)) {
        expiredAny = true;
      }
    }
    if (expiredAny) {
      saveDb(db);
    }

    const exams: ManagedExamListItem[] = db.onlineExams
      .slice()
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((exam) => ({
        ...exam,
        questions: attachImageUrls(exam.questions, session.userId),
        metrics: computeExamMetrics(db, exam),
      }));

    const examMap = new Map(db.onlineExams.map((e) => [e.id, e]));
    const recentResults: ExamResultRow[] = db.examAttempts
      .filter((a) => a.status !== 'in_progress' && examMap.has(a.examId))
      .sort((a, b) => Date.parse(b.submittedAt || b.startedAt) - Date.parse(a.submittedAt || a.startedAt))
      .slice(0, 100)
      .map((a) => toExamResultRow(examMap.get(a.examId)!, a));

    const teachers = db.users
      .filter((u) => u.role === 'instructor')
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((t) => ({
        id: t.id,
        name: t.name,
        email: t.email,
        teacherStatus: t.teacherStatus || 'Pending Verification',
        isSuspended: Boolean(t.isSuspended),
        assignedSubjectsCount: Array.isArray(t.assignedSubjects) ? t.assignedSubjects.length : 0,
        examsCreatedCount: db.onlineExams.filter((e) => e.teacherId === t.id).length,
        examPermissions: getTeacherExamPermissions(t),
      }));

    const overview: AdminExamsOverviewData = {
      summary: {
        totalExams: db.onlineExams.length,
        publishedExams: db.onlineExams.filter((e) => e.status === 'published').length,
        draftExams: db.onlineExams.filter((e) => e.status === 'draft').length,
        closedExams: db.onlineExams.filter((e) => e.status === 'closed').length,
        activeAttempts: db.examAttempts.filter((a) => a.status === 'in_progress').length,
        submittedAttempts: db.examAttempts.filter((a) => a.status !== 'in_progress').length,
        pendingTheoryGrading: db.examAttempts.filter((a) => a.status !== 'in_progress' && a.awaitingTheoryGrading).length,
        totalSecurityViolations: db.examAttempts.reduce((acc, a) => acc + (a.violationCount || 0), 0),
      },
      exams,
      recentResults,
      teachers,
    };

    res.json(overview);
  });

  app.patch(
    '/api/admin/exams/teachers/:teacherId/permissions',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const db = getDb();
      const session = req.authUser!;
      const teacherId = paramStr(req.params.teacherId);
      const teacher = db.users.find((u) => u.id === teacherId && u.role === 'instructor');
      if (!teacher) {
        res.status(404).json({ error: 'Teacher account not found.' });
        return;
      }

      const current = getTeacherExamPermissions(teacher);
      const canCreateExams =
        typeof req.body?.canCreateExams === 'boolean' ? req.body.canCreateExams : current.canCreateExams;
      const canPublishExams =
        typeof req.body?.canPublishExams === 'boolean'
          ? canCreateExams && req.body.canPublishExams
          : canCreateExams && current.canPublishExams;

      teacher.examPermissions = {
        canCreateExams,
        canPublishExams,
        updatedAt: new Date().toISOString(),
        updatedBy: session.name || 'B.H.G Administrator',
      };

      recordAdminAuditLog(db, {
        adminUserId: session.userId,
        adminName: session.name,
        action: 'update_teacher_exam_permissions',
        targetType: 'teacher',
        targetId: teacher.id,
        targetLabel: teacher.name,
        details: `Set exam permissions: canCreateExams=${canCreateExams}, canPublishExams=${canPublishExams}.`,
      });

      saveDb(db);

      res.json({
        teacherId: teacher.id,
        examPermissions: teacher.examPermissions,
      });
    }
  );
}
