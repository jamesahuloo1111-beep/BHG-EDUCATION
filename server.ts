import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Type } from '@google/genai';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  computeActiveAdminAuthTag,
  flushPendingDbWritesStrict,
  getActiveAdminAuthMode,
  getConfiguredEnvAdminPasscode,
  getDb,
  getStorageDiagnostics,
  hashPassword,
  hydrateDbFromRemote,
  isAuthorizedAdminSession,
  isRemoteHydrationHealthy,
  isRemoteStorageConfigured,
  isSessionSecretConfiguredViaEnv,
  isSessionSecretShared,
  purgeLegacyClaimedHashIfEnvActive,
  pushAdminNotification,
  recordAdminAuditLog,
  resolveWritableDataDir,
  safeCompareStrings,
  sanitizeText,
  saveDb,
  signSessionToken,
  toPublicUser,
  verifyEnvAdminPasscode,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
  type StoredPasswordResetRecord,
  type StoredTeacherApplication,
  type StoredTeacherDocument,
  type StoredTeacherMediaAsset,
} from './src/server/db.ts';
import { getGeminiClient } from './src/server/gemini.ts';
import { isEmailDeliveryConfigured, sendPasswordResetEmail } from './src/server/mailer.ts';
import { registerVirtualClassroomRoutes } from './src/server/classrooms.ts';
import { registerAdminRegistrationRoutes } from './src/server/adminRegistrationRoutes.ts';
import { registerOnlineExamRoutes } from './src/server/exams.ts';
import { parseDateOfBirthInput, registerBirthdayRoutes } from './src/server/birthdays.ts';
import { registerTeacherClassPromptRoutes } from './src/server/teacherClassPrompts.ts';
import {
  computeStudentActivationState,
  createNotification,
  isStudentApproved,
  registerClassSchedulingRoutes,
  syncStudentLegacyFields,
} from './src/server/classScheduling.ts';
import { registerUserManagementRoutes } from './src/server/userManagement.ts';
import { attachClassroomSignaling } from './src/server/signaling.ts';
import { loadPersistedBlob, savePersistedBlob } from './src/server/storage.ts';
import {
  createTeacherUploadSessionToken,
  MAX_CERT_BYTES,
  MAX_CV_BYTES,
  MAX_PHOTO_BYTES,
  MAX_VIDEO_BYTES,
  sendProtectedTeacherMedia,
  signMediaStreamToken,
  storeStagedChunkAndMaybeFinalize,
  validateAndPersistInlineTeacherFile,
  verifyMediaStreamToken,
  verifyStagedMediaReceipt,
  verifyTeacherUploadSessionToken,
  type TeacherUploadSlot,
} from './src/server/teacherMedia.ts';
import { resolveTeacherApplicationStatus } from './src/lib/teacherApplicationStatus.ts';
import {
  getCourseCategory,
  getElectivesForTrack,
  getPackageById,
  resolveUserTrack,
  SHS_PROGRAMMES,
  TUITION_PACKAGES,
} from './src/lib/packages.ts';
import {
  getAllCatalogSubjects,
  isSubjectAssignedToTeacher,
  makeTeacherSubjectKey,
  resolveTeacherAssignedSubjects,
} from './src/lib/curriculumCatalog.ts';
import type {
  AdmissionRequest,
  AdmissionStatus,
  AdmissionType,
  AiGeneratedQuestion,
  AiQuestionFormat,
  AiQuestionSetResponse,
  AssignmentSubmission,
  ClassroomAttendanceRecord,
  ClassroomChatMessage,
  ClassroomJoinMode,
  ClassroomMaterial,
  Course,
  CourseCategory,
  Enrollment,
  ExamDate,
  Lesson,
  LessonDiscussion,
  LessonReminder,
  LevelTrack,
  LiveChatMessage,
  LiveSession,
  PaymentMethod,
  PaymentTransaction,
  PublicPasswordResetRequest,
  PublicUser,
  ReminderLeadMinutes,
  RoutineActivityType,
  RoutineDay,
  RoutineSlot,
  ShsProgramme,
  TeacherApplication,
  TeacherApplicationStatus,
  TeacherAssignedSubject,
  TeacherDashboardData,
  TeacherDocumentRef,
  TeacherMediaAssetRef,
  TeacherSubjectStudentsGroup,
  TeacherVerificationStatus,
  UserRole,
  VirtualClassroom,
} from './src/types/lms.ts';

dotenv.config();

interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
}

const SESSION_COOKIE_NAME = 'bhg_session';
const SESSION_MAX_AGE_SECONDS = 24 * 60 * 60;

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header || typeof header !== 'string') return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function isSecureRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string' && forwardedProto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return Boolean(req.secure);
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const attrs = [`${SESSION_COOKIE_NAME}=${encoded}`, 'HttpOnly', 'Path=/', `Max-Age=${SESSION_MAX_AGE_SECONDS}`];
  if (isSecureRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const attrs = [`${SESSION_COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isSecureRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function isCookieMutationCsrfSafe(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader.trim().length > 0) {
    return true;
  }
  const origin = req.headers.origin;
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
      : '';
  const expectedHost = (forwardedHost || req.get('host') || '').toLowerCase();
  if (typeof origin === 'string' && origin && expectedHost) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === expectedHost) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function extractRawSession(req: Request): SessionPayload | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    const verified = verifySessionToken(token);
    if (verified) return verified;
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (!cookieToken) return null;
  if (!isCookieMutationCsrfSafe(req)) return null;
  return verifySessionToken(cookieToken);
}

function extractBearer(req: Request): SessionPayload | null {
  const session = extractRawSession(req);
  if (!session) return null;
  const db = getDb();
  if (session.role === 'admin' || session.userId === 'admin-root') {
    if (!isAuthorizedAdminSession(db, session)) {
      return null;
    }
    return session;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user || user.role === 'admin') {
    return null;
  }
  if (user.role === 'student' && user.isSuspended) {
    return null;
  }
  return session;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const raw = extractRawSession(req);
  if (!raw) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const db = getDb();
  if (raw.role === 'admin' || raw.userId === 'admin-root') {
    if (!isAuthorizedAdminSession(db, raw)) {
      clearSessionCookie(req, res);
      res.status(401).json({
        error: 'Your administrator session is no longer valid because administrator credentials changed. Please sign in again.',
      });
      return;
    }
    req.authUser = raw;
    next();
    return;
  }
  const user = db.users.find((u) => u.id === raw.userId);
  if (!user || user.role === 'admin') {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Your account session is no longer valid. Please sign in again.' });
    return;
  }
  if (user.role === 'student' && user.isSuspended) {
    clearSessionCookie(req, res);
    res.status(403).json({
      error: user.suspensionReason || 'Your student account is currently suspended. Please contact B.H.G Administration.',
    });
    return;
  }
  req.authUser = raw;
  next();
}

function getTeacherAccessRejectionReason(
  db: ReturnType<typeof getDb>,
  session: SessionPayload | null
): string | null {
  if (!session) return 'Authentication required.';
  if (session.role === 'admin') {
    return isAuthorizedAdminSession(db, session) ? null : 'Administrator session is no longer valid.';
  }
  if (session.role !== 'instructor') return 'Instructor or administrator access required.';
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return 'Teacher account not found.';
  if (user.isSuspended) {
    return user.suspensionReason
      ? `Your B.H.G teacher account is currently suspended: ${user.suspensionReason}`
      : 'Your B.H.G teacher account has been suspended by Administration. Please contact B.H.G Administration.';
  }
  const status: TeacherVerificationStatus = user.teacherStatus || 'Pending Verification';
  if (status === 'Rejected') {
    return 'Your teacher application was not approved. Restricted teaching tools are disabled for this account.';
  }
  if (status !== 'Verified') {
    return 'Your teacher account status is Pending Verification. You can review your application status, and restricted teaching tools will unlock once B.H.G Administration approves your account.';
  }
  return null;
}

function isVerifiedStaffSession(
  db: ReturnType<typeof getDb>,
  session: SessionPayload | null
): boolean {
  if (!session) return false;
  if (session.role === 'admin') return isAuthorizedAdminSession(db, session);
  if (session.role !== 'instructor') return false;
  return getTeacherAccessRejectionReason(db, session) === null;
}

function requireVerifiedStaff(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const raw = extractRawSession(req);
  if (!raw) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (raw.role === 'admin' || raw.userId === 'admin-root') {
    if (!isAuthorizedAdminSession(getDb(), raw)) {
      clearSessionCookie(req, res);
      res.status(401).json({
        error: 'Your administrator session is no longer valid because administrator credentials changed. Please sign in again.',
      });
      return;
    }
    req.authUser = raw;
    next();
    return;
  }
  if (raw.role !== 'instructor') {
    res.status(403).json({ error: 'Instructor or administrator access required.' });
    return;
  }
  const db = getDb();
  const rejection = getTeacherAccessRejectionReason(db, raw);
  if (rejection) {
    res.status(403).json({ error: rejection });
    return;
  }
  req.authUser = raw;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const raw = extractRawSession(req);
  if (!raw) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  if (raw.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required for this action.' });
    return;
  }
  if (!isAuthorizedAdminSession(getDb(), raw)) {
    clearSessionCookie(req, res);
    res.status(401).json({
      error: 'Your administrator session is no longer valid because administrator credentials changed. Please sign in again.',
    });
    return;
  }
  req.authUser = raw;
  next();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function paramStr(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

function getStudentTrackForSession(
  db: ReturnType<typeof getDb>,
  session: SessionPayload | null
): LevelTrack | null {
  if (!session || session.role !== 'student') return null;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return resolveUserTrack(user.gradeLevel);
}

function hasCourseAccess(
  db: ReturnType<typeof getDb>,
  session: SessionPayload | null,
  courseId: string
): boolean {
  if (!session) return false;
  const course = db.courses.find((c) => c.id === courseId);
  if (!course) return false;
  if (isVerifiedStaffSession(db, session)) return true;
  if (session.role !== 'student') return false;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return false;
  if (resolveUserTrack(user.gradeLevel) !== course.level) {
    return false;
  }
  const activation = computeStudentActivationState(db, user);
  if (!activation.isAccountActive) {
    return false;
  }
  const hasActiveSubjectAllocation = db.studentSubjectEnrollments.some(
    (e) => e.studentId === user.id && e.status === 'active' && e.linkedCourseId === courseId
  );
  if (hasActiveSubjectAllocation) {
    return true;
  }
  return Array.isArray(user.grantedCourseIds) && user.grantedCourseIds.includes(courseId);
}

function sanitizeCourseForViewer(course: Course, hasFullAccess: boolean, includeAnswerKeys = false): Course {
  return {
    ...course,
    modules: (Array.isArray(course.modules) ? course.modules : []).map((mod) => ({
      ...mod,
      lessons: (Array.isArray(mod.lessons) ? mod.lessons : []).map((les) => {
        const unlocked = hasFullAccess || Boolean(les.isFreePreview);
        if (!unlocked) {
          return {
            id: les.id,
            title: les.title,
            type: les.type,
            durationMinutes: les.durationMinutes,
            summary: les.summary,
            contentMarkdown: [],
            isFreePreview: false,
            isLocked: true,
          };
        }
        return {
          ...les,
          classroomId: hasFullAccess ? les.classroomId : undefined,
          classroomJoinPath: hasFullAccess ? les.classroomJoinPath : undefined,
          classroomScheduledAt: hasFullAccess ? les.classroomScheduledAt : undefined,
          isLocked: false,
          quizQuestions: Array.isArray(les.quizQuestions)
            ? les.quizQuestions.map((q) =>
                includeAnswerKeys
                  ? {
                      id: q.id,
                      prompt: q.prompt,
                      options: q.options,
                      correctIndex: q.correctIndex,
                      explanation: q.explanation,
                    }
                  : {
                      id: q.id,
                      prompt: q.prompt,
                      options: q.options,
                    }
              )
            : undefined,
        };
      }),
    })),
  };
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseGhanaDateTime(dateStr: string, timeStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) {
    return null;
  }
  const dt = new Date(`${dateStr}T${timeStr}:00.000Z`);
  if (Number.isNaN(dt.getTime())) return null;
  // Ensure date did not overflow (e.g. Feb 30)
  const [y, m, d] = dateStr.split('-').map(Number);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

function formatGhanaDateTimeLabel(isoString: string, durationMinutes?: number): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  const formatted = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Accra',
  }).format(dt);
  return durationMinutes ? `${formatted} GMT (${durationMinutes} mins)` : `${formatted} GMT`;
}

function getNextDateForGhanaWeekday(dayName?: RoutineDay): { date: string; time: string } {
  const now = new Date();
  const weekdays: RoutineDay[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const ghanaNowStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Accra',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const ghanaTodayWeekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Accra',
    weekday: 'long',
  }).format(now);

  let targetDate = new Date(`${ghanaNowStr}T16:30:00.000Z`);
  if (dayName && weekdays.includes(dayName)) {
    const dayIndexMap: Record<string, number> = {
      Sunday: 0,
      Monday: 1,
      Tuesday: 2,
      Wednesday: 3,
      Thursday: 4,
      Friday: 5,
      Saturday: 6,
    };
    const currentIdx = dayIndexMap[ghanaTodayWeekday] ?? targetDate.getUTCDay();
    const targetIdx = dayIndexMap[dayName] ?? 1;
    const delta = (targetIdx - currentIdx + 7) % 7;
    targetDate = new Date(targetDate.getTime() + delta * 86_400_000);
  }
  const yyyy = targetDate.getUTCFullYear();
  const mm = String(targetDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(targetDate.getUTCDate()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: '16:30' };
}

function getAllLessonIds(course: Course): string[] {
  return course.modules.flatMap((m) => m.lessons.map((l) => l.id));
}

const isServerlessEnvironment =
  process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

function resolvePublicBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    'localhost:3000';
  return `${proto}://${host}`;
}

export function createServerlessApp(options?: { serverless?: boolean }): express.Express {
  const effectiveServerless = options?.serverless ?? isServerlessEnvironment;
  const app = express();
  app.set('trust proxy', 1);

  const authRateMap = new Map<string, number[]>();
  function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (authRateMap.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      authRateMap.set(bucketKey, recent);
      return false;
    }
    recent.push(now);
    authRateMap.set(bucketKey, recent);
    if (authRateMap.size > 2000) {
      for (const [k, list] of authRateMap.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) {
          authRateMap.delete(k);
        }
      }
    }
    return true;
  }

  function getClientIp(req: Request): string {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
    return req.ip || 'unknown';
  }

  app.use('/api/admin/ai-classroom-voice', express.json({ limit: '8mb' }));
  app.use('/api/admin/documents', express.json({ limit: '16mb' }));
  app.use('/api/classrooms', express.json({ limit: '10mb' }));
  app.use('/api/teacher-applications', express.json({ limit: '45mb' }));
  app.use('/api/teacher/ai-generate-questions', express.json({ limit: '24mb' }));
  app.use('/api/exams/upload-image', express.json({ limit: '10mb' }));
  app.use('/api/exams', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '1mb' }));

  let initialRemoteHydrationDone = false;

  // Serverless-safe remote DB hydration, no-store cache headers, & strict flush middleware for /api/*
  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const isNoStoreRoute =
        req.path.startsWith('/admin/') ||
        req.path.startsWith('/auth/') ||
        req.path === '/admissions' ||
        req.path.startsWith('/admissions/') ||
        req.path.startsWith('/payments/') ||
        req.path === '/teacher-applications' ||
        req.path.startsWith('/teacher-applications/') ||
        req.path.startsWith('/teacher/') ||
        req.path.startsWith('/documents/') ||
        req.path === '/enrollments' ||
        req.path === '/reminders' ||
        req.path === '/classrooms' ||
        req.path.startsWith('/classrooms/') ||
        req.path === '/meetings' ||
        req.path.startsWith('/meetings/') ||
        req.path === '/assignments' ||
        req.path.startsWith('/assignments/') ||
        req.path === '/routine' ||
        req.path.startsWith('/routine/') ||
        req.path === '/live-sessions' ||
        req.path.startsWith('/live-sessions/') ||
        req.path === '/courses' ||
        req.path.startsWith('/courses/') ||
        req.path === '/exam-dates' ||
        req.path.startsWith('/exam-dates/') ||
        req.path === '/exams' ||
        req.path.startsWith('/exams/') ||
        req.path === '/birthdays' ||
        req.path.startsWith('/birthdays/') ||
        req.path === '/profile/birthday';
      if (isNoStoreRoute) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }

      if (isRemoteStorageConfigured()) {
        const isSignalRelay = /^\/classrooms\/[^/]+\/signal\//.test(req.path);
        const isMutation =
          !isSignalRelay &&
          (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE');
        const isFreshReadRoute =
          !isSignalRelay &&
          (req.path === '/auth/admin-status' ||
            req.path === '/auth/admin-login' ||
            req.path === '/auth/claim-admin' ||
            req.path === '/auth/me' ||
            req.path === '/auth/invite-info' ||
            req.path === '/classrooms' ||
            req.path.startsWith('/classrooms/') ||
            req.path === '/meetings' ||
            req.path.startsWith('/meetings/') ||
            req.path.startsWith('/teacher/') ||
            req.path === '/reminders' ||
            req.path === '/enrollments' ||
            req.path === '/assignments' ||
            req.path === '/routine' ||
            req.path === '/live-sessions' ||
            req.path.startsWith('/live-sessions/') ||
            req.path === '/courses' ||
            req.path.startsWith('/courses/') ||
            req.path === '/exam-dates' ||
            req.path === '/exams' ||
            req.path.startsWith('/exams/') ||
            req.path === '/birthdays' ||
            req.path.startsWith('/birthdays/') ||
            req.path === '/profile/birthday' ||
            req.path === '/admissions' ||
            req.path === '/admissions/mine' ||
            req.path.startsWith('/payments/') ||
            req.path === '/teacher-applications' ||
            req.path.startsWith('/teacher-applications/') ||
            req.path.startsWith('/documents/') ||
            req.path.startsWith('/admin/'));
        const forceRefresh = !initialRemoteHydrationDone || isMutation || isFreshReadRoute;
        // Force fresh read on first invocation, auth/classroom/meeting/teacher/admin/submission reads, and before mutations so concurrent serverless instances stay consistent
        await hydrateDbFromRemote(forceRefresh);
        initialRemoteHydrationDone = true;

        if (isMutation) {
          const origJson = res.json.bind(res);
          res.json = ((body: unknown) => {
            flushPendingDbWritesStrict()
              .then((result) => {
                if (res.headersSent) return;
                if (!result.ok && res.statusCode < 400) {
                  console.error('[BHG-API] Blocking misleading success response because remote DB write failed:', result.error);
                  res.status(503);
                  origJson({
                    error: 'Unable to persist your submission to the production database right now. Please try again.',
                  });
                  return;
                }
                origJson(body);
              })
              .catch(() => {
                if (!res.headersSent) {
                  if (res.statusCode < 400) {
                    res.status(503);
                    origJson({
                      error: 'Unable to verify database save right now. Please try again.',
                    });
                  } else {
                    origJson(body);
                  }
                }
              });
            return res;
          }) as Response['json'];
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const storage = getStorageDiagnostics();
    res.json({
      ok: true,
      platform: 'B.H.G Education Consult LMS',
      storage: {
        backend: storage.backend,
        durable: storage.durable,
        integrityOk: storage.integrityOk,
        backupCount: storage.backupCount,
        lastSavedAt: storage.lastSavedAt,
      },
      auth: {
        sessionSecretConfiguredViaEnv: isSessionSecretConfiguredViaEnv(),
        sessionSecretSharedAcrossInstances: isSessionSecretShared(),
      },
    });
  });

  // --- Auth & Admin Setup ---
  app.get('/api/auth/admin-status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const db = getDb();
    const authMode = getActiveAdminAuthMode(db);
    const storage = getStorageDiagnostics();
    res.json({
      authMode,
      configuredViaEnv: authMode === 'env',
      claimed: authMode === 'claimed',
      claimedAt: db.adminConfig?.claimedAt || null,
      passcodeUpdatedAt: db.adminConfig?.passcodeUpdatedAt || null,
      storageDurable: storage.durable,
    });
  });

  function sanitizeAssignedSubjects(rawList: unknown, courses: Course[]): TeacherAssignedSubject[] {
    if (!Array.isArray(rawList)) return [];
    const catalog = getAllCatalogSubjects(courses);
    const catalogByKey = new Map(catalog.map((item) => [makeTeacherSubjectKey(item), item]));
    const validCourseIds = new Set(courses.map((c) => c.id));
    const validLevels: LevelTrack[] = ['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'];
    const dedup = new Map<string, TeacherAssignedSubject>();

    for (const raw of rawList.slice(0, 50)) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const subjectName = sanitizeText(obj.subjectName, 80);
      const levelRaw = sanitizeText(obj.level, 30) as LevelTrack;
      const category = sanitizeText(obj.category, 60) || 'General Subjects';
      const programme = sanitizeText(obj.programme, 60) || undefined;
      const businessOption = sanitizeText(obj.businessOption, 60) || undefined;
      const requestedCourseId = sanitizeText(obj.linkedCourseId, 80);

      if (!subjectName || !validLevels.includes(levelRaw)) continue;

      const exactKey = makeTeacherSubjectKey({
        level: levelRaw,
        category,
        programme,
        subjectName,
      });
      const matchedCatalog =
        catalogByKey.get(exactKey) ||
        catalog.find(
          (cat) => cat.level === levelRaw && cat.subjectName.toLowerCase() === subjectName.toLowerCase()
        );

      const linkedCourseId =
        (requestedCourseId && validCourseIds.has(requestedCourseId) ? requestedCourseId : '') ||
        matchedCatalog?.linkedCourseId ||
        courses.find((c) => c.level === levelRaw)?.id ||
        '';

      if (!linkedCourseId) continue;

      const entry: TeacherAssignedSubject = {
        subjectName: matchedCatalog?.subjectName || subjectName,
        level: levelRaw,
        category: matchedCatalog?.category || category,
        programme: programme || matchedCatalog?.programme,
        businessOption: businessOption || matchedCatalog?.businessOption,
        linkedCourseId,
      };
      dedup.set(makeTeacherSubjectKey(entry), entry);
    }

    return Array.from(dedup.values());
  }

  function enrichPublicUser(user: ReturnType<typeof getDb>['users'][number], courses: Course[]): PublicUser {
    const pub = toPublicUser(user);
    if (pub.role === 'instructor') {
      const resolved = resolveTeacherAssignedSubjects(pub, courses);
      pub.assignedSubjects = resolved;
    } else if (pub.role === 'student') {
      const db = getDb();
      const activation = computeStudentActivationState(db, user);
      pub.packageStatus = activation.packageStatus;
      pub.activationStage = activation.stage;
      pub.activationStageLabel = activation.label;
      pub.activationStepNumber = activation.stepNumber;
      pub.isAccountActive = activation.isAccountActive;
      pub.isPaymentVerified = activation.isPaymentVerified;
      if (!activation.isAccountActive) {
        pub.grantedCourseIds = [];
      }
    }
    return pub;
  }

  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawSession = extractRawSession(req);
    if (!rawSession) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const db = getDb();
    if (rawSession.role === 'admin' || rawSession.userId === 'admin-root') {
      if (!isAuthorizedAdminSession(db, rawSession)) {
        clearSessionCookie(req, res);
        res.status(401).json({ error: 'Administrator session is no longer valid. Please sign in again.' });
        return;
      }
      const adminAuthTag = computeActiveAdminAuthTag(db);
      if (!adminAuthTag) {
        clearSessionCookie(req, res);
        res.status(401).json({ error: 'Administrator credentials are not configured.' });
        return;
      }
      const adminUser: PublicUser = {
        id: 'admin-root',
        name: db.adminConfig?.claimedName || 'B.H.G Administrator',
        email: db.adminConfig?.claimedEmail || 'bhgeduconsult7@gmail.com',
        role: 'admin',
        gradeLevel: 'Administration',
        grantedCourseIds: [],
        subjectAccess: {},
        createdAt: db.adminConfig?.claimedAt || '2026-01-01T00:00:00.000Z',
      };
      const refreshedToken = signSessionToken(adminUser, { adminAuthTag });
      setSessionCookie(req, res, refreshedToken);
      res.json({ user: adminUser, token: refreshedToken });
      return;
    }
    const user = db.users.find((u) => u.id === rawSession.userId);
    if (!user || user.role === 'admin') {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session user not found' });
      return;
    }
    if (user.role === 'student' && user.isSuspended) {
      clearSessionCookie(req, res);
      res.status(403).json({
        error: user.suspensionReason || 'Your student account is currently suspended. Please contact B.H.G Administration.',
      });
      return;
    }
    const pub = enrichPublicUser(user, db.courses);
    const refreshedToken = signSessionToken(pub);
    setSessionCookie(req, res, refreshedToken);
    res.json({ user: pub, token: refreshedToken });
  });

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/register', (req, res) => {
    if (!checkRateLimit(`register:${getClientIp(req)}`, 15, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many registration attempts. Please wait a few minutes and try again.' });
      return;
    }
    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 40) || 'JHS 3 / BECE';
    const shsProgrammeRaw = sanitizeText(req.body?.shsProgramme, 30);
    const shsProgramme: ShsProgramme | undefined =
      SHS_PROGRAMMES.includes(shsProgrammeRaw as ShsProgramme) ? (shsProgrammeRaw as ShsProgramme) : undefined;
    const subjectSpecialization = sanitizeText(req.body?.subjectSpecialization, 200);
    const requestedRole: UserRole = req.body?.role === 'instructor' ? 'instructor' : 'student';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({ error: 'Password must be between 6 and 100 characters.' });
      return;
    }

    const db = getDb();
    if (
      db.users.some((u) => u.email.toLowerCase() === email) ||
      (db.adminConfig?.claimedEmail && db.adminConfig.claimedEmail.toLowerCase() === email)
    ) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const sanitizedSubjects =
      requestedRole === 'instructor' ? sanitizeAssignedSubjects(req.body?.assignedSubjects, db.courses) : [];
    const derivedSpec =
      requestedRole === 'instructor'
        ? subjectSpecialization ||
          (sanitizedSubjects.length > 0
            ? Array.from(new Set(sanitizedSubjects.map((s) => s.subjectName))).join(', ').slice(0, 200)
            : 'General Studies')
        : undefined;

    const resolvedTrack = resolveUserTrack(gradeLevel);
    const { hash, salt } = hashPassword(password);
    const nowIso = new Date().toISOString();
    const newUserId = `usr_${crypto.randomUUID()}`;
    const applicationId = requestedRole === 'instructor' ? `tapp_${crypto.randomUUID()}` : undefined;
    const studentPhone = sanitizeText(req.body?.phone, 40) || undefined;
    const parentContact = sanitizeText(req.body?.parentContact, 100) || undefined;
    const parsedDob = parseDateOfBirthInput(req.body?.dateOfBirth);
    if (parsedDob.error) {
      res.status(400).json({ error: parsedDob.error });
      return;
    }
    const birthdayVisibility =
      typeof req.body?.birthdayVisibility === 'boolean' ? req.body.birthdayVisibility : true;
    const studentCode =
      requestedRole === 'student'
        ? `BHG-STU-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`
        : undefined;

    const requestedPackageId = sanitizeText(req.body?.tuitionPackageId, 50);
    const matchedPackage = requestedRole === 'student' && requestedPackageId ? getPackageById(requestedPackageId) : undefined;
    const requestedStudentSubjects =
      requestedRole === 'student' && Array.isArray(req.body?.selectedSubjects)
        ? Array.from(
            new Set(
              (req.body.selectedSubjects as unknown[])
                .map((s) => sanitizeText(s, 100))
                .filter(Boolean)
            )
          ).slice(0, 15)
        : undefined;

    const newUser = {
      id: newUserId,
      studentCode,
      name,
      email,
      role: requestedRole,
      gradeLevel: requestedRole === 'instructor' ? 'Faculty Tutor' : gradeLevel,
      academicCategory: requestedRole === 'student' ? resolvedTrack : undefined,
      shsProgramme:
        requestedRole === 'student' && resolvedTrack === 'SHS / WASSCE' ? shsProgramme || 'Science' : undefined,
      subjectSpecialization: derivedSpec,
      assignedSubjects: requestedRole === 'instructor' && sanitizedSubjects.length > 0 ? sanitizedSubjects : undefined,
      selectedSubjects:
        requestedRole === 'student' && requestedStudentSubjects && requestedStudentSubjects.length > 0
          ? requestedStudentSubjects
          : undefined,
      tuitionPackageId: matchedPackage?.id,
      tuitionPackageName: matchedPackage?.name,
      teacherStatus: requestedRole === 'instructor' ? ('Pending Verification' as TeacherVerificationStatus) : undefined,
      admissionStatus: requestedRole === 'student' ? ('pending_review' as const) : undefined,
      packageStatus: requestedRole === 'student' ? ('not_registered' as const) : undefined,
      registrationSource: requestedRole === 'instructor' ? ('teacher_application' as const) : ('public_signup' as const),
      invitationStatus: 'activated' as const,
      phone: studentPhone,
      parentContact,
      dateOfBirth: parsedDob.value,
      birthdayVisibility,
      isSuspended: false,
      teacherApplicationId: applicationId,
      grantedCourseIds: [],
      subjectAccess: {},
      passwordHash: hash,
      salt,
      createdAt: nowIso,
    };
    db.users.push(newUser);

    if (requestedRole === 'instructor' && applicationId) {
      const levels = Array.from(new Set(sanitizedSubjects.map((s) => s.level)));
      db.teacherApplications.unshift({
        id: applicationId,
        referenceCode: `BHG-TCH-${crypto.randomInt(1000, 9999)}`,
        userId: newUserId,
        fullName: name,
        email,
        phone: studentPhone || 'Not provided yet',
        dateOfBirth: parsedDob.value,
        location: sanitizeText(req.body?.location, 120) || 'Ghana',
        schoolOrInstitution: sanitizeText(req.body?.schoolOrInstitution, 140) || 'Not specified yet',
        educationalLevels: levels.length > 0 ? levels : ['JHS / BECE'],
        subjectsTaught: sanitizedSubjects,
        yearsExperience: Math.max(0, Math.min(60, Number(req.body?.yearsExperience) || 0)),
        experienceSummary: sanitizeText(req.body?.experienceSummary, 1000) || 'Registered via quick portal.',
        qualifications: sanitizeText(req.body?.qualifications, 300) || 'Pending document submission',
        documents: [],
        status: 'Pending Verification',
        documentsVerified: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      pushAdminNotification(db, {
        type: 'teacher_applied',
        title: 'New Teacher Registration Submitted',
        message: `${name} (${email}) registered for faculty verification (${derivedSpec || 'General Studies'}).`,
        targetType: 'teacher',
        targetId: applicationId,
        applicantName: name,
        applicantEmail: email,
      });
    } else {
      pushAdminNotification(db, {
        type: 'student_registered',
        title: 'New Student Registered',
        message: `${name} (${email}) created a B.H.G Student account for ${gradeLevel}.`,
        targetType: 'student',
        targetId: newUserId,
        applicantName: name,
        applicantEmail: email,
      });
    }

    saveDb(db);

    const pub = enrichPublicUser(newUser, db.courses);
    const token = signSessionToken(pub);
    setSessionCookie(req, res, token);
    res.status(201).json({ token, user: pub });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const expectedRole = sanitizeText(req.body?.expectedRole, 20);

    if (!checkRateLimit(`login:${getClientIp(req)}:${email}`, 20, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes and try again.' });
      return;
    }

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    // Explicitly prevent any legacy/duplicate role==='admin' entry in db.users from authenticating via /api/auth/login
    if (user?.role === 'admin') {
      res.status(403).json({
        error: 'Administrator accounts must sign in through the Administration Console using the single authorized passcode.',
      });
      return;
    }
    if (user?.requiresPasswordSetup) {
      res.status(403).json({
        error:
          'Your account was created by B.H.G Administration and needs password setup first. Open your invitation link or click Forgot Password and enter your 6-digit activation code.',
      });
      return;
    }
    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.role === 'student' && user.isSuspended) {
      res.status(403).json({
        error: user.suspensionReason || 'Your student account is currently suspended. Please contact B.H.G Administration.',
      });
      return;
    }

    if (expectedRole === 'student' && user.role !== 'student') {
      res.status(403).json({ error: 'This account belongs to a Teacher. Please use the Teacher Login section.' });
      return;
    }
    if (expectedRole === 'instructor' && user.role !== 'instructor') {
      res.status(403).json({ error: 'This account is registered as a Student. Please use the Student Login section.' });
      return;
    }

    const pub = enrichPublicUser(user, db.courses);
    const token = signSessionToken(pub);
    setSessionCookie(req, res, token);
    res.json({ token, user: pub });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (!checkRateLimit(`claim-admin:${getClientIp(req)}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many setup attempts. Please wait 15 minutes and try again.' });
      return;
    }
    const envPasscode = getConfiguredEnvAdminPasscode();
    if (envPasscode.length > 0) {
      res.status(403).json({ error: 'Administrator passcode is already configured via server environment.' });
      return;
    }
    if (!isRemoteHydrationHealthy()) {
      res.status(503).json({
        error: 'Unable to verify administrator initialization state against the primary database right now. Please try again.',
      });
      return;
    }
    const db = getDb();
    if (db.adminConfig?.claimedHash && db.adminConfig?.claimedSalt) {
      res.status(409).json({ error: 'Administrator account has already been claimed. Please sign in.' });
      return;
    }

    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter the administrator full name (at least 2 characters).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid administrator email address.' });
      return;
    }
    if (passcode.trim().length < 8 || passcode.length > 100) {
      res.status(400).json({ error: 'Administrator passcode must be between 8 and 100 characters.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const { hash, salt } = hashPassword(passcode);
    db.adminConfig = {
      claimedHash: hash,
      claimedSalt: salt,
      claimedEmail: email,
      claimedName: name,
      claimedAt: nowIso,
      passcodeUpdatedAt: nowIso,
      credentialVersion: 1,
      authSource: 'claimed',
    };
    recordAdminAuditLog(db, {
      adminUserId: 'admin-root',
      adminName: name,
      action: 'admin_claimed',
      targetType: 'system',
      targetId: 'admin-root',
      targetLabel: name,
      details: `Primary administrator access claimed for ${email}.`,
    });
    saveDb(db);

    const adminUser: PublicUser = {
      id: 'admin-root',
      name,
      email,
      role: 'admin',
      gradeLevel: 'Administration',
      grantedCourseIds: [],
      subjectAccess: {},
      createdAt: nowIso,
    };
    const adminAuthTag = computeActiveAdminAuthTag(db)!;
    const token = signSessionToken(adminUser, { adminAuthTag });
    setSessionCookie(req, res, token);
    res.status(201).json({ token, user: adminUser });
  });

  app.post('/api/auth/admin-login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (!checkRateLimit(`admin-login:${getClientIp(req)}`, 12, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many administrator sign-in attempts. Please wait 15 minutes and try again.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!passcode) {
      res.status(400).json({ error: 'Administrator passcode is required.' });
      return;
    }

    const db = getDb();
    const envPasscode = getConfiguredEnvAdminPasscode();
    let valid = false;

    if (envPasscode.length > 0) {
      // Single-source enforcement: when ADMIN_PASSCODE env var is set, ONLY it is accepted (salted scrypt + constant-time).
      valid = verifyEnvAdminPasscode(passcode);
    } else {
      // Never verify against a stale local fallback if Upstash Redis is configured and failed to hydrate.
      if (!isRemoteHydrationHealthy()) {
        res.status(503).json({
          error: 'Unable to verify administrator credentials against the primary database right now. Please try again.',
        });
        return;
      }
      if (db.adminConfig?.claimedHash && db.adminConfig?.claimedSalt) {
        valid = verifyPassword(passcode, db.adminConfig.claimedHash, db.adminConfig.claimedSalt);
      } else {
        res.status(400).json({
          error: 'Administrator access has not been claimed yet. Complete initial administrator setup to continue.',
          code: 'ADMIN_NOT_CLAIMED',
        });
        return;
      }
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect administrator passcode.' });
      return;
    }

    // If env passcode mode is active and a dormant DB hash still exists from an earlier setup, purge it permanently.
    if (envPasscode.length > 0 && purgeLegacyClaimedHashIfEnvActive(db)) {
      saveDb(db);
    }

    const adminUser: PublicUser = {
      id: 'admin-root',
      name: db.adminConfig?.claimedName || 'B.H.G Administrator',
      email: db.adminConfig?.claimedEmail || 'bhgeduconsult7@gmail.com',
      role: 'admin',
      gradeLevel: 'Administration',
      grantedCourseIds: [],
      subjectAccess: {},
      createdAt: db.adminConfig?.claimedAt || '2026-01-01T00:00:00.000Z',
    };
    const adminAuthTag = computeActiveAdminAuthTag(db)!;
    const token = signSessionToken(adminUser, { adminAuthTag });
    setSessionCookie(req, res, token);
    res.json({ token, user: adminUser });
  });

  app.get('/api/admin/security-status', requireAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const db = getDb();
    const authMode = getActiveAdminAuthMode(db);
    const duplicateAdminUsersCount = db.users.filter((u) => u.role === 'admin').length;
    res.json({
      authMode,
      activeCredentialSource:
        authMode === 'env'
          ? 'Server Environment Variable (ADMIN_PASSCODE)'
          : 'Primary Database Credential (Salted Scrypt Hash)',
      claimedName: db.adminConfig?.claimedName || 'B.H.G Administrator',
      claimedEmail: db.adminConfig?.claimedEmail || 'bhgeduconsult7@gmail.com',
      claimedAt: db.adminConfig?.claimedAt || null,
      passcodeUpdatedAt: db.adminConfig?.passcodeUpdatedAt || db.adminConfig?.claimedAt || null,
      credentialVersion: Math.max(1, Number(db.adminConfig?.credentialVersion) || 1),
      canChangePasscodeInConsole: authMode === 'claimed',
      duplicateAdminUsersCount,
      legacyHashPurgedAt: db.adminConfig?.legacyHashPurgedAt || null,
      sessionSecretConfiguredViaEnv: isSessionSecretConfiguredViaEnv(),
      sessionSecretSharedAcrossInstances: isSessionSecretShared(),
    });
  });

  app.post('/api/admin/change-passcode', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (!checkRateLimit(`admin-change-passcode:${getClientIp(req)}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many passcode change attempts. Please wait 15 minutes and try again.' });
      return;
    }

    if (getConfiguredEnvAdminPasscode().length > 0) {
      res.status(409).json({
        error:
          'Administrator authentication is managed exclusively by the ADMIN_PASSCODE server environment variable. Update ADMIN_PASSCODE in your hosting environment settings and redeploy to change the passcode.',
      });
      return;
    }

    if (!isRemoteHydrationHealthy()) {
      res.status(503).json({
        error: 'Unable to update administrator credentials in the primary database right now. Please try again.',
      });
      return;
    }

    const currentPasscode = typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode : '';
    const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode : '';

    if (!currentPasscode) {
      res.status(400).json({ error: 'Current administrator passcode is required.' });
      return;
    }
    if (newPasscode.trim().length < 8 || newPasscode.length > 100) {
      res.status(400).json({ error: 'New administrator passcode must be between 8 and 100 characters.' });
      return;
    }

    const db = getDb();
    if (!db.adminConfig?.claimedHash || !db.adminConfig?.claimedSalt) {
      res.status(400).json({ error: 'Administrator credential has not been claimed yet.' });
      return;
    }

    if (!verifyPassword(currentPasscode, db.adminConfig.claimedHash, db.adminConfig.claimedSalt)) {
      res.status(400).json({
        error: 'Current administrator passcode is incorrect.',
        code: 'INVALID_CURRENT_PASSCODE',
      });
      return;
    }

    if (verifyPassword(newPasscode, db.adminConfig.claimedHash, db.adminConfig.claimedSalt)) {
      res.status(400).json({ error: 'New administrator passcode must be different from your current passcode.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const { hash, salt } = hashPassword(newPasscode);
    const nextVersion = Math.max(1, Number(db.adminConfig.credentialVersion) || 1) + 1;
    db.adminConfig = {
      ...db.adminConfig,
      claimedHash: hash,
      claimedSalt: salt,
      passcodeUpdatedAt: nowIso,
      credentialVersion: nextVersion,
      authSource: 'claimed',
    };

    recordAdminAuditLog(db, {
      adminUserId: 'admin-root',
      adminName: db.adminConfig.claimedName || 'B.H.G Administrator',
      action: 'admin_passcode_changed',
      targetType: 'system',
      targetId: 'admin-root',
      targetLabel: 'Administrator Passcode',
      details: `Administrator passcode rotated to credential version v${nextVersion}. Previous passcode and prior sessions were immediately invalidated.`,
    });
    saveDb(db);

    const adminUser: PublicUser = {
      id: 'admin-root',
      name: db.adminConfig.claimedName || 'B.H.G Administrator',
      email: db.adminConfig.claimedEmail || 'bhgeduconsult7@gmail.com',
      role: 'admin',
      gradeLevel: 'Administration',
      grantedCourseIds: [],
      subjectAccess: {},
      createdAt: db.adminConfig.claimedAt || '2026-01-01T00:00:00.000Z',
    };
    const nextAuthTag = computeActiveAdminAuthTag(db)!;
    const newToken = signSessionToken(adminUser, { adminAuthTag: nextAuthTag });
    setSessionCookie(req, res, newToken);

    res.json({
      ok: true,
      token: newToken,
      user: adminUser,
      passcodeUpdatedAt: nowIso,
      credentialVersion: nextVersion,
      message: 'Administrator passcode updated. Your previous passcode and all older administrator sessions have been invalidated.',
    });
  });

  // --- Password Recovery (Students & Teachers) ---
  const forgotPasswordRateWindowMs = 15 * 60 * 1000;
  const forgotPasswordMaxAttempts = 5;
  const forgotPasswordRateMap = new Map<string, number[]>();

  function hashRecoverySecret(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex');
  }

  function resolveAppBaseUrl(req: Request): string {
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
      return envUrl;
    }
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : req.protocol || 'https';
    const hostHeader = req.headers['x-forwarded-host'];
    const host =
      (typeof hostHeader === 'string' ? hostHeader.split(',')[0].trim() : '') ||
      req.get('host') ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
      process.env.VERCEL_URL?.trim() ||
      'localhost:3000';
    return `${proto}://${host}`;
  }

  function toPublicPasswordReset(rec: StoredPasswordResetRecord): PublicPasswordResetRequest {
    const isExpired = !rec.used && Date.now() > new Date(rec.expiresAt).getTime();
    let status: PublicPasswordResetRequest['status'];
    if (rec.used) {
      status = 'used';
    } else if (isExpired) {
      status = 'expired';
    } else if (rec.deliveryMode === 'email') {
      status = 'email_sent';
    } else if (rec.codeHash) {
      status = 'code_issued';
    } else {
      status = 'awaiting_admin_code';
    }
    return {
      id: rec.id,
      userId: rec.userId,
      userName: rec.userName,
      email: rec.email,
      role: rec.role,
      deliveryMode: rec.deliveryMode,
      status,
      expiresAt: rec.expiresAt,
      createdAt: rec.createdAt,
      issuedByName: rec.issuedByName,
    };
  }

  app.post('/api/auth/forgot-password', async (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const nowMs = Date.now();
    const recentTimestamps = (forgotPasswordRateMap.get(email) || []).filter(
      (ts) => nowMs - ts < forgotPasswordRateWindowMs
    );
    if (recentTimestamps.length >= forgotPasswordMaxAttempts) {
      forgotPasswordRateMap.set(email, recentTimestamps);
      res.status(429).json({
        error: 'Too many password recovery requests for this email. Please wait 15 minutes and try again.',
      });
      return;
    }
    recentTimestamps.push(nowMs);
    forgotPasswordRateMap.set(email, recentTimestamps);

    const emailConfigured = isEmailDeliveryConfigured();
    const deliveryMode: 'email' | 'admin_assist' = emailConfigured ? 'email' : 'admin_assist';
    const uniformMessage = emailConfigured
      ? 'If an active Student or Teacher account matches that email address, a 6-digit recovery code and reset link have been sent to your email (valid for 15 minutes).'
      : 'Recovery request received. If an active Student or Teacher account matches that email address, B.H.G Administration can provide your 15-minute one-time recovery code.';

    const db = getDb();
    const user = db.users.find(
      (u) => u.email === email && (u.role === 'student' || u.role === 'instructor')
    );

    if (user) {
      for (const existing of db.passwordResets) {
        if (existing.userId === user.id && !existing.used) {
          existing.used = true;
        }
      }

      const nowIso = new Date(nowMs).toISOString();
      if (emailConfigured) {
        const rawCode = String(crypto.randomInt(100000, 1000000));
        const rawToken = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(nowMs + 15 * 60 * 1000).toISOString();
        const record: StoredPasswordResetRecord = {
          id: `pwr_${crypto.randomUUID()}`,
          userId: user.id,
          userName: user.name,
          email: user.email,
          role: user.role === 'instructor' ? 'instructor' : 'student',
          deliveryMode: 'email',
          tokenHash: hashRecoverySecret(rawToken),
          codeHash: hashRecoverySecret(rawCode),
          expiresAt,
          attempts: 0,
          used: false,
          createdAt: nowIso,
        };
        db.passwordResets.unshift(record);
        saveDb(db);

        const tabName = user.role === 'instructor' ? 'teacher' : 'student';
        const resetUrl = `${resolveAppBaseUrl(req)}/login?tab=${tabName}&resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
        const sendResult = await sendPasswordResetEmail({
          toEmail: user.email,
          recipientName: user.name,
          roleLabel: user.role === 'instructor' ? 'Teacher' : 'Student',
          code: rawCode,
          resetUrl,
        });
        if (!sendResult.delivered) {
          console.error('[password-reset-mailer]', sendResult.error || 'Unknown email failure');
        }
      } else {
        const expiresAt = new Date(nowMs + 30 * 60 * 1000).toISOString();
        const record: StoredPasswordResetRecord = {
          id: `pwr_${crypto.randomUUID()}`,
          userId: user.id,
          userName: user.name,
          email: user.email,
          role: user.role === 'instructor' ? 'instructor' : 'student',
          deliveryMode: 'admin_assist',
          expiresAt,
          attempts: 0,
          used: false,
          createdAt: nowIso,
        };
        db.passwordResets.unshift(record);
        saveDb(db);
      }
    }

    res.json({
      ok: true,
      deliveryMode,
      message: uniformMessage,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const code = sanitizeText(req.body?.code, 16).replace(/\s+/g, '');
    const token = sanitizeText(req.body?.token, 160);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!checkRateLimit(`reset-pw:${getClientIp(req)}:${email || 'unknown'}`, 15, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many password reset attempts. Please wait 15 minutes and try again.' });
      return;
    }

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!code && !token) {
      res.status(400).json({ error: 'Enter your 6-digit recovery code or use your email reset link.' });
      return;
    }
    if (code && !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Recovery code must be a 6-digit number.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 100) {
      res.status(400).json({ error: 'New password must be between 6 and 100 characters.' });
      return;
    }

    const db = getDb();
    const user = db.users.find(
      (u) => u.email === email && (u.role === 'student' || u.role === 'instructor')
    );
    const nowMs = Date.now();
    const record = user
      ? db.passwordResets.find(
          (r) =>
            r.userId === user.id &&
            !r.used &&
            new Date(r.expiresAt).getTime() > nowMs &&
            Boolean(r.codeHash || r.tokenHash)
        )
      : undefined;

    if (!user || !record) {
      res.status(400).json({
        error: 'Invalid or expired recovery code. Please request a new password reset.',
      });
      return;
    }

    if (record.attempts >= 5) {
      record.used = true;
      saveDb(db);
      res.status(429).json({
        error: 'Too many incorrect recovery attempts. Please request a new recovery code.',
      });
      return;
    }

    let matched = false;
    if (token && record.tokenHash) {
      matched = safeCompareStrings(hashRecoverySecret(token), record.tokenHash);
    } else if (code && record.codeHash) {
      matched = safeCompareStrings(hashRecoverySecret(code), record.codeHash);
    }

    if (!matched) {
      record.attempts += 1;
      if (record.attempts >= 5) {
        record.used = true;
      }
      saveDb(db);
      res.status(400).json({
        error:
          record.attempts >= 5
            ? 'Maximum attempts reached for this code. Please request a new recovery code.'
            : 'Invalid recovery code or link. Please check and try again.',
      });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.salt = salt;
    const wasInvite = Boolean(user.requiresPasswordSetup || record.purpose === 'student_invite');
    if (wasInvite) {
      user.requiresPasswordSetup = false;
      user.invitationStatus = 'activated';
      user.activatedAt = new Date().toISOString();
    }

    for (const r of db.passwordResets) {
      if (r.userId === user.id && !r.used) {
        r.used = true;
      }
    }
    saveDb(db);

    res.json({
      ok: true,
      role: user.role === 'instructor' ? 'instructor' : 'student',
      message: wasInvite
        ? 'Your B.H.G student account is now activated. Sign in with your email and new password.'
        : 'Your password has been reset successfully. You can now sign in with your new password.',
    });
  });

  // --- Courses & Curriculum ---
  app.get('/api/courses', (req, res) => {
    const db = getDb();
    const session = extractBearer(req);
    const isStaff = isVerifiedStaffSession(db, session);
    const studentTrack = getStudentTrackForSession(db, session);
    const level = sanitizeText(req.query.level, 40);
    const category = sanitizeText(req.query.category, 20);
    const programme = sanitizeText(req.query.programme, 30);
    const q = sanitizeText(req.query.q, 80).toLowerCase();

    let list = db.courses;
    if (studentTrack) {
      // Strict student track lock: students can ONLY view subjects for their registered track
      list = list.filter((c) => c.level === studentTrack);
    } else if (level && level !== 'All') {
      list = list.filter((c) => c.level === level);
    }

    if (category === 'core' || category === 'elective') {
      list = list.filter((c) => getCourseCategory(c) === category);
    }
    if (programme && programme !== 'All') {
      list = list.filter((c) => !c.shsProgramme || c.shsProgramme === programme);
    }
    if (q) {
      list = list.filter(
        (c) =>
          (c.title || '').toLowerCase().includes(q) ||
          (c.subject || '').toLowerCase().includes(q) ||
          (c.subtitle || '').toLowerCase().includes(q)
      );
    }

    res.json({
      courses: list.map((c) => sanitizeCourseForViewer(c, hasCourseAccess(db, session, c.id), isStaff)),
    });
  });

  app.get('/api/courses/:courseId', (req, res) => {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const session = extractBearer(req);
    const studentTrack = getStudentTrackForSession(db, session);
    if (studentTrack && course.level !== studentTrack) {
      res.status(403).json({
        error: `Track restricted: Your student account is registered for ${studentTrack}. You cannot access ${course.level} subjects.`,
      });
      return;
    }
    const isStaff = isVerifiedStaffSession(db, session);
    const allowed = hasCourseAccess(db, session, course.id);
    res.json({ course: sanitizeCourseForViewer(course, allowed, isStaff) });
  });

  app.post('/api/courses', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const title = sanitizeText(req.body?.title, 120);
    const subtitle = sanitizeText(req.body?.subtitle, 280);
    const subject = sanitizeText(req.body?.subject, 60);
    const levelRaw = sanitizeText(req.body?.level, 40);
    const level: LevelTrack =
      levelRaw === 'Upper Primary' || levelRaw === 'SHS / WASSCE' ? levelRaw : 'JHS / BECE';
    const categoryRaw = sanitizeText(req.body?.category, 20);
    const category: CourseCategory = categoryRaw === 'elective' ? 'elective' : 'core';
    const shsProgRaw = sanitizeText(req.body?.shsProgramme, 30);
    const shsProgramme: ShsProgramme | undefined =
      level === 'SHS / WASSCE' && category === 'elective' && SHS_PROGRAMMES.includes(shsProgRaw as ShsProgramme)
        ? (shsProgRaw as ShsProgramme)
        : undefined;
    const subjectName = sanitizeText(req.body?.subjectName, 60) || subject;
    const defaultClassForLevel =
      level === 'Upper Primary'
        ? 'Basic 4 – Basic 6'
        : level === 'JHS / BECE'
          ? 'JHS 1 – JHS 3'
          : 'SHS 1 – SHS 3';
    const courseClass = sanitizeText(req.body?.class, 60) || defaultClassForLevel;
    const courseProgramme =
      sanitizeText(req.body?.programme, 60) ||
      (level === 'SHS / WASSCE'
        ? category === 'core'
          ? 'WASSCE Core Subjects'
          : shsProgramme === 'Science'
            ? 'General Science Programme'
            : `${shsProgramme || 'General Arts'} Programme`
        : level === 'JHS / BECE'
          ? category === 'core'
            ? 'JHS Core Subjects'
            : 'JHS Other Subjects'
          : 'Upper Primary Subjects');
    const instructorName = sanitizeText(req.body?.instructorName, 80) || req.authUser!.name;
    const instructorCredential =
      sanitizeText(req.body?.instructorCredential, 140) || 'B.H.G Certified Faculty Tutor';
    const durationWeeks = Math.max(1, Math.min(52, Number(req.body?.durationWeeks) || 8));
    const coverKeyRaw = sanitizeText(req.body?.coverKey, 20);
    const coverKey: Course['coverKey'] =
      coverKeyRaw === 'science' ||
      coverKeyRaw === 'campus' ||
      coverKeyRaw === 'virtual' ||
      coverKeyRaw === 'english' ||
      coverKeyRaw === 'computing'
        ? coverKeyRaw
        : 'math';

    if (title.length < 3 || subject.length < 2) {
      res.status(400).json({ error: 'Course title and subject are required.' });
      return;
    }

    const dbCheck = getDb();
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = dbCheck.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, dbCheck.courses) : null;
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: '', subjectName: subject, level },
          dbCheck.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only create courses for subjects and levels assigned to your verified teacher profile.',
        });
        return;
      }
    }

    const slugBase = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const id = `${slugBase || 'course'}-${crypto.randomBytes(2).toString('hex')}`;

    const initialLessonTitle = sanitizeText(req.body?.initialLessonTitle, 120) || '1.1 Course Orientation & Core Concepts';
    const initialLessonSummary =
      sanitizeText(req.body?.initialLessonSummary, 240) ||
      'Introduction to key syllabus objectives, study expectations, and worked examples.';
    const initialLessonContent =
      sanitizeText(req.body?.initialLessonContent, 4000) ||
      'Welcome to this B.H.G Education Consult course. Read through the core principles carefully and use the study notes panel to track your questions.';

    const newCourse: Course = {
      id,
      title,
      subtitle: subtitle || `Structured ${level} curriculum mastery in ${subject}.`,
      subject,
      subjectName,
      level,
      class: courseClass,
      category,
      programme: courseProgramme,
      shsProgramme,
      instructorName,
      instructorCredential,
      durationWeeks,
      coverKey,
      outcomes: [
        `Master essential ${subject} concepts aligned to the ${level} syllabus`,
        'Apply structured worked examples to timed exam-style problems',
      ],
      modules: [
        {
          id: `${id}-mod-1`,
          title: 'Module 1: Core Foundations',
          description: `Foundational lessons and guided practice in ${subject}.`,
          lessons: [
            {
              id: `${id}-les-1`,
              title: initialLessonTitle,
              type: 'video_lesson',
              durationMinutes: 25,
              isFreePreview: true,
              summary: initialLessonSummary,
              contentMarkdown: initialLessonContent.split('\n').filter(Boolean),
            },
          ],
        },
      ],
      createdAt: new Date().toISOString(),
    };

    const db = getDb();
    db.courses.unshift(newCourse);
    saveDb(db);
    res.status(201).json({ course: newCourse });
  });

  app.post('/api/courses/:courseId/modules/:moduleId/lessons', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: course.id, subjectName: course.subjectName || course.subject, level: course.level },
          db.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only publish lessons for courses and subjects assigned to your verified teacher profile.',
        });
        return;
      }
    }
    const mod = course.modules.find((m) => m.id === req.params.moduleId);
    if (!mod) {
      res.status(404).json({ error: 'Module not found.' });
      return;
    }

    const title = sanitizeText(req.body?.title, 120);
    const typeRaw = sanitizeText(req.body?.type, 20);
    const type: Lesson['type'] =
      typeRaw === 'reading' || typeRaw === 'quiz' || typeRaw === 'assignment' ? typeRaw : 'video_lesson';
    const summary = sanitizeText(req.body?.summary, 280);
    const bodyText = sanitizeText(req.body?.content, 5000);
    const durationMinutes = Math.max(5, Math.min(180, Number(req.body?.durationMinutes) || 20));

    if (title.length < 3) {
      res.status(400).json({ error: 'Lesson title is required.' });
      return;
    }

    const newLesson: Lesson = {
      id: `les_${crypto.randomBytes(4).toString('hex')}`,
      title,
      type,
      durationMinutes,
      summary: summary || 'Guided lesson and practice.',
      contentMarkdown: bodyText ? bodyText.split('\n').filter(Boolean) : ['Review the lesson notes carefully.'],
      assignmentPrompt: type === 'assignment' ? sanitizeText(req.body?.assignmentPrompt, 1000) || bodyText : undefined,
      quizQuestions:
        type === 'quiz' && Array.isArray(req.body?.quizQuestions)
          ? req.body.quizQuestions.slice(0, 25).map((q: Record<string, unknown>, idx: number) => ({
              id: `q_${crypto.randomBytes(3).toString('hex')}_${idx}`,
              prompt: sanitizeText(q.prompt, 400),
              options: Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => sanitizeText(o, 200)) : [],
              correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
              explanation: sanitizeText(q.explanation, 400) || 'Verified by B.H.G Faculty.',
            }))
          : undefined,
    };

    mod.lessons.push(newLesson);
    saveDb(db);
    res.status(201).json({ lesson: newLesson, course });
  });

  // --- Enrollments & Progress ---
  app.get('/api/enrollments', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const list = db.enrollments.filter((e) => e.userId === req.authUser!.userId);
    res.json({ enrollments: list });
  });

  app.post('/api/enrollments', requireAuth, (req: AuthenticatedRequest, res) => {
    const courseId = sanitizeText(req.body?.courseId, 80);
    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }

    if (!hasCourseAccess(db, req.authUser!, courseId)) {
      const student = db.users.find((u) => u.id === req.authUser!.userId && u.role === 'student');
      const activation = student ? computeStudentActivationState(db, student) : null;
      res.status(403).json({
        error:
          activation && !activation.isAccountActive
            ? activation.blockingReason ||
              'Your account is not yet active. Approval, payment verification, and subject allocation are required.'
            : 'Access restricted to subjects allocated to your active student account.',
      });
      return;
    }

    const existing = db.enrollments.find((e) => e.userId === req.authUser!.userId && e.courseId === courseId);
    if (existing) {
      res.json({ enrollment: existing });
      return;
    }

    const enrollment: Enrollment = {
      id: `enr_${crypto.randomUUID()}`,
      userId: req.authUser!.userId,
      courseId,
      enrolledAt: new Date().toISOString(),
      completedLessonIds: [],
      quizScores: {},
      notesByLesson: {},
    };
    db.enrollments.push(enrollment);
    saveDb(db);
    res.status(201).json({ enrollment });
  });

  app.post('/api/enrollments/:courseId/complete-lesson', requireAuth, (req: AuthenticatedRequest, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = sanitizeText(req.body?.lessonId, 80);
    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (!hasCourseAccess(db, req.authUser!, courseId)) {
      res.status(403).json({ error: 'Monthly tuition package access required to track course progress.' });
      return;
    }

    const allIds = getAllLessonIds(course);
    if (!allIds.includes(lessonId)) {
      res.status(400).json({ error: 'Lesson does not belong to this course.' });
      return;
    }

    let enrollment = db.enrollments.find((e) => e.userId === req.authUser!.userId && e.courseId === courseId);
    if (!enrollment) {
      enrollment = {
        id: `enr_${crypto.randomUUID()}`,
        userId: req.authUser!.userId,
        courseId,
        enrolledAt: new Date().toISOString(),
        completedLessonIds: [],
        quizScores: {},
        notesByLesson: {},
      };
      db.enrollments.push(enrollment);
    }

    if (!enrollment.completedLessonIds.includes(lessonId)) {
      enrollment.completedLessonIds.push(lessonId);
    }

    if (allIds.length > 0 && allIds.every((id) => enrollment!.completedLessonIds.includes(id))) {
      if (!enrollment.certificateId) {
        enrollment.certificateId = `BHG-CERT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        enrollment.completedAt = new Date().toISOString();
      }
    }

    saveDb(db);
    res.json({ enrollment });
  });

  app.put('/api/enrollments/:courseId/notes', requireAuth, (req: AuthenticatedRequest, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = sanitizeText(req.body?.lessonId, 80);
    const note = sanitizeText(req.body?.note, 4000);
    const db = getDb();
    if (!hasCourseAccess(db, req.authUser!, courseId)) {
      res.status(403).json({ error: 'Monthly tuition package access required to save study notes.' });
      return;
    }

    const enrollment = db.enrollments.find((e) => e.userId === req.authUser!.userId && e.courseId === courseId);
    if (!enrollment) {
      res.status(404).json({ error: 'Please enroll in this course before saving study notes.' });
      return;
    }

    enrollment.notesByLesson[lessonId] = note;
    saveDb(db);
    res.json({ enrollment });
  });

  app.post('/api/courses/:courseId/lessons/:lessonId/quiz', requireAuth, (req: AuthenticatedRequest, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = paramStr(req.params.lessonId);
    const answers = req.body?.answers;
    if (!answers || typeof answers !== 'object') {
      res.status(400).json({ error: 'Quiz answers are required.' });
      return;
    }

    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (!hasCourseAccess(db, req.authUser!, courseId)) {
      res.status(403).json({ error: 'Monthly tuition package access required to submit graded quizzes.' });
      return;
    }

    const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
    if (!lesson || !lesson.quizQuestions || lesson.quizQuestions.length === 0) {
      res.status(404).json({ error: 'Quiz not found for this lesson.' });
      return;
    }

    let enrollment = db.enrollments.find((e) => e.userId === req.authUser!.userId && e.courseId === courseId);
    if (!enrollment) {
      enrollment = {
        id: `enr_${crypto.randomUUID()}`,
        userId: req.authUser!.userId,
        courseId,
        enrolledAt: new Date().toISOString(),
        completedLessonIds: [],
        quizScores: {},
        notesByLesson: {},
      };
      db.enrollments.push(enrollment);
    }

    let correctCount = 0;
    const breakdown = lesson.quizQuestions.map((q) => {
      const selectedIndex = Number((answers as Record<string, unknown>)[q.id]);
      const isCorrect = selectedIndex === q.correctIndex;
      if (isCorrect) correctCount += 1;
      return {
        questionId: q.id,
        selectedIndex: Number.isFinite(selectedIndex) ? selectedIndex : -1,
        correctIndex: q.correctIndex,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const total = lesson.quizQuestions.length;
    const percentage = Math.round((correctCount / total) * 100);
    const prev = enrollment.quizScores[lessonId];
    const nextAttempts = (prev?.attempts || 0) + 1;

    enrollment.quizScores[lessonId] = {
      score: prev ? Math.max(prev.score, correctCount) : correctCount,
      total,
      percentage: prev ? Math.max(prev.percentage, percentage) : percentage,
      attempts: nextAttempts,
      lastAttemptAt: new Date().toISOString(),
    };

    if (percentage >= 50 && !enrollment.completedLessonIds.includes(lessonId)) {
      enrollment.completedLessonIds.push(lessonId);
    }

    const allIds = getAllLessonIds(course);
    if (allIds.length > 0 && allIds.every((id) => enrollment!.completedLessonIds.includes(id))) {
      if (!enrollment.certificateId) {
        enrollment.certificateId = `BHG-CERT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        enrollment.completedAt = new Date().toISOString();
      }
    }

    saveDb(db);
    res.json({
      score: correctCount,
      total,
      percentage,
      passed: percentage >= 50,
      breakdown,
      enrollment,
    });
  });

  // --- Assignments ---
  app.get('/api/assignments', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    if (session.role === 'admin') {
      res.json({ assignments: db.assignments });
      return;
    }
    if (session.role === 'instructor') {
      const rejection = getTeacherAccessRejectionReason(db, session);
      if (rejection) {
        res.status(403).json({ error: rejection });
        return;
      }
      const teacherRaw = db.users.find((u) => u.id === session.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const filtered = db.assignments.filter((a) => {
        const course = db.courses.find((c) => c.id === a.courseId);
        return Boolean(
          course &&
            teacherUser &&
            isSubjectAssignedToTeacher(
              teacherUser,
              { courseId: course.id, subjectName: course.subjectName || course.subject, level: course.level },
              db.courses
            )
        );
      });
      res.json({ assignments: filtered });
      return;
    }
    const list = db.assignments.filter((a) => a.userId === session.userId);
    res.json({ assignments: list });
  });

  app.post('/api/courses/:courseId/lessons/:lessonId/assignment', requireAuth, (req: AuthenticatedRequest, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = paramStr(req.params.lessonId);
    const submissionText = sanitizeText(req.body?.submissionText, 6000);
    if (submissionText.length < 10) {
      res.status(400).json({ error: 'Please write a complete response (at least 10 characters).' });
      return;
    }

    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    const lesson = course?.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
    if (!course || !lesson) {
      res.status(404).json({ error: 'Course or lesson not found.' });
      return;
    }
    if (!hasCourseAccess(db, req.authUser!, courseId)) {
      res.status(403).json({ error: 'Monthly tuition package access required to submit assignments.' });
      return;
    }

    let enrollment = db.enrollments.find((e) => e.userId === req.authUser!.userId && e.courseId === courseId);
    if (!enrollment) {
      enrollment = {
        id: `enr_${crypto.randomUUID()}`,
        userId: req.authUser!.userId,
        courseId,
        enrolledAt: new Date().toISOString(),
        completedLessonIds: [],
        quizScores: {},
        notesByLesson: {},
      };
      db.enrollments.push(enrollment);
    }

    const existing = db.assignments.find(
      (a) => a.userId === req.authUser!.userId && a.courseId === courseId && a.lessonId === lessonId
    );

    if (existing) {
      existing.submissionText = submissionText;
      existing.submittedAt = new Date().toISOString();
      existing.status = 'submitted';
      if (!enrollment.completedLessonIds.includes(lessonId)) {
        enrollment.completedLessonIds.push(lessonId);
      }
      saveDb(db);
      res.json({ assignment: existing, enrollment });
      return;
    }

    const assignment: AssignmentSubmission = {
      id: `asg_${crypto.randomUUID()}`,
      userId: req.authUser!.userId,
      userName: req.authUser!.name,
      courseId,
      lessonId,
      courseTitle: course.title,
      lessonTitle: lesson.title,
      submissionText,
      submittedAt: new Date().toISOString(),
      status: 'submitted',
    };
    db.assignments.unshift(assignment);

    if (!enrollment.completedLessonIds.includes(lessonId)) {
      enrollment.completedLessonIds.push(lessonId);
    }
    const allIds = getAllLessonIds(course);
    if (allIds.length > 0 && allIds.every((id) => enrollment!.completedLessonIds.includes(id))) {
      if (!enrollment.certificateId) {
        enrollment.certificateId = `BHG-CERT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        enrollment.completedAt = new Date().toISOString();
      }
    }

    saveDb(db);
    res.status(201).json({ assignment, enrollment });
  });

  app.patch('/api/assignments/:assignmentId/grade', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const gradeNum = Number(req.body?.grade);
    const feedback = sanitizeText(req.body?.feedback, 1000);
    if (!Number.isFinite(gradeNum) || gradeNum < 0 || gradeNum > 100) {
      res.status(400).json({ error: 'Grade must be a number between 0 and 100.' });
      return;
    }

    const db = getDb();
    const assignment = db.assignments.find((a) => a.id === req.params.assignmentId);
    if (!assignment) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (req.authUser!.role === 'instructor') {
      const course = db.courses.find((c) => c.id === assignment.courseId);
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (
        !course ||
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: course.id, subjectName: course.subjectName || course.subject, level: course.level },
          db.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only grade assignments for subjects assigned to your verified teacher profile.',
        });
        return;
      }
    }

    assignment.grade = Math.round(gradeNum);
    assignment.feedback = feedback || 'Reviewed by B.H.G Faculty.';
    assignment.status = 'graded';
    assignment.gradedAt = new Date().toISOString();
    saveDb(db);
    res.json({ assignment });
  });

  // --- Lesson Q&A Discussions ---
  app.get('/api/courses/:courseId/lessons/:lessonId/discussions', (req, res) => {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === req.params.lessonId);
    if (!lesson) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    const session = extractBearer(req);
    const studentTrack = getStudentTrackForSession(db, session);
    if (studentTrack && course.level !== studentTrack) {
      res.status(403).json({
        error: `Track restricted: You can only view discussions in your ${studentTrack} track.`,
      });
      return;
    }
    if (!lesson.isFreePreview) {
      if (!session) {
        res.status(401).json({ error: 'Authentication required to view locked lesson discussions.' });
        return;
      }
      if (!isVerifiedStaffSession(db, session) && !hasCourseAccess(db, session, course.id)) {
        res.status(403).json({ error: 'Subject access required to view discussions in locked lessons.' });
        return;
      }
    }
    const list = db.discussions.filter(
      (d) => d.courseId === req.params.courseId && d.lessonId === req.params.lessonId
    );
    res.json({ discussions: list });
  });

  app.post('/api/courses/:courseId/lessons/:lessonId/discussions', requireAuth, (req: AuthenticatedRequest, res) => {
    const message = sanitizeText(req.body?.message, 1200);
    if (message.length < 2) {
      res.status(400).json({ error: 'Please write a question or comment.' });
      return;
    }
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === req.params.lessonId);
    if (!lesson) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    if (req.authUser!.role === 'student') {
      const studentTrack = getStudentTrackForSession(db, req.authUser!);
      if (studentTrack && course.level !== studentTrack) {
        res.status(403).json({
          error: `Track restricted: You can only post discussions in your ${studentTrack} track.`,
        });
        return;
      }
      if (!lesson.isFreePreview && !hasCourseAccess(db, req.authUser!, course.id)) {
        res.status(403).json({
          error: 'Subject access required before posting discussions in locked lessons.',
        });
        return;
      }
    }
    const courseId = paramStr(req.params.courseId);
    const lessonId = paramStr(req.params.lessonId);
    const entry: LessonDiscussion = {
      id: `disc_${crypto.randomUUID()}`,
      courseId,
      lessonId,
      userId: req.authUser!.userId,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      message,
      createdAt: new Date().toISOString(),
    };
    db.discussions.push(entry);
    saveDb(db);
    res.status(201).json({ discussion: entry });
  });

  // --- Live Virtual Classroom ---
  app.get('/api/live-sessions', (req, res) => {
    const db = getDb();
    const session = extractBearer(req);
    const studentTrack = getStudentTrackForSession(db, session);
    const list = studentTrack ? db.liveSessions.filter((s) => s.level === studentTrack) : db.liveSessions;
    res.json({ sessions: list });
  });

  app.post('/api/live-sessions', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const title = sanitizeText(req.body?.title, 140);
    const subject = sanitizeText(req.body?.subject, 60);
    const levelRaw = sanitizeText(req.body?.level, 40);
    const level: LevelTrack =
      levelRaw === 'Upper Primary' || levelRaw === 'SHS / WASSCE' ? levelRaw : 'JHS / BECE';
    const scheduledDate = sanitizeText(req.body?.scheduledDate, 40) || 'Upcoming';
    const scheduledTime = sanitizeText(req.body?.scheduledTime, 40) || '17:00 GMT';
    const durationMinutes = Math.max(15, Math.min(180, Number(req.body?.durationMinutes) || 60));
    const description = sanitizeText(req.body?.description, 400);

    if (title.length < 3 || subject.length < 2) {
      res.status(400).json({ error: 'Session title and subject are required.' });
      return;
    }

    const db = getDb();
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: '', subjectName: subject, level },
          db.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only schedule live sessions for subjects assigned to your verified teacher profile.',
        });
        return;
      }
    }

    const session: LiveSession = {
      id: `live_${crypto.randomBytes(4).toString('hex')}`,
      title,
      subject,
      level,
      instructorName: sanitizeText(req.body?.instructorName, 80) || req.authUser!.name,
      scheduledDate,
      scheduledTime,
      durationMinutes,
      status: req.body?.status === 'live' ? 'live' : 'scheduled',
      description: description || 'Interactive live tuition session with whiteboard and Q&A.',
      agenda: ['Concept walkthrough on live whiteboard', 'Worked exam examples', 'Student Q&A'],
    };

    db.liveSessions.unshift(session);
    saveDb(db);
    res.status(201).json({ session });
  });

  app.patch('/api/live-sessions/:sessionId/status', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const statusRaw = sanitizeText(req.body?.status, 20);
    if (statusRaw !== 'live' && statusRaw !== 'scheduled' && statusRaw !== 'recorded') {
      res.status(400).json({ error: 'Invalid session status.' });
      return;
    }
    const db = getDb();
    const session = db.liveSessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: '', subjectName: session.subject, level: session.level },
          db.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only manage live sessions for subjects assigned to your verified teacher profile.',
        });
        return;
      }
    }
    session.status = statusRaw;
    if (statusRaw === 'recorded' && !session.replaySummary) {
      session.replaySummary = sanitizeText(req.body?.replaySummary, 500) || 'Session recording archived for revision.';
    }
    saveDb(db);
    res.json({ session });
  });

  app.get('/api/live-sessions/:sessionId/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const liveSession = db.liveSessions.find((s) => s.id === req.params.sessionId);
    if (!liveSession) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }
    if (req.authUser!.role === 'student') {
      const studentTrack = getStudentTrackForSession(db, req.authUser!);
      if (studentTrack && liveSession.level !== studentTrack) {
        res.status(403).json({
          error: `Track restricted: This live session is for ${liveSession.level}.`,
        });
        return;
      }
    }
    const messages = db.liveMessages.filter((m) => m.sessionId === req.params.sessionId);
    res.json({ messages });
  });

  app.post('/api/live-sessions/:sessionId/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const text = sanitizeText(req.body?.text, 800);
    const kindRaw = sanitizeText(req.body?.kind, 20);
    const kind: LiveChatMessage['kind'] =
      kindRaw === 'question' || kindRaw === 'hand_raise' ? kindRaw : 'message';

    if (kind !== 'hand_raise' && text.length < 1) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    const db = getDb();
    const session = db.liveSessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }
    if (req.authUser!.role === 'student') {
      const studentTrack = getStudentTrackForSession(db, req.authUser!);
      if (studentTrack && session.level !== studentTrack) {
        res.status(403).json({
          error: `Track restricted: This live session is for ${session.level}.`,
        });
        return;
      }
    }

    const sessionId = paramStr(req.params.sessionId);
    const msg: LiveChatMessage = {
      id: `lmsg_${crypto.randomUUID()}`,
      sessionId,
      userId: req.authUser!.userId,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      kind,
      text: kind === 'hand_raise' && !text ? 'Raised hand to ask a live question.' : text,
      createdAt: new Date().toISOString(),
    };
    db.liveMessages.push(msg);
    saveDb(db);
    res.status(201).json({ message: msg });
  });

  function findCoursesForRoutineSlot(courses: Course[], slot: RoutineSlot): Course[] {
    const trackCourses = courses.filter((c) => c.level === slot.track);
    const subj = slot.subject.toLowerCase();
    if (
      subj.includes('all track') ||
      subj.includes('past question') ||
      subj.includes('paper 2') ||
      subj.includes('core foundations')
    ) {
      return trackCourses;
    }

    const matched = trackCourses.filter((c) => {
      const cSubj = c.subject.toLowerCase();
      const cat = getCourseCategory(c);
      if (subj.includes('elective') && cat === 'elective') {
        if (subj.includes('mathematics') && !cSubj.includes('math')) return false;
        if (subj.includes('science') || subj.includes('business') || subj.includes('arts')) {
          return true;
        }
        return true;
      }
      if (cSubj === subj || subj.includes(cSubj) || cSubj.includes(subj)) {
        return true;
      }
      const keywords = ['math', 'english', 'science', 'social', 'computing', 'ict', 'physics', 'chemistry', 'accounting', 'government'];
      return keywords.some((kw) => subj.includes(kw) && cSubj.includes(kw));
    });

    return matched.length > 0 ? matched : trackCourses.slice(0, 1);
  }

  // --- Weekly Academic & LMS Routine (Authenticated Portal Access Only) ---
  app.get('/api/routine', requireAuth, (req: AuthenticatedRequest, res) => {
    const trackFilter = sanitizeText(req.query.track, 40);
    const db = getDb();
    const caller = req.authUser!;

    if (caller.role === 'instructor') {
      const rejection = getTeacherAccessRejectionReason(db, caller);
      if (rejection) {
        res.status(403).json({ error: rejection });
        return;
      }
    }

    let slots = db.routineSlots;
    const isAdmin = caller.role === 'admin';
    const isVerifiedTeacher = caller.role === 'instructor';
    const student = caller.role === 'student' ? db.users.find((u) => u.id === caller.userId) : undefined;

    if (student) {
      const studentTrack = resolveUserTrack(student.gradeLevel);
      slots = slots.filter((s) => s.track === studentTrack);
    } else if (isVerifiedTeacher) {
      const teacherRaw = db.users.find((u) => u.id === caller.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!teacherUser) {
        res.status(403).json({ error: 'Teacher profile not found.' });
        return;
      }
      slots = slots.filter((s) =>
        isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: '', subjectName: s.subject, level: s.track },
          db.courses
        )
      );
      if (trackFilter && trackFilter !== 'All') {
        slots = slots.filter((s) => s.track === trackFilter);
      }
    } else if (trackFilter && trackFilter !== 'All') {
      slots = slots.filter((s) => s.track === trackFilter);
    }

    const grantedSet = new Set(Array.isArray(student?.grantedCourseIds) ? student!.grantedCourseIds : []);
    const enrolledSet = new Set(
      student ? db.enrollments.filter((e) => e.userId === student.id).map((e) => e.courseId) : []
    );

    const sanitizedSlots = slots.map((slot) => {
      if (isAdmin || isVerifiedTeacher) {
        return slot;
      }
      const slotCourses = findCoursesForRoutineSlot(db.courses, slot);
      const studentAllowed =
        Boolean(student) && slotCourses.some((c) => grantedSet.has(c.id) || enrolledSet.has(c.id));
      if (studentAllowed) {
        return slot;
      }
      const {
        classroomId: _cid,
        classroomJoinPath: _cjp,
        classroomScheduledAt: _csa,
        ...publicSlot
      } = slot;
      return publicSlot;
    });

    res.json({ routineSlots: sanitizedSlots });
  });

  app.post('/api/routine', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const validDays: RoutineDay[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const validActivities: RoutineActivityType[] = [
      'LMS Lesson & Slides',
      'LMS Graded Quiz',
      'LMS Assignment',
      'Live Whiteboard Class',
      'LMS Past Paper Clinic',
    ];
    const dayRaw = sanitizeText(req.body?.day, 20) as RoutineDay;
    const activityRaw = sanitizeText(req.body?.activityType, 40) as RoutineActivityType;
    const trackRaw = sanitizeText(req.body?.track, 30);
    const timeSlot = sanitizeText(req.body?.timeSlot, 40);
    const subject = sanitizeText(req.body?.subject, 60);
    const title = sanitizeText(req.body?.title, 160);
    const lmsPath = sanitizeText(req.body?.lmsPath, 60) || '/courses';
    const instructorName = sanitizeText(req.body?.instructorName, 80) || req.authUser!.name;

    if (!validDays.includes(dayRaw) || !subject || !title || !timeSlot) {
      res.status(400).json({ error: 'Day, time slot, subject, and title are required.' });
      return;
    }

    const track: LevelTrack =
      trackRaw === 'Upper Primary' || trackRaw === 'SHS / WASSCE' ? trackRaw : 'JHS / BECE';
    const activityType: RoutineActivityType = validActivities.includes(activityRaw)
      ? activityRaw
      : 'LMS Lesson & Slides';

    const db = getDb();
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: '', subjectName: subject, level: track },
          db.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only add routine slots for subjects assigned to your verified teacher profile.',
        });
        return;
      }
    }

    const slot: RoutineSlot = {
      id: `rtn_${crypto.randomUUID()}`,
      day: dayRaw,
      timeSlot,
      track,
      subject,
      activityType,
      title,
      lmsPath: lmsPath.startsWith('/') ? lmsPath : '/courses',
      instructorName,
    };

    db.routineSlots.push(slot);
    saveDb(db);
    res.status(201).json({ routineSlot: slot });
  });

  app.delete('/api/routine/:slotId', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const targetSlot = db.routineSlots.find((s) => s.id === req.params.slotId);
    if (!targetSlot) {
      res.status(404).json({ error: 'Routine slot not found.' });
      return;
    }
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: '', subjectName: targetSlot.subject, level: targetSlot.track },
          db.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only manage routine slots for subjects assigned to your verified teacher profile.',
        });
        return;
      }
    }
    db.routineSlots = db.routineSlots.filter((s) => s.id !== req.params.slotId);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Admissions & Service Forms ---
  app.post('/api/admissions', (req, res) => {
    if (!checkRateLimit(`admissions:${getClientIp(req)}`, 15, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many application submissions. Please wait 15 minutes and try again.' });
      return;
    }
    const typeRaw = sanitizeText(req.body?.type, 30);
    if (typeRaw !== 'bece' && typeRaw !== 'home-tuition' && typeRaw !== 'online-tuition') {
      res.status(400).json({ error: 'Invalid application type.' });
      return;
    }
    const type: AdmissionType = typeRaw;
    const applicantName = sanitizeText(req.body?.applicantName, 100);
    if (applicantName.length < 2) {
      res.status(400).json({ error: 'Applicant full name is required.' });
      return;
    }

    const session = extractBearer(req);
    const rawEmail = sanitizeText(req.body?.contactEmail, 120).toLowerCase();
    if (rawEmail && !isValidEmail(rawEmail)) {
      res.status(400).json({ error: 'Please provide a valid contact email address.' });
      return;
    }
    const parsedDob = parseDateOfBirthInput(req.body?.dateOfBirth);
    if (parsedDob.error) {
      res.status(400).json({ error: parsedDob.error });
      return;
    }
    const parsedSubjectCount = Number(req.body?.subjectCount);
    const safeSubjectCount =
      req.body?.subjectCount !== undefined && req.body?.subjectCount !== '' && Number.isFinite(parsedSubjectCount)
        ? Math.max(1, Math.min(15, Math.round(parsedSubjectCount)))
        : undefined;

    const prefix = type === 'bece' ? 'BECE' : type === 'home-tuition' ? 'HOME' : 'ONLN';
    const referenceCode = `BHG-${prefix}-${crypto.randomInt(1000, 9999)}`;

    const record: AdmissionRequest = {
      id: `adm_${crypto.randomUUID()}`,
      referenceCode,
      type,
      userId: session?.userId,
      applicantName,
      contactEmail: rawEmail || session?.email || undefined,
      contactPhone: sanitizeText(req.body?.contactPhone, 40) || undefined,
      dateOfBirth: parsedDob.value,
      gender: sanitizeText(req.body?.gender, 20) || undefined,
      gradeLevel: sanitizeText(req.body?.gradeLevel, 60) || undefined,
      schoolName: sanitizeText(req.body?.schoolName, 120) || undefined,
      location: sanitizeText(req.body?.location, 120) || undefined,
      teacherGenderPreference: sanitizeText(req.body?.teacherGenderPreference, 30) || undefined,
      subjectCount: safeSubjectCount,
      subjects: Array.isArray(req.body?.subjects)
        ? req.body.subjects.slice(0, 15).map((s: unknown) => sanitizeText(s, 60)).filter(Boolean)
        : [],
      notes: sanitizeText(req.body?.notes, 1000) || undefined,
      status: 'pending_review',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const db = getDb();
    db.admissions.unshift(record);
    if (session?.userId && parsedDob.value) {
      const linkedUser = db.users.find((u) => u.id === session.userId);
      if (linkedUser && !linkedUser.dateOfBirth) {
        linkedUser.dateOfBirth = parsedDob.value;
      }
    }
    pushAdminNotification(db, {
      type: 'admission_submitted',
      title: `New ${type === 'bece' ? 'BECE' : type === 'home-tuition' ? 'Home Tuition' : 'Online Tuition'} Application`,
      message: `${applicantName} submitted application ${referenceCode}${record.gradeLevel ? ` (${record.gradeLevel})` : ''}.`,
      targetType: 'admission',
      targetId: record.id,
      applicantName,
      applicantEmail: record.contactEmail,
    });
    saveDb(db);
    res.status(201).json({ admission: record });
  });

  app.get('/api/admissions/mine', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const list = db.admissions.filter(
      (a) => a.userId === req.authUser!.userId || (a.contactEmail && a.contactEmail === req.authUser!.email)
    );
    res.json({ admissions: list });
  });

  app.get('/api/admissions', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ admissions: db.admissions });
  });

  app.patch('/api/admissions/:admissionId', requireAdmin, (req: AuthenticatedRequest, res) => {
    const statusRaw = sanitizeText(req.body?.status, 30);
    const validStatuses: AdmissionStatus[] = ['pending_review', 'approved', 'tutor_assigned', 'enrolled'];
    if (!validStatuses.includes(statusRaw as AdmissionStatus)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    const db = getDb();
    const record = db.admissions.find((a) => a.id === req.params.admissionId);
    if (!record) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    record.status = statusRaw as AdmissionStatus;
    if (typeof req.body?.adminNote === 'string') {
      record.adminNote = sanitizeText(req.body.adminNote, 400);
    }
    record.updatedAt = nowIso;

    // ROOT CAUSE FIX: Approving an admission MUST update or create the authoritative student record in db.users
    // so approved students immediately appear in Registered Students and Approved Students without duplication.
    let syncedStudentId: string | undefined;
    if (statusRaw === 'approved' || statusRaw === 'enrolled') {
      const normalizedEmail = (record.contactEmail || '').trim().toLowerCase();
      let student =
        (record.userId ? db.users.find((u) => u.id === record.userId && u.role === 'student') : undefined) ||
        (normalizedEmail
          ? db.users.find((u) => u.role === 'student' && u.email.trim().toLowerCase() === normalizedEmail)
          : undefined);

      if (student) {
        student.admissionStatus = 'approved';
        student.isSuspended = false;
        student.suspensionReason = undefined;
        student.approvalRejectionReason = undefined;
        student.approvedAt = student.approvedAt || nowIso;
        student.approvedBy = req.authUser!.name;
        if (Array.isArray(record.subjects) && record.subjects.length > 0) {
          student.selectedSubjects = Array.from(
            new Set([...(Array.isArray(student.selectedSubjects) ? student.selectedSubjects : []), ...record.subjects])
          );
        }
        if (!student.phone && record.contactPhone) student.phone = record.contactPhone;
        if (!student.dateOfBirth && record.dateOfBirth) student.dateOfBirth = record.dateOfBirth;
        record.userId = student.id;
        syncedStudentId = student.id;
        syncStudentLegacyFields(db, student);
      } else if (normalizedEmail && isValidEmail(normalizedEmail)) {
        const tempSecret = crypto.randomBytes(24).toString('hex');
        const { hash, salt } = hashPassword(tempSecret);
        const createdStudent = {
          id: `usr_${crypto.randomUUID()}`,
          studentCode: `BHG-STU-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`,
          name: record.applicantName,
          email: normalizedEmail,
          role: 'student' as const,
          gradeLevel: record.gradeLevel || 'JHS 1',
          academicCategory: resolveUserTrack(record.gradeLevel),
          phone: record.contactPhone,
          parentContact: record.contactPhone,
          dateOfBirth: record.dateOfBirth,
          selectedSubjects: Array.isArray(record.subjects) && record.subjects.length > 0 ? record.subjects : undefined,
          admissionStatus: 'approved' as const,
          approvedAt: nowIso,
          approvedBy: req.authUser!.name,
          packageStatus: 'not_registered' as const,
          registrationSource: 'admin_manual' as const,
          requiresPasswordSetup: true,
          invitationStatus: 'none' as const,
          isSuspended: false,
          grantedCourseIds: [],
          subjectAccess: {},
          passwordHash: hash,
          salt,
          createdAt: record.createdAt || nowIso,
        };
        db.users.push(createdStudent);
        record.userId = createdStudent.id;
        syncedStudentId = createdStudent.id;
      }
    }

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'update_admission_status',
      targetType: 'admission',
      targetId: record.id,
      targetLabel: `${record.applicantName} (${record.referenceCode})`,
      details: `Status set to ${statusRaw}${syncedStudentId ? ' · Synced to Approved Students' : ''}${
        record.adminNote ? ` · ${record.adminNote}` : ''
      }`,
    });
    saveDb(db);
    res.json({ admission: record, syncedStudentId });
  });

  // --- Key Exam Dates ---
  app.get('/api/exam-dates', (req, res) => {
    const db = getDb();
    const track = sanitizeText(req.query.track, 40);
    let list = [...db.examDates];
    if (track && track !== 'All') {
      list = list.filter((e) => e.track === track || e.track === 'All Tracks');
    }
    list.sort((a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime());
    res.json({ examDates: list });
  });

  app.post('/api/exam-dates', requireAdmin, (req, res) => {
    const title = sanitizeText(req.body?.title, 120);
    const trackRaw = sanitizeText(req.body?.track, 40);
    const track: ExamDate['track'] =
      trackRaw === 'Upper Primary' ||
      trackRaw === 'JHS / BECE' ||
      trackRaw === 'SHS / WASSCE' ||
      trackRaw === 'All Tracks'
        ? trackRaw
        : 'JHS / BECE';
    const rawDate = sanitizeText(req.body?.examDate, 60);
    const parsedTime = Date.parse(rawDate);
    if (title.length < 3 || Number.isNaN(parsedTime)) {
      res.status(400).json({ error: 'Valid exam title and target date are required.' });
      return;
    }

    const now = new Date().toISOString();
    const entry: ExamDate = {
      id: `exam_${crypto.randomBytes(4).toString('hex')}`,
      title,
      track,
      examDate: new Date(parsedTime).toISOString(),
      notes: sanitizeText(req.body?.notes, 240) || undefined,
      createdAt: now,
      updatedAt: now,
    };
    const db = getDb();
    db.examDates.push(entry);
    saveDb(db);
    res.status(201).json({ examDate: entry });
  });

  app.patch('/api/exam-dates/:examId', requireAdmin, (req, res) => {
    const db = getDb();
    const entry = db.examDates.find((e) => e.id === req.params.examId);
    if (!entry) {
      res.status(404).json({ error: 'Exam date not found.' });
      return;
    }
    if (typeof req.body?.title === 'string') {
      const title = sanitizeText(req.body.title, 120);
      if (title.length >= 3) entry.title = title;
    }
    if (typeof req.body?.track === 'string') {
      const trackRaw = sanitizeText(req.body.track, 40);
      if (
        trackRaw === 'Upper Primary' ||
        trackRaw === 'JHS / BECE' ||
        trackRaw === 'SHS / WASSCE' ||
        trackRaw === 'All Tracks'
      ) {
        entry.track = trackRaw;
      }
    }
    if (typeof req.body?.examDate === 'string') {
      const parsedTime = Date.parse(req.body.examDate);
      if (!Number.isNaN(parsedTime)) {
        entry.examDate = new Date(parsedTime).toISOString();
      } else {
        res.status(400).json({ error: 'Invalid date format.' });
        return;
      }
    }
    if (typeof req.body?.notes === 'string') {
      entry.notes = sanitizeText(req.body.notes, 240) || undefined;
    }
    entry.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ examDate: entry });
  });

  app.delete('/api/exam-dates/:examId', requireAdmin, (req, res) => {
    const db = getDb();
    const before = db.examDates.length;
    db.examDates = db.examDates.filter((e) => e.id !== req.params.examId);
    if (db.examDates.length === before) {
      res.status(404).json({ error: 'Exam date not found.' });
      return;
    }
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Individual Subject Payments Disabled (Package-Only Payments) ---
  app.post('/api/subject-access/request', requireAuth, (_req: AuthenticatedRequest, res) => {
    res.status(410).json({
      error: 'Individual subject payments are not accepted. Please pay through a Monthly Tuition Package.',
    });
  });

  app.get('/api/admin/students', requireAdmin, (_req, res) => {
    const db = getDb();
    const students = db.users
      .filter((u) => u.role === 'student')
      .map((u) => enrichPublicUser(u, db.courses))
      .sort((a, b) => {
        const aPending = Object.values(a.subjectAccess).filter((r) => r.status === 'pending').length;
        const bPending = Object.values(b.subjectAccess).filter((r) => r.status === 'pending').length;
        if (aPending !== bPending) return bPending - aPending;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    res.json({ students });
  });

  app.put('/api/admin/students/:studentId/access', requireAdmin, (req: AuthenticatedRequest, res) => {
    const courseId = sanitizeText(req.body?.courseId, 80);
    const action = sanitizeText(req.body?.action, 20);
    const paymentReference = sanitizeText(req.body?.paymentReference, 80);
    const amountGhs = sanitizeText(req.body?.amountGhs, 30);
    const note = sanitizeText(req.body?.note, 300);

    if (!courseId || (action !== 'grant' && action !== 'revoke')) {
      res.status(400).json({ error: 'Valid courseId and action (grant or revoke) are required.' });
      return;
    }

    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Subject course not found.' });
      return;
    }

    const student = db.users.find((u) => u.id === req.params.studentId);
    if (!student || student.role !== 'student') {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }

    const studentTrack = resolveUserTrack(student.gradeLevel);
    if (action === 'grant' && course.level !== studentTrack) {
      res.status(400).json({
        error: `Track mismatch: ${student.name} is registered for ${studentTrack} (${student.gradeLevel}), so ${course.level} subjects cannot be granted.`,
      });
      return;
    }

    if (!Array.isArray(student.grantedCourseIds)) {
      student.grantedCourseIds = [];
    }
    if (!student.subjectAccess || typeof student.subjectAccess !== 'object') {
      student.subjectAccess = {};
    }

    const existing = student.subjectAccess[courseId];

    if (action === 'grant') {
      if (!student.grantedCourseIds.includes(courseId)) {
        student.grantedCourseIds.push(courseId);
      }
      student.subjectAccess[courseId] = {
        courseId,
        status: 'granted',
        paymentReference: paymentReference || existing?.paymentReference || 'ADMIN-VERIFIED',
        amountGhs: amountGhs || existing?.amountGhs,
        requestedAt: existing?.requestedAt,
        grantedAt: new Date().toISOString(),
        grantedBy: req.authUser!.name,
        note: note || existing?.note || 'Payment verified by Administration',
      };

      const hasEnrollment = db.enrollments.some((e) => e.userId === student.id && e.courseId === courseId);
      if (!hasEnrollment) {
        db.enrollments.push({
          id: `enr_${crypto.randomUUID()}`,
          userId: student.id,
          courseId,
          enrolledAt: new Date().toISOString(),
          completedLessonIds: [],
          quizScores: {},
          notesByLesson: {},
        });
      }
    } else {
      student.grantedCourseIds = student.grantedCourseIds.filter((id) => id !== courseId);
      student.subjectAccess[courseId] = {
        courseId,
        status: 'revoked',
        paymentReference: paymentReference || existing?.paymentReference,
        amountGhs: amountGhs || existing?.amountGhs,
        requestedAt: existing?.requestedAt,
        grantedAt: existing?.grantedAt,
        grantedBy: req.authUser!.name,
        note: note || 'Subject access revoked by Administration',
      };
    }

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: action === 'grant' ? 'grant_subject_access' : 'revoke_subject_access',
      targetType: 'student',
      targetId: student.id,
      targetLabel: `${student.name} (${student.email})`,
      details: `${course.title}${paymentReference ? ` · Ref: ${paymentReference}` : ''}`,
    });

    saveDb(db);
    res.json({ student: toPublicUser(student) });
  });

  // --- Tuition Packages & Payment Prompt Checkout ---
  app.get('/api/packages', (_req, res) => {
    res.json({ packages: TUITION_PACKAGES });
  });

  app.get('/api/payments/mine', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const payments = db.payments.filter((p) => p.userId === req.authUser!.userId);
    res.json({ payments });
  });

  app.post('/api/payments/checkout', requireAuth, (req: AuthenticatedRequest, res) => {
    const packageId = sanitizeText(req.body?.packageId, 40);
    const pkg = getPackageById(packageId);
    if (!pkg) {
      res.status(400).json({ error: 'Selected tuition package is invalid.' });
      return;
    }

    const methodRaw = sanitizeText(req.body?.paymentMethod, 40);
    const validMethods: PaymentMethod[] = [
      'MTN Mobile Money',
      'Telecel Cash',
      'AT Money',
      'Card / Bank Transfer',
    ];
    const paymentMethod: PaymentMethod = validMethods.includes(methodRaw as PaymentMethod)
      ? (methodRaw as PaymentMethod)
      : 'MTN Mobile Money';

    const payerPhone = sanitizeText(req.body?.payerPhone, 30);
    if (payerPhone.length < 7) {
      res.status(400).json({ error: 'Please enter a valid mobile money number or payer reference.' });
      return;
    }

    const selectedElectives = Array.isArray(req.body?.selectedElectives)
      ? req.body.selectedElectives
          .map((s: unknown) => sanitizeText(s, 60))
          .filter(Boolean)
          .slice(0, pkg.electivesCount)
      : [];

    if (pkg.electivesCount > 0 && selectedElectives.length === 0) {
      res.status(400).json({
        error: `Please select at least 1 elective subject for the ${pkg.name} package.`,
      });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.userId);
    if (!user || user.role !== 'student') {
      res.status(403).json({ error: 'Please sign in with a Student account to make package payments.' });
      return;
    }
    if (!isStudentApproved(user)) {
      res.status(403).json({
        error:
          'Your student account must be approved by B.H.G Administration before registering for a learning package.',
      });
      return;
    }

    const studentTrack = resolveUserTrack(user.gradeLevel);
    const validElectivesForTrack = new Set(getElectivesForTrack(studentTrack, 'All'));
    const invalidElective = selectedElectives.find((el: string) => !validElectivesForTrack.has(el));
    if (invalidElective) {
      res.status(400).json({
        error: `"${invalidElective}" is not an elective subject in your registered track (${studentTrack}).`,
      });
      return;
    }

    const requestedCourseIds: string[] = Array.isArray(req.body?.courseIds)
      ? Array.from(
          new Set(req.body.courseIds.map((c: unknown) => sanitizeText(c, 80)).filter(Boolean))
        )
      : [];
    const courseById = new Map(db.courses.map((c) => [c.id, c]));

    for (const reqId of requestedCourseIds) {
      const target = courseById.get(reqId);
      if (target && target.level !== studentTrack) {
        res.status(403).json({
          error: `Track restricted: "${target.title}" belongs to ${target.level}, outside your registered ${studentTrack} track.`,
        });
        return;
      }
    }

    const requestedTargets = requestedCourseIds
      .map((id) => courseById.get(id))
      .filter((c): c is Course => Boolean(c && c.level === studentTrack));

    if (pkg.electivesCount < 5) {
      const selectedLower = new Set(selectedElectives.map((s) => s.toLowerCase()));
      const requestedElectives = requestedTargets.filter((c) => getCourseCategory(c) === 'elective');
      const disallowedElective = requestedElectives.find(
        (c) => !selectedLower.has(c.subject.toLowerCase())
      );
      if (disallowedElective || requestedElectives.length > pkg.electivesCount) {
        res.status(400).json({
          error: `Selected elective courses exceed your ${pkg.name} package allowance (${pkg.electivesCount} elective${pkg.electivesCount === 1 ? '' : 's'}).`,
        });
        return;
      }
    }

    let courseIds = requestedTargets.map((c) => c.id);
    if (courseIds.length === 0) {
      const trackCourses = db.courses.filter((c) => c.level === studentTrack);
      const coreTrackCourses = trackCourses.filter((c) => getCourseCategory(c) === 'core');
      courseIds = (
        pkg.electivesCount >= 5 ? trackCourses : coreTrackCourses.length > 0 ? coreTrackCourses : trackCourses
      ).map((c) => c.id);
    }

    const suppliedRef = sanitizeText(req.body?.transactionRef, 40);
    const transactionRef =
      suppliedRef.length >= 4 ? suppliedRef.toUpperCase() : `BHG-PAY-${crypto.randomInt(100000, 999999)}`;

    const payment: PaymentTransaction = {
      id: `pay_${crypto.randomUUID()}`,
      transactionRef,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      packageId: pkg.id,
      packageName: pkg.name,
      priceGhs: pkg.priceGhs,
      billingCycle: pkg.billingCycle,
      paymentMethod,
      payerPhone,
      selectedElectives,
      courseIds,
      status: 'pending_verification',
      createdAt: new Date().toISOString(),
    };

    if (!Array.isArray(user.grantedCourseIds)) {
      user.grantedCourseIds = [];
    }
    if (!user.subjectAccess || typeof user.subjectAccess !== 'object') {
      user.subjectAccess = {};
    }

    const packageSummaryNote =
      selectedElectives.length > 0
        ? `${pkg.name} (${selectedElectives.join(', ')})`
        : pkg.name;

    for (const cId of courseIds) {
      const alreadyGranted = user.grantedCourseIds.includes(cId);
      user.subjectAccess[cId] = {
        courseId: cId,
        status: alreadyGranted ? 'granted' : 'pending',
        paymentReference: transactionRef,
        amountGhs: String(pkg.priceGhs),
        requestedAt: payment.createdAt,
        grantedAt: alreadyGranted ? user.subjectAccess[cId]?.grantedAt : undefined,
        grantedBy: alreadyGranted ? user.subjectAccess[cId]?.grantedBy : undefined,
        note: packageSummaryNote,
      };
    }

    user.tuitionPackageId = pkg.id;
    user.tuitionPackageName = pkg.name;
    if (user.packageStatus !== 'active') {
      user.packageStatus = 'pending';
    }
    user.packageUpdatedAt = payment.createdAt;
    if (!Array.isArray(user.selectedCourseIds) || user.selectedCourseIds.length === 0) {
      user.selectedCourseIds = courseIds;
    }
    if (!user.phone && payerPhone) {
      user.phone = payerPhone;
    }

    db.payments.unshift(payment);
    pushAdminNotification(db, {
      type: 'package_requested',
      title: 'Tuition Package Payment Submitted',
      message: `${user.name} submitted ${pkg.name} (GHS ${pkg.priceGhs} via ${paymentMethod}, Ref ${transactionRef}).`,
      targetType: 'payment',
      targetId: payment.id,
      applicantName: user.name,
      applicantEmail: user.email,
    });
    saveDb(db);
    res.status(201).json({ payment, user: toPublicUser(user) });
  });

  app.get('/api/admin/payments', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ payments: db.payments });
  });

  app.post('/api/admin/payments/:paymentId/approve', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const payment = db.payments.find((p) => p.id === req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Payment transaction not found.' });
      return;
    }

    const student = db.users.find((u) => u.id === payment.userId);
    if (!student) {
      res.status(404).json({ error: 'Student account for this payment was not found.' });
      return;
    }
    if (!isStudentApproved(student)) {
      res.status(403).json({
        error: 'Approve the student application first before verifying their payment.',
      });
      return;
    }

    const studentTrack = resolveUserTrack(student.gradeLevel);
    const validTrackCourseIdSet = new Set(
      db.courses.filter((c) => c.level === studentTrack).map((c) => c.id)
    );
    const overrideCourseIds = Array.isArray(req.body?.courseIds)
      ? req.body.courseIds.map((c: unknown) => sanitizeText(c, 80)).filter(Boolean)
      : [];

    for (const cId of overrideCourseIds) {
      if (!validTrackCourseIdSet.has(cId)) {
        res.status(400).json({
          error: `Track mismatch: All unlocked courses must belong to ${studentTrack} (${student.gradeLevel}).`,
        });
        return;
      }
    }

    const filteredPaymentCourseIds = payment.courseIds.filter((id) => validTrackCourseIdSet.has(id));
    const targetCourseIds =
      overrideCourseIds.length > 0 ? overrideCourseIds : filteredPaymentCourseIds;
    const adminNote = sanitizeText(req.body?.adminNote, 300);

    payment.status = 'verified';
    payment.paymentSource = payment.paymentSource || 'online';
    payment.courseIds = targetCourseIds;
    payment.verifiedAt = new Date().toISOString();
    payment.verifiedBy = req.authUser!.name;
    if (adminNote) {
      payment.adminNote = adminNote;
    }

    student.tuitionPackageId = payment.packageId;
    student.tuitionPackageName = payment.packageName;
    student.packageStatus = 'active';
    student.packageUpdatedAt = payment.verifiedAt;

    // STRICT 5-STAGE ACTIVATION: Payment verification alone does NOT unlock courses until subjects are allocated.
    syncStudentLegacyFields(db, student);
    const activationAfter = computeStudentActivationState(db, student);

    createNotification(db, {
      recipientUserId: student.id,
      recipientRole: 'student',
      type: 'package_updated',
      title: activationAfter.isAccountActive
        ? `Payment Verified & Account Active: ${payment.packageName}`
        : `Payment Verified – Awaiting Subject Allocation`,
      message: activationAfter.isAccountActive
        ? `Your payment (${payment.transactionRef}) for ${payment.packageName} has been verified and your student account is now Active!`
        : `Your payment (${payment.transactionRef}) for ${payment.packageName} has been verified. Your courses and live schedules will unlock as soon as B.H.G Administration allocates your subjects.`,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'approve_tuition_payment',
      targetType: 'payment',
      targetId: payment.id,
      targetLabel: `${payment.userName} (${payment.transactionRef})`,
      details: `${payment.packageName} · Stage: ${activationAfter.label}`,
    });

    saveDb(db);
    res.json({ payment, student: enrichPublicUser(student, db.courses) });
  });

  app.post('/api/admin/payments/:paymentId/reject', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const payment = db.payments.find((p) => p.id === req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Payment transaction not found.' });
      return;
    }
    const adminNote = sanitizeText(req.body?.adminNote, 300) || 'Payment reference could not be confirmed.';
    payment.status = 'rejected';
    payment.adminNote = adminNote;
    payment.verifiedAt = new Date().toISOString();
    payment.verifiedBy = req.authUser!.name;

    const student = db.users.find((u) => u.id === payment.userId);
    if (student && student.subjectAccess) {
      for (const cId of payment.courseIds) {
        const rec = student.subjectAccess[cId];
        if (rec && rec.paymentReference === payment.transactionRef && !student.grantedCourseIds?.includes(cId)) {
          student.subjectAccess[cId] = {
            ...rec,
            status: 'revoked',
            note: adminNote,
          };
        }
      }
      if (student.packageStatus === 'pending') {
        student.packageStatus = 'not_registered';
        student.packageUpdatedAt = payment.verifiedAt;
      }
      createNotification(db, {
        recipientUserId: student.id,
        recipientRole: 'student',
        type: 'package_updated',
        title: 'Package Payment Verification Update',
        message: `Your payment reference ${payment.transactionRef} could not be confirmed: ${adminNote}`,
      });
    }

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'reject_tuition_payment',
      targetType: 'payment',
      targetId: payment.id,
      targetLabel: `${payment.userName} (${payment.transactionRef})`,
      details: adminNote,
    });

    saveDb(db);
    res.json({ payment });
  });

  // --- B.H.G Virtual Classroom Routes (Dual-Engine WebRTC, Moderation, Attendance, Materials, Chat & AI Assistant) ---
  const { processDueReminders, canUserAccessClassroom } = registerVirtualClassroomRoutes(app, {
    requireAuth,
    requireVerifiedStaff,
    requireAdmin,
    getTeacherAccessRejectionReason,
    enrichPublicUser,
    parseGhanaDateTime,
    formatGhanaDateTimeLabel,
    findCoursesForRoutineSlot,
    isServerlessEnvironment: effectiveServerless,
  });
  app.locals.canUserAccessClassroom = canUserAccessClassroom;

  app.get('/api/reminders', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    processDueReminders();
    const db = getDb();
    const session = req.authUser!;
    if (session.role === 'admin') {
      res.json({ reminders: db.reminders });
      return;
    }

    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.json({ reminders: [] });
      return;
    }

    if (session.role === 'instructor') {
      const rejection = getTeacherAccessRejectionReason(db, session);
      if (rejection) {
        res.status(403).json({ error: rejection });
        return;
      }
      const enrichedUser = enrichPublicUser(user, db.courses);
      const filtered = db.reminders.filter((r) => {
        if (r.createdBy.toLowerCase() === user.name.toLowerCase()) return true;
        if (r.recipientUserIds.includes(user.id)) return true;
        if (r.teacherNames.some((t) => t.toLowerCase() === user.name.toLowerCase())) return true;
        if (
          isSubjectAssignedToTeacher(
            enrichedUser,
            { courseId: r.courseId, subjectName: r.subject, level: r.level },
            db.courses
          )
        ) {
          return true;
        }
        return false;
      });
      res.json({ reminders: filtered });
      return;
    }

    const granted = new Set(Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : []);
    const enrolled = new Set(db.enrollments.filter((e) => e.userId === user.id).map((e) => e.courseId));
    const studentTrack = resolveUserTrack(user.gradeLevel);
    const filtered = db.reminders.filter((r) => {
      // Students only receive reminders once scheduled delivery time arrives (or immediate reminders)
      if (r.reminderStatus === 'scheduled') return false;
      if (r.recipientUserIds.includes(user.id)) return true;
      if (granted.has(r.courseId) || enrolled.has(r.courseId)) return true;
      if (
        r.level === studentTrack &&
        Array.isArray(r.matchedCourseIds) &&
        r.matchedCourseIds.some((cid) => granted.has(cid) || enrolled.has(cid))
      ) {
        return true;
      }
      return false;
    });
    res.json({ reminders: filtered });
  });

  app.post('/api/reminders/:reminderId/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const reminder = db.reminders.find((r) => r.id === req.params.reminderId);
    if (!reminder) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    const userId = req.authUser!.userId;
    if (!reminder.readByUserIds.includes(userId)) {
      reminder.readByUserIds.push(userId);
      saveDb(db);
    }
    res.json({ reminder });
  });

  app.delete('/api/reminders/:reminderId', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const targetReminder = db.reminders.find((r) => r.id === req.params.reminderId);
    if (!targetReminder) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const canDelete =
        Boolean(teacherUser) &&
        (targetReminder.createdBy.toLowerCase() === teacherUser!.name.toLowerCase() ||
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: targetReminder.courseId, subjectName: targetReminder.subject, level: targetReminder.level },
            db.courses
          ));
      if (!canDelete) {
        res.status(403).json({ error: 'You can only delete reminders for your assigned teaching subjects.' });
        return;
      }
    }
    db.reminders = db.reminders.filter((r) => r.id !== req.params.reminderId);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Teacher Application, Verification & Suspension System ---
  async function validateAndSaveDocuments(rawDocs: unknown): Promise<{ docs: StoredTeacherDocument[]; error?: string }> {
    if (!Array.isArray(rawDocs) || rawDocs.length === 0) {
      return { docs: [] };
    }
    if (rawDocs.length > 4) {
      return { docs: [], error: 'You can upload at most 4 additional supporting certificates per submission.' };
    }

    const saved: StoredTeacherDocument[] = [];
    for (const item of rawDocs) {
      const persisted = await validateAndPersistInlineTeacherFile('certificate', item);
      if ('error' in persisted) {
        return { docs: [], error: persisted.error };
      }
      saved.push(persisted.asset);
    }

    return { docs: saved };
  }

  function stripStoredMedia(asset?: StoredTeacherMediaAsset): TeacherMediaAssetRef | undefined {
    if (!asset) return undefined;
    const { storageFileName: _s, ...pub } = asset;
    return pub;
  }

  function toPublicTeacherApplication(appRecord: StoredTeacherApplication): TeacherApplication {
    return {
      ...appRecord,
      applicationStatus: resolveTeacherApplicationStatus(appRecord),
      profilePhoto: stripStoredMedia(appRecord.profilePhoto),
      cvDocument: stripStoredMedia(appRecord.cvDocument),
      introVideo: stripStoredMedia(appRecord.introVideo),
      documents: appRecord.documents.map(({ storageFileName: _s, ...pubDoc }): TeacherDocumentRef => pubDoc),
    };
  }

  function findStoredMediaOnApplication(
    appRecord: StoredTeacherApplication,
    mediaId: string
  ): { originalName: string; mimeType: string; storageFileName: string; sizeBytes: number } | null {
    if (appRecord.profilePhoto?.id === mediaId) return appRecord.profilePhoto;
    if (appRecord.cvDocument?.id === mediaId) return appRecord.cvDocument;
    if (appRecord.introVideo?.id === mediaId) return appRecord.introVideo;
    const doc = appRecord.documents.find((d) => d.id === mediaId);
    if (doc) return doc;
    return null;
  }

  app.post('/api/teacher-applications/upload-session', (req, res) => {
    if (!checkRateLimit(`teacher-upload-init:${getClientIp(req)}`, 30, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many upload session requests. Please wait a few minutes and try again.' });
      return;
    }
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address before uploading files.' });
      return;
    }
    const db = getDb();
    if (
      db.users.some((u) => u.email.toLowerCase() === email) ||
      db.teacherApplications.some((a) => a.email.toLowerCase() === email)
    ) {
      res.status(409).json({
        error: 'An application or account with this email already exists. Please sign in to check your application status.',
      });
      return;
    }
    const { uploadSessionId, uploadToken } = createTeacherUploadSessionToken(email);
    res.json({
      uploadSessionId,
      uploadToken,
      limits: {
        photoBytes: MAX_PHOTO_BYTES,
        cvBytes: MAX_CV_BYTES,
        videoBytes: MAX_VIDEO_BYTES,
        certificateBytes: MAX_CERT_BYTES,
      },
    });
  });

  app.post('/api/teacher-applications/upload-chunk', async (req, res) => {
    if (!checkRateLimit(`teacher-upload-chunk:${getClientIp(req)}`, 180, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many upload requests. Please wait a moment and try again.' });
      return;
    }
    const uploadToken = typeof req.body?.uploadToken === 'string' ? req.body.uploadToken : '';
    const session = verifyTeacherUploadSessionToken(uploadToken);
    if (!session) {
      res.status(401).json({ error: 'Upload session expired or invalid. Please retry submitting your application.' });
      return;
    }

    const slot = sanitizeText(req.body?.slot, 20) as TeacherUploadSlot;
    if (!['photo', 'cv', 'video', 'certificate'].includes(slot)) {
      res.status(400).json({ error: 'Invalid upload file slot.' });
      return;
    }
    const fileKey = sanitizeText(req.body?.fileKey, 48);
    const originalName = sanitizeText(req.body?.originalName, 140) || 'upload';
    const mimeType = sanitizeText(req.body?.mimeType, 120);
    const chunkIndex = Number(req.body?.chunkIndex);
    const totalChunks = Number(req.body?.totalChunks);
    const base64Chunk = typeof req.body?.base64Chunk === 'string' ? req.body.base64Chunk.trim() : '';

    const result = await storeStagedChunkAndMaybeFinalize({
      uploadSessionId: session.uploadSessionId,
      slot,
      fileKey,
      originalName,
      rawMimeType: mimeType,
      chunkIndex,
      totalChunks,
      base64Chunk,
    });

    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    if ('receivedChunk' in result) {
      res.json({ ok: true, completed: false, receivedChunk: result.receivedChunk });
      return;
    }

    const { storageFileName: _s, ...pubAsset } = result.asset;
    res.json({
      ok: true,
      completed: true,
      receiptToken: result.receiptToken,
      asset: pubAsset,
    });
  });

  app.post('/api/teacher-applications', async (req, res) => {
    if (!checkRateLimit(`teacher-apply:${getClientIp(req)}`, 15, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many application attempts. Please wait 15 minutes and try again.' });
      return;
    }

    const fullName = sanitizeText(req.body?.fullName, 100);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = sanitizeText(req.body?.phone, 40);
    const location = sanitizeText(req.body?.location, 120);
    const genderRaw = sanitizeText(req.body?.gender, 30);
    const gender = genderRaw && genderRaw !== 'Prefer not to say' ? genderRaw : undefined;
    const highestQualification = sanitizeText(req.body?.highestQualification, 140);
    const schoolOrInstitution = sanitizeText(req.body?.schoolOrInstitution, 140);
    const courseOfStudy = sanitizeText(req.body?.courseOfStudy, 140);
    const professionalCertificates = sanitizeText(req.body?.professionalCertificates, 400) || undefined;
    const yearsExperience = Math.max(0, Math.min(60, Number(req.body?.yearsExperience) || 0));
    const experienceSummary = sanitizeText(req.body?.experienceSummary, 2000);
    const rawQualifications = sanitizeText(req.body?.qualifications, 400);
    const qualifications =
      rawQualifications ||
      [highestQualification, courseOfStudy ? `in ${courseOfStudy}` : '', professionalCertificates]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 400);

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({ error: 'Account password must be between 6 and 100 characters.' });
      return;
    }
    if (phone.length < 7) {
      res.status(400).json({ error: 'Please provide a valid contact phone number.' });
      return;
    }
    if (location.length < 2 || schoolOrInstitution.length < 2) {
      res.status(400).json({ error: 'Please enter your residential location and institution attended.' });
      return;
    }
    if (highestQualification.length < 2 && qualifications.length < 3) {
      res.status(400).json({ error: 'Please specify your highest educational qualification.' });
      return;
    }
    if (courseOfStudy.length < 2 && rawQualifications.length < 3) {
      res.status(400).json({ error: 'Please enter your course of study.' });
      return;
    }

    const db = getDb();
    if (
      db.users.some((u) => u.email.toLowerCase() === email) ||
      db.teacherApplications.some((a) => a.email.toLowerCase() === email) ||
      (db.adminConfig?.claimedEmail && db.adminConfig.claimedEmail.toLowerCase() === email)
    ) {
      res.status(409).json({
        error: 'An account or application with this email already exists. Please sign in to check your application status.',
      });
      return;
    }

    const subjectsTaught = sanitizeAssignedSubjects(req.body?.subjectsTaught, db.courses);
    if (subjectsTaught.length === 0) {
      res.status(400).json({ error: 'Please select at least 1 teaching subject.' });
      return;
    }

    const validLevels: LevelTrack[] = ['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'];
    const rawLevels = Array.isArray(req.body?.educationalLevels)
      ? req.body.educationalLevels.filter((lvl: unknown): lvl is LevelTrack =>
          typeof lvl === 'string' && validLevels.includes(lvl as LevelTrack)
        )
      : [];
    const derivedLevels = Array.from(
      new Set<LevelTrack>([...rawLevels, ...subjectsTaught.map((s) => s.level)])
    );

    const classesTaught: string[] = Array.isArray(req.body?.classesTaught)
      ? Array.from(
          new Set<string>(
            req.body.classesTaught
              .map((c: unknown) => sanitizeText(c, 40))
              .filter((c: string) => c.length > 0)
          )
        ).slice(0, 20)
      : [];

    // Resolve staged upload session receipts OR inline base64 files
    const uploadToken = typeof req.body?.uploadToken === 'string' ? req.body.uploadToken : '';
    const verifiedUploadSession = uploadToken ? verifyTeacherUploadSessionToken(uploadToken) : null;
    if (uploadToken && (!verifiedUploadSession || verifiedUploadSession.email !== email)) {
      res.status(400).json({
        error: 'Upload session does not match your email address or has expired. Please retry submitting your application.',
      });
      return;
    }

    let profilePhoto: StoredTeacherMediaAsset | undefined;
    if (typeof req.body?.photoReceipt === 'string' && verifiedUploadSession) {
      const rec = verifyStagedMediaReceipt(req.body.photoReceipt, verifiedUploadSession.uploadSessionId, 'photo');
      if (!rec) {
        res.status(400).json({ error: 'Invalid or expired photograph upload receipt. Please re-upload your photograph.' });
        return;
      }
      profilePhoto = { ...rec, kind: 'photo' };
    } else if (req.body?.profilePhoto) {
      const resPhoto = await validateAndPersistInlineTeacherFile('photo', req.body.profilePhoto);
      if ('error' in resPhoto) {
        res.status(400).json({ error: resPhoto.error });
        return;
      }
      profilePhoto = { ...resPhoto.asset, kind: 'photo' };
    }

    let cvDocument: StoredTeacherMediaAsset | undefined;
    if (typeof req.body?.cvReceipt === 'string' && verifiedUploadSession) {
      const rec = verifyStagedMediaReceipt(req.body.cvReceipt, verifiedUploadSession.uploadSessionId, 'cv');
      if (!rec) {
        res.status(400).json({ error: 'Invalid or expired CV upload receipt. Please re-upload your CV.' });
        return;
      }
      cvDocument = { ...rec, kind: 'cv' };
    } else if (req.body?.cvDocument) {
      const resCv = await validateAndPersistInlineTeacherFile('cv', req.body.cvDocument);
      if ('error' in resCv) {
        res.status(400).json({ error: resCv.error });
        return;
      }
      cvDocument = { ...resCv.asset, kind: 'cv' };
    }

    let introVideo: StoredTeacherMediaAsset | undefined;
    if (typeof req.body?.videoReceipt === 'string' && verifiedUploadSession) {
      const rec = verifyStagedMediaReceipt(req.body.videoReceipt, verifiedUploadSession.uploadSessionId, 'video');
      if (!rec) {
        res.status(400).json({ error: 'Invalid or expired introduction video receipt. Please re-upload your video.' });
        return;
      }
      introVideo = { ...rec, kind: 'video' };
    } else if (req.body?.introVideo) {
      const resVid = await validateAndPersistInlineTeacherFile('video', req.body.introVideo);
      if ('error' in resVid) {
        res.status(400).json({ error: resVid.error });
        return;
      }
      introVideo = { ...resVid.asset, kind: 'video' };
    }

    if (!profilePhoto) {
      res.status(400).json({
        error: 'Please upload a clear, recent professional photograph (JPG, JPEG, PNG, or WEBP).',
      });
      return;
    }
    if (!cvDocument) {
      res.status(400).json({
        error: 'Please upload your Curriculum Vitae (CV) in PDF, DOC, or DOCX format.',
      });
      return;
    }
    if (!introVideo) {
      res.status(400).json({
        error: 'Please upload your 1–2 minute teacher introduction video (MP4, MOV, or WEBM).',
      });
      return;
    }

    const extraDocs: StoredTeacherDocument[] = [];
    if (Array.isArray(req.body?.certificateReceipts) && verifiedUploadSession) {
      for (const token of req.body.certificateReceipts.slice(0, 4)) {
        if (typeof token !== 'string') continue;
        const rec = verifyStagedMediaReceipt(token, verifiedUploadSession.uploadSessionId, 'certificate');
        if (!rec) {
          res.status(400).json({ error: 'Invalid or expired supporting certificate receipt.' });
          return;
        }
        extraDocs.push(rec);
      }
    } else if (Array.isArray(req.body?.documents) && req.body.documents.length > 0) {
      const docResult = await validateAndSaveDocuments(req.body.documents);
      if (docResult.error) {
        res.status(400).json({ error: docResult.error });
        return;
      }
      extraDocs.push(...docResult.docs);
    }

    const nowIso = new Date().toISOString();
    const userId = `usr_${crypto.randomUUID()}`;
    const applicationId = `tapp_${crypto.randomUUID()}`;
    const referenceCode = `BHG-TCH-${crypto.randomInt(1000, 9999)}`;
    const { hash, salt } = hashPassword(password);
    const derivedSpec = Array.from(new Set(subjectsTaught.map((s) => s.subjectName)))
      .join(', ')
      .slice(0, 200);

    const parsedTeacherDob = parseDateOfBirthInput(req.body?.dateOfBirth);
    if (parsedTeacherDob.error) {
      res.status(400).json({ error: parsedTeacherDob.error });
      return;
    }
    const teacherBirthdayVisibility =
      typeof req.body?.birthdayVisibility === 'boolean' ? req.body.birthdayVisibility : true;

    const newUser = {
      id: userId,
      name: fullName,
      email,
      role: 'instructor' as UserRole,
      gradeLevel: 'Faculty Tutor',
      subjectSpecialization: derivedSpec,
      assignedSubjects: subjectsTaught,
      teacherStatus: 'Pending Verification' as TeacherVerificationStatus,
      isSuspended: false,
      teacherApplicationId: applicationId,
      phone,
      dateOfBirth: parsedTeacherDob.value,
      birthdayVisibility: teacherBirthdayVisibility,
      schoolOrInstitution,
      qualifications,
      grantedCourseIds: [],
      subjectAccess: {},
      passwordHash: hash,
      salt,
      createdAt: nowIso,
    };

    const application: StoredTeacherApplication = {
      id: applicationId,
      referenceCode,
      userId,
      fullName,
      email,
      phone,
      location,
      gender,
      dateOfBirth: parsedTeacherDob.value,
      birthdayVisibility: teacherBirthdayVisibility,
      highestQualification: highestQualification || undefined,
      schoolOrInstitution,
      courseOfStudy: courseOfStudy || undefined,
      professionalCertificates,
      educationalLevels: derivedLevels,
      classesTaught: classesTaught.length > 0 ? classesTaught : undefined,
      subjectsTaught,
      yearsExperience,
      experienceSummary,
      qualifications,
      profilePhoto,
      cvDocument,
      introVideo,
      documents: extraDocs,
      status: 'Pending Verification',
      applicationStatus: 'Pending Review',
      documentsVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.users.push(newUser);
    db.teacherApplications.unshift(application);
    pushAdminNotification(db, {
      type: 'teacher_applied',
      title: 'New Teacher Application Submitted',
      message: `${fullName} applied to teach ${derivedSpec} with CV, profile photograph, and introduction video.`,
      targetType: 'teacher',
      targetId: applicationId,
      applicantName: fullName,
      applicantEmail: email,
    });
    pushAdminNotification(db, {
      type: 'document_submitted',
      title: 'Teacher Recruitment Files Uploaded',
      message: `${fullName} uploaded CV (${cvDocument.originalName}), photo, and introduction video (${introVideo.originalName}).`,
      targetType: 'document',
      targetId: cvDocument.id,
      applicantName: fullName,
      applicantEmail: email,
    });
    saveDb(db);

    const pubUser = enrichPublicUser(newUser, db.courses);
    const token = signSessionToken(pubUser);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: pubUser,
      application: toPublicTeacherApplication(application),
    });
  });

  app.get('/api/teacher-applications/mine', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    if (session.role !== 'instructor' && session.role !== 'admin') {
      res.status(403).json({ error: 'Only teacher accounts have teacher verification applications.' });
      return;
    }
    const user = db.users.find((u) => u.id === session.userId);
    const appRecord = db.teacherApplications.find(
      (a) => a.userId === session.userId || (user?.teacherApplicationId && a.id === user.teacherApplicationId)
    );
    res.json({
      user: user ? enrichPublicUser(user, db.courses) : null,
      application: appRecord ? toPublicTeacherApplication(appRecord) : null,
    });
  });

  app.post('/api/teacher-applications/mine/respond', requireAuth, async (req: AuthenticatedRequest, res) => {
    const session = req.authUser!;
    if (session.role !== 'instructor') {
      res.status(403).json({ error: 'Only teacher applicants can update their application response.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === session.userId);
    const appRecord = db.teacherApplications.find(
      (a) => a.userId === session.userId || (user?.teacherApplicationId && a.id === user.teacherApplicationId)
    );
    if (!appRecord || !user) {
      res.status(404).json({ error: 'Teacher application not found.' });
      return;
    }
    if (appRecord.status === 'Rejected') {
      res.status(403).json({ error: 'Rejected applications cannot be resubmitted through this form.' });
      return;
    }

    const applicantResponse = sanitizeText(req.body?.applicantResponse, 1500);
    const docResult = await validateAndSaveDocuments(req.body?.documents);
    if (docResult.error) {
      res.status(400).json({ error: docResult.error });
      return;
    }
    if (applicantResponse.length < 3 && docResult.docs.length === 0) {
      res.status(400).json({ error: 'Please provide additional details or upload supporting documents.' });
      return;
    }
    if (appRecord.documents.length + docResult.docs.length > 8) {
      res.status(400).json({ error: 'Maximum 8 total supporting documents allowed per application.' });
      return;
    }

    if (applicantResponse) {
      appRecord.applicantResponse = applicantResponse;
    }
    if (docResult.docs.length > 0) {
      appRecord.documents.push(...docResult.docs);
      pushAdminNotification(db, {
        type: 'document_submitted',
        title: 'Additional Teacher Documents Submitted',
        message: `${appRecord.fullName} uploaded ${docResult.docs.length} additional document(s) for ${appRecord.referenceCode}.`,
        targetType: 'document',
        targetId: docResult.docs[0].id,
        applicantName: appRecord.fullName,
        applicantEmail: appRecord.email,
      });
    }
    if (resolveTeacherApplicationStatus(appRecord) === 'Additional Information Required') {
      appRecord.applicationStatus = 'Pending Review';
      appRecord.status = 'Pending Verification';
    }
    appRecord.updatedAt = new Date().toISOString();
    saveDb(db);

    res.json({
      application: toPublicTeacherApplication(appRecord),
      user: enrichPublicUser(user, db.courses),
    });
  });

  app.get(
    '/api/teacher-applications/:appId/media/:mediaId/access',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const appId = paramStr(req.params.appId);
      const mediaId = paramStr(req.params.mediaId);
      const appRecord = db.teacherApplications.find((a) => a.id === appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Teacher application not found.' });
        return;
      }
      const session = req.authUser!;
      if (session.role !== 'admin' && session.userId !== appRecord.userId) {
        res.status(403).json({ error: 'Access denied to applicant media.' });
        return;
      }
      const asset = findStoredMediaOnApplication(appRecord, mediaId);
      if (!asset) {
        res.status(404).json({ error: 'Requested file was not found on this application.' });
        return;
      }
      const streamToken = signMediaStreamToken({
        appId: appRecord.id,
        mediaId,
        userId: session.userId,
      });
      const basePath = `/api/teacher-applications/${encodeURIComponent(appRecord.id)}/media/${encodeURIComponent(mediaId)}`;
      res.json({
        streamUrl: `${basePath}?inline=1&streamToken=${encodeURIComponent(streamToken)}`,
        downloadUrl: `${basePath}?streamToken=${encodeURIComponent(streamToken)}`,
        mimeType: asset.mimeType,
        originalName: asset.originalName,
        sizeBytes: asset.sizeBytes,
      });
    }
  );

  async function handleProtectedTeacherMediaRequest(req: Request, res: Response): Promise<void> {
    const db = getDb();
    const appId = paramStr(req.params.appId);
    const mediaId = paramStr(req.params.mediaId || req.params.docId);
    const appRecord = db.teacherApplications.find((a) => a.id === appId);
    if (!appRecord) {
      res.status(404).json({ error: 'Teacher application not found.' });
      return;
    }

    const session = extractBearer(req);
    const streamToken = typeof req.query.streamToken === 'string' ? req.query.streamToken : '';
    const hasScopedStreamToken = streamToken ? verifyMediaStreamToken(streamToken, appRecord.id, mediaId) : false;

    if (!session && !hasScopedStreamToken) {
      res.status(401).json({ error: 'Authentication required to access applicant files.' });
      return;
    }
    if (!hasScopedStreamToken && session && session.role !== 'admin' && session.userId !== appRecord.userId) {
      res.status(403).json({ error: 'Access denied to applicant files.' });
      return;
    }

    const asset = findStoredMediaOnApplication(appRecord, mediaId);
    if (!asset) {
      res.status(404).json({ error: 'Requested file not found.' });
      return;
    }

    try {
      await sendProtectedTeacherMedia(req, res, asset);
    } catch {
      res.status(400).json({ error: 'Invalid file reference.' });
    }
  }

  app.get('/api/teacher-applications/:appId/media/:mediaId', handleProtectedTeacherMediaRequest);
  app.get('/api/teacher-applications/:appId/documents/:docId', handleProtectedTeacherMediaRequest);

  app.get('/api/admin/teacher-applications', requireAdmin, (_req, res) => {
    const db = getDb();
    const statusPriority: Record<TeacherApplicationStatus, number> = {
      'Pending Review': 0,
      'Under Review': 1,
      'Additional Information Required': 2,
      Approved: 3,
      Rejected: 4,
    };
    const applications = [...db.teacherApplications]
      .sort((a, b) => {
        const diff =
          statusPriority[resolveTeacherApplicationStatus(a)] -
          statusPriority[resolveTeacherApplicationStatus(b)];
        if (diff !== 0) return diff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .map(toPublicTeacherApplication);

    const teachers = db.users
      .filter((u) => u.role === 'instructor')
      .map((u) => enrichPublicUser(u, db.courses))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({ applications, teachers });
  });

  app.patch('/api/admin/teacher-applications/:appId', requireAdmin, (req: AuthenticatedRequest, res) => {
    const action = sanitizeText(req.body?.action, 30);
    if (
      !['verify_documents', 'mark_under_review', 'request_info', 'approve', 'reject', 'mark_pending'].includes(action)
    ) {
      res.status(400).json({
        error:
          'Valid action (verify_documents, mark_under_review, request_info, approve, reject, mark_pending) is required.',
      });
      return;
    }

    const db = getDb();
    const appRecord = db.teacherApplications.find((a) => a.id === req.params.appId);
    if (!appRecord) {
      res.status(404).json({ error: 'Teacher application not found.' });
      return;
    }

    const teacher = db.users.find((u) => u.id === appRecord.userId);
    if (!teacher) {
      res.status(404).json({ error: 'Applicant teacher account not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const adminNote = sanitizeText(req.body?.adminNote, 600);
    const infoRequestedNote = sanitizeText(req.body?.infoRequestedNote, 600);

    if (action === 'verify_documents') {
      const nextVerified = req.body?.documentsVerified !== false;
      appRecord.documentsVerified = nextVerified;
      appRecord.documents = appRecord.documents.map((d) => ({ ...d, verified: nextVerified }));
      if (appRecord.cvDocument) appRecord.cvDocument.verified = nextVerified;
      if (appRecord.profilePhoto) appRecord.profilePhoto.verified = nextVerified;
      if (appRecord.introVideo) appRecord.introVideo.verified = nextVerified;
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser!.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: nextVerified ? 'verify_teacher_documents' : 'unverify_teacher_documents',
        targetType: 'teacher',
        targetId: appRecord.id,
        targetLabel: `${appRecord.fullName} (${appRecord.email})`,
        details: adminNote || undefined,
      });
      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses),
      });
      return;
    }

    if (action === 'mark_under_review') {
      appRecord.status = 'Pending Verification';
      appRecord.applicationStatus = 'Under Review';
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser!.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      teacher.teacherStatus = 'Pending Verification';
      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: 'mark_teacher_under_review',
        targetType: 'teacher',
        targetId: appRecord.id,
        targetLabel: `${appRecord.fullName} (${appRecord.email})`,
        details: adminNote || 'Application marked Under Review',
      });
      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses),
      });
      return;
    }

    if (action === 'request_info') {
      if (infoRequestedNote.length < 5) {
        res.status(400).json({ error: 'Please specify what additional information or document is needed.' });
        return;
      }
      appRecord.status = 'Pending Verification';
      appRecord.applicationStatus = 'Additional Information Required';
      appRecord.infoRequestedNote = infoRequestedNote;
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser!.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      teacher.teacherStatus = 'Pending Verification';
      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: 'request_teacher_info',
        targetType: 'teacher',
        targetId: appRecord.id,
        targetLabel: `${appRecord.fullName} (${appRecord.email})`,
        details: infoRequestedNote,
      });
      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses),
      });
      return;
    }

    if (action === 'mark_pending') {
      appRecord.status = 'Pending Verification';
      appRecord.applicationStatus = 'Pending Review';
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser!.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      teacher.teacherStatus = 'Pending Verification';
      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: 'mark_teacher_pending',
        targetType: 'teacher',
        targetId: appRecord.id,
        targetLabel: `${appRecord.fullName} (${appRecord.email})`,
        details: adminNote || 'Returned to Pending Review',
      });
      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses),
      });
      return;
    }

    if (action === 'approve') {
      const requestedSubjects = Array.isArray(req.body?.assignedSubjects)
        ? sanitizeAssignedSubjects(req.body.assignedSubjects, db.courses)
        : appRecord.subjectsTaught;

      if (requestedSubjects.length === 0) {
        res.status(400).json({ error: 'Please assign at least 1 teaching subject before approving this teacher.' });
        return;
      }

      appRecord.subjectsTaught = requestedSubjects;
      appRecord.educationalLevels = Array.from(new Set(requestedSubjects.map((s) => s.level)));
      appRecord.status = 'Verified';
      appRecord.applicationStatus = 'Approved';
      appRecord.documentsVerified = true;
      appRecord.documents = appRecord.documents.map((d) => ({ ...d, verified: true }));
      if (appRecord.cvDocument) appRecord.cvDocument.verified = true;
      if (appRecord.profilePhoto) appRecord.profilePhoto.verified = true;
      if (appRecord.introVideo) appRecord.introVideo.verified = true;
      appRecord.infoRequestedNote = undefined;
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser!.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;

      teacher.teacherStatus = 'Verified';
      teacher.isSuspended = false;
      teacher.suspensionReason = undefined;
      teacher.assignedSubjects = requestedSubjects;
      teacher.subjectSpecialization = Array.from(new Set(requestedSubjects.map((s) => s.subjectName)))
        .join(', ')
        .slice(0, 200);
      teacher.schoolOrInstitution = appRecord.schoolOrInstitution;
      teacher.qualifications = appRecord.qualifications;
      teacher.phone = appRecord.phone;

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: 'approve_teacher_application',
        targetType: 'teacher',
        targetId: appRecord.id,
        targetLabel: `${appRecord.fullName} (${appRecord.email})`,
        details: `Assigned subjects: ${teacher.subjectSpecialization}`,
      });

      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses),
      });
      return;
    }

    // action === 'reject'
    appRecord.status = 'Rejected';
    appRecord.applicationStatus = 'Rejected';
    appRecord.adminNote = adminNote || 'Application did not meet B.H.G faculty verification requirements.';
    appRecord.reviewedBy = req.authUser!.name;
    appRecord.reviewedAt = nowIso;
    appRecord.updatedAt = nowIso;
    teacher.teacherStatus = 'Rejected';
    teacher.isSuspended = false;

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'reject_teacher_application',
      targetType: 'teacher',
      targetId: appRecord.id,
      targetLabel: `${appRecord.fullName} (${appRecord.email})`,
      details: appRecord.adminNote,
    });

    saveDb(db);
    res.json({
      application: toPublicTeacherApplication(appRecord),
      teacher: enrichPublicUser(teacher, db.courses),
    });
  });

  app.patch('/api/admin/teachers/:teacherId/suspension', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const teacher = db.users.find((u) => u.id === req.params.teacherId && u.role === 'instructor');
    if (!teacher) {
      res.status(404).json({ error: 'Teacher account not found.' });
      return;
    }

    const suspended = Boolean(req.body?.suspended);
    const reason = sanitizeText(req.body?.reason, 400);
    teacher.isSuspended = suspended;
    teacher.suspensionReason = suspended
      ? reason || 'Suspended by B.H.G Administration pending academic review.'
      : undefined;

    if (teacher.teacherApplicationId) {
      const appRecord = db.teacherApplications.find((a) => a.id === teacher.teacherApplicationId);
      if (appRecord) {
        appRecord.adminNote = suspended
          ? `Teacher account suspended by ${req.authUser!.name}: ${teacher.suspensionReason}`
          : `Teacher account reinstated by ${req.authUser!.name}.`;
        appRecord.updatedAt = new Date().toISOString();
      }
    }

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: suspended ? 'suspend_teacher_account' : 'activate_teacher_account',
      targetType: 'teacher',
      targetId: teacher.id,
      targetLabel: `${teacher.name} (${teacher.email})`,
      details: suspended ? teacher.suspensionReason : 'Account reinstated',
    });

    saveDb(db);
    res.json({ teacher: enrichPublicUser(teacher, db.courses) });
  });

  // --- Admin: Assign/Update Teacher Subjects ---
  app.put('/api/admin/teachers/:teacherId/subjects', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const teacher = db.users.find((u) => u.id === req.params.teacherId && u.role === 'instructor');
    if (!teacher) {
      res.status(404).json({ error: 'Teacher account not found.' });
      return;
    }
    const assignedSubjects = sanitizeAssignedSubjects(req.body?.assignedSubjects, db.courses);
    teacher.assignedSubjects = assignedSubjects;
    teacher.subjectSpecialization =
      assignedSubjects.length > 0
        ? Array.from(new Set(assignedSubjects.map((s) => s.subjectName))).join(', ').slice(0, 200)
        : teacher.subjectSpecialization;
    if (teacher.teacherApplicationId) {
      const appRecord = db.teacherApplications.find((a) => a.id === teacher.teacherApplicationId);
      if (appRecord && assignedSubjects.length > 0) {
        appRecord.subjectsTaught = assignedSubjects;
        appRecord.educationalLevels = Array.from(new Set(assignedSubjects.map((s) => s.level)));
        appRecord.updatedAt = new Date().toISOString();
      }
    }
    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'assign_teacher_subjects',
      targetType: 'teacher',
      targetId: teacher.id,
      targetLabel: `${teacher.name} (${teacher.email})`,
      details: teacher.subjectSpecialization || `${assignedSubjects.length} subject(s)`,
    });
    saveDb(db);
    res.json({ teacher: enrichPublicUser(teacher, db.courses) });
  });

  // --- Admin: Password Recovery Management ---
  app.get('/api/admin/password-resets', requireAdmin, (_req, res) => {
    const db = getDb();
    const list = db.passwordResets.slice(0, 60).map(toPublicPasswordReset);
    res.json({ requests: list });
  });

  app.post('/api/admin/password-resets/:requestId/issue', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const record = db.passwordResets.find((r) => r.id === req.params.requestId);
    if (!record) {
      res.status(404).json({ error: 'Password recovery request not found.' });
      return;
    }
    const user = db.users.find(
      (u) => u.id === record.userId && (u.role === 'student' || u.role === 'instructor')
    );
    if (!user) {
      res.status(404).json({ error: 'Target account no longer exists.' });
      return;
    }

    const rawCode = String(crypto.randomInt(100000, 1000000));
    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    record.codeHash = hashRecoverySecret(rawCode);
    record.tokenHash = hashRecoverySecret(rawToken);
    record.expiresAt = expiresAt;
    record.attempts = 0;
    record.used = false;
    record.issuedByName = req.authUser?.name || 'B.H.G Administration';
    saveDb(db);

    if (isEmailDeliveryConfigured()) {
      const tabName = user.role === 'instructor' ? 'teacher' : 'student';
      const resetUrl = `${resolveAppBaseUrl(req)}/login?tab=${tabName}&resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
      await sendPasswordResetEmail({
        toEmail: user.email,
        recipientName: user.name,
        roleLabel: user.role === 'instructor' ? 'Teacher' : 'Student',
        code: rawCode,
        resetUrl,
      }).catch(() => {});
    }

    res.json({
      request: toPublicPasswordReset(record),
      recoveryCode: rawCode,
      expiresAt,
    });
  });

  app.post('/api/admin/users/:userId/issue-reset', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = db.users.find(
      (u) => u.id === req.params.userId && (u.role === 'student' || u.role === 'instructor')
    );
    if (!user) {
      res.status(404).json({ error: 'Student or teacher account not found.' });
      return;
    }

    for (const existing of db.passwordResets) {
      if (existing.userId === user.id && !existing.used) {
        existing.used = true;
      }
    }

    const nowMs = Date.now();
    const rawCode = String(crypto.randomInt(100000, 1000000));
    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(nowMs + 15 * 60 * 1000).toISOString();
    const emailConfigured = isEmailDeliveryConfigured();

    const record: StoredPasswordResetRecord = {
      id: `pwr_${crypto.randomUUID()}`,
      userId: user.id,
      userName: user.name,
      email: user.email,
      role: user.role === 'instructor' ? 'instructor' : 'student',
      deliveryMode: emailConfigured ? 'email' : 'admin_assist',
      tokenHash: hashRecoverySecret(rawToken),
      codeHash: hashRecoverySecret(rawCode),
      expiresAt,
      attempts: 0,
      used: false,
      issuedByName: req.authUser?.name || 'B.H.G Administration',
      createdAt: new Date(nowMs).toISOString(),
    };

    db.passwordResets.unshift(record);
    saveDb(db);

    if (emailConfigured) {
      const tabName = user.role === 'instructor' ? 'teacher' : 'student';
      const resetUrl = `${resolveAppBaseUrl(req)}/login?tab=${tabName}&resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
      await sendPasswordResetEmail({
        toEmail: user.email,
        recipientName: user.name,
        roleLabel: user.role === 'instructor' ? 'Teacher' : 'Student',
        code: rawCode,
        resetUrl,
      }).catch(() => {});
    }

    res.json({
      request: toPublicPasswordReset(record),
      recoveryCode: rawCode,
      expiresAt,
    });
  });

  // --- Verified Teacher Dashboard & AI Question Builder ---
  app.get('/api/teacher/dashboard', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const isAdmin = session.role === 'admin';
    const teacherRaw = isAdmin ? null : db.users.find((u) => u.id === session.userId);
    const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;

    const assignedSubjects: TeacherAssignedSubject[] = isAdmin
      ? getAllCatalogSubjects(db.courses)
      : teacherUser?.assignedSubjects || [];

    const scopedCourses = isAdmin
      ? db.courses
      : db.courses.filter((c) =>
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: c.id, subjectName: c.subjectName || c.subject, level: c.level },
            db.courses
          )
        );
    const scopedCourseIds = new Set(scopedCourses.map((c) => c.id));
    for (const subj of assignedSubjects) {
      if (subj.linkedCourseId) scopedCourseIds.add(subj.linkedCourseId);
    }

    const allStudents = db.users.filter((u) => u.role === 'student');
    const uniqueStudentIds = new Set<string>();
    const studentsBySubject: TeacherSubjectStudentsGroup[] = [];
    const seenSubjectCourse = new Set<string>();

    const subjectsToCount =
      assignedSubjects.length > 0
        ? assignedSubjects
        : scopedCourses.map((c) => ({
            subjectName: c.subjectName || c.subject,
            level: c.level,
            category: c.category === 'elective' ? 'Elective Subjects' : 'Core Subjects',
            linkedCourseId: c.id,
          }));

    for (const subj of subjectsToCount) {
      const matchedCourse =
        db.courses.find((c) => c.id === subj.linkedCourseId) ||
        scopedCourses.find(
          (c) =>
            c.level === subj.level &&
            (c.subjectName || c.subject).toLowerCase() === subj.subjectName.toLowerCase()
        );
      if (!matchedCourse) continue;

      const dedupKey = `${subj.level}::${subj.subjectName.toLowerCase()}::${matchedCourse.id}`;
      if (seenSubjectCourse.has(dedupKey)) continue;
      seenSubjectCourse.add(dedupKey);

      const enrolledInCourse = allStudents.filter((st) => {
        const hasGranted = Array.isArray(st.grantedCourseIds) && st.grantedCourseIds.includes(matchedCourse.id);
        const hasAccessRecord = st.subjectAccess?.[matchedCourse.id]?.status === 'granted';
        const hasEnrollment = db.enrollments.some(
          (e) => e.userId === st.id && e.courseId === matchedCourse.id
        );
        return hasGranted || hasAccessRecord || hasEnrollment;
      });

      for (const st of enrolledInCourse) {
        uniqueStudentIds.add(st.id);
      }

      studentsBySubject.push({
        subjectName: subj.subjectName,
        level: subj.level,
        courseId: matchedCourse.id,
        courseTitle: matchedCourse.title,
        studentCount: enrolledInCourse.length,
        students: enrolledInCourse.map((st) => ({
          id: st.id,
          name: st.name,
          gradeLevel: st.gradeLevel,
        })),
      });
    }

    const liveSessions = isAdmin
      ? db.liveSessions
      : db.liveSessions.filter((s) =>
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: '', subjectName: s.subject, level: s.level },
            db.courses
          )
        );

    const virtualClassrooms = [...db.virtualClassrooms]
      .filter(
        (cls) =>
          isAdmin ||
          cls.createdByUserId === session.userId ||
          cls.assignedTeacherIds.includes(session.userId) ||
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: cls.courseId, subjectName: cls.subjectName, level: cls.level },
            db.courses
          )
      )
      .sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());

    const routineSlots = isAdmin
      ? db.routineSlots
      : db.routineSlots.filter((r) =>
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: '', subjectName: r.subject, level: r.track },
            db.courses
          )
        );

    const reminders = isAdmin
      ? db.reminders
      : db.reminders.filter(
          (r) =>
            r.recipientUserIds.includes(session.userId) ||
            isSubjectAssignedToTeacher(
              teacherUser,
              { courseId: r.courseId, subjectName: r.subject, level: r.level },
              db.courses
            )
        );

    const pendingAssignmentsCount = db.assignments.filter(
      (a) => a.status === 'submitted' && (isAdmin || scopedCourseIds.has(a.courseId))
    ).length;

    const payload: TeacherDashboardData = {
      assignedSubjects,
      activeStudentsCount: uniqueStudentIds.size,
      studentsBySubject,
      courses: scopedCourses,
      liveSessions,
      virtualClassrooms,
      routineSlots,
      reminders,
      pendingAssignmentsCount,
    };

    res.json(payload);
  });

  app.post('/api/teacher/ai-generate-questions', requireVerifiedStaff, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const isAdmin = session.role === 'admin';
    const teacherRaw = isAdmin ? null : db.users.find((u) => u.id === session.userId);
    const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;

    const subjectName = sanitizeText(req.body?.subjectName, 80);
    const levelRaw = sanitizeText(req.body?.level, 30) as LevelTrack;
    const courseId = sanitizeText(req.body?.courseId, 80);
    const level: LevelTrack =
      levelRaw === 'Upper Primary' || levelRaw === 'JHS / BECE' || levelRaw === 'SHS / WASSCE'
        ? levelRaw
        : 'JHS / BECE';

    if (!subjectName) {
      res.status(400).json({ error: 'Please select a subject before generating questions.' });
      return;
    }

    if (!isAdmin) {
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(teacherUser, { courseId, subjectName, level }, db.courses)
      ) {
        res.status(403).json({
          error: 'You can only generate AI question sets for subjects assigned to your verified teacher profile.',
        });
        return;
      }
    }

    const qTypeRaw = sanitizeText(req.body?.questionType, 30);
    const questionType: AiQuestionFormat =
      qTypeRaw === 'theory' || qTypeRaw === 'mixed' ? qTypeRaw : 'multiple_choice';
    const questionCount = Math.max(3, Math.min(20, Math.round(Number(req.body?.questionCount) || 5)));
    const difficulty = sanitizeText(req.body?.difficulty, 80) || 'BECE / WASSCE Exam Standard';
    const notesText = sanitizeText(req.body?.notesText, 30000);
    const extraInstructions = sanitizeText(req.body?.extraInstructions, 600);

    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];
    if (rawFiles.length > 3) {
      res.status(400).json({ error: 'You can upload up to 3 note files at once.' });
      return;
    }

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    const uploadedNames: string[] = [];

    for (const item of rawFiles) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const originalName = sanitizeText(rec.originalName, 140) || 'notes';
      const lowerName = originalName.toLowerCase();
      let mimeRaw = sanitizeText(rec.mimeType, 60).toLowerCase();
      if (mimeRaw === 'image/jpg') mimeRaw = 'image/jpeg';
      if ((!mimeRaw || mimeRaw === 'application/octet-stream') && lowerName.endsWith('.txt')) {
        mimeRaw = 'text/plain';
      } else if ((!mimeRaw || mimeRaw === 'application/octet-stream') && lowerName.endsWith('.md')) {
        mimeRaw = 'text/markdown';
      }

      const b64 = typeof rec.base64Data === 'string' ? rec.base64Data.trim() : '';
      if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
        res.status(400).json({ error: `Invalid file encoding for "${originalName}".` });
        return;
      }
      const buf = Buffer.from(b64, 'base64');
      if (buf.length < 8 || buf.length > 6 * 1024 * 1024) {
        res.status(400).json({ error: `"${originalName}" must be under 6 MB.` });
        return;
      }

      if (mimeRaw === 'text/plain' || mimeRaw === 'text/markdown') {
        if (buf.includes(0)) {
          res.status(400).json({ error: `"${originalName}" does not appear to be valid plain text.` });
          return;
        }
        const extractedText = buf.toString('utf8').trim().slice(0, 35000);
        if (extractedText) {
          parts.push({ text: `Uploaded note file (${originalName}):\n${extractedText}` });
          uploadedNames.push(originalName);
        }
        continue;
      }

      const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
      const isPng =
        buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

      if (
        (mimeRaw === 'application/pdf' && isPdf) ||
        (mimeRaw === 'image/png' && isPng) ||
        (mimeRaw === 'image/jpeg' && isJpeg)
      ) {
        parts.push({
          inlineData: {
            mimeType: mimeRaw,
            data: b64,
          },
        });
        uploadedNames.push(originalName);
      } else {
        res.status(400).json({
          error: `Unsupported or mismatched file "${originalName}". Upload PDF, TXT, MD, PNG, or JPG notes.`,
        });
        return;
      }
    }

    if (parts.length === 0 && notesText.length < 25) {
      res.status(400).json({
        error: 'Please upload a study note file (PDF, TXT, MD, PNG, JPG) or paste at least 25 characters of lesson notes.',
      });
      return;
    }

    if (notesText) {
      parts.push({ text: `Teacher pasted lesson notes:\n${notesText}` });
    }

    const formatInstruction =
      questionType === 'multiple_choice'
        ? `Generate exactly ${questionCount} multiple_choice questions. Each MUST have kind="multiple_choice", exactly 4 distinct answer choices in options (no "A."/"B." prefixes needed inside strings), a valid correctIndex (0-3), a concise modelAnswer matching the correct option, an explanation referencing the uploaded notes, and marks=1.`
        : questionType === 'theory'
          ? `Generate exactly ${questionCount} theory / structured essay questions. Each MUST have kind="theory", an empty options array [], correctIndex=0, a thorough step-by-step marking scheme in modelAnswer, a brief grading explanation, and appropriate marks (e.g. 4 to 10 marks per question).`
          : `Generate exactly ${questionCount} questions mixing multiple_choice (roughly 60%) and theory (roughly 40%). Multiple choice items must have 4 options and correctIndex (0-3) with marks=1; theory items must have options=[] and marks between 4 and 10 with full marking scheme in modelAnswer.`;

    const instructionPrompt = [
      `Create an exam-ready question set strictly grounded in the teacher's provided lesson notes above.`,
      `Subject: ${subjectName}`,
      `Curriculum Level: ${level} (Ghana NaCCA / WAEC BECE / WASSCE standards where applicable)`,
      `Difficulty / Style: ${difficulty}`,
      uploadedNames.length > 0 ? `Source Files: ${uploadedNames.join(', ')}` : '',
      formatInstruction,
      extraInstructions ? `Additional teacher instructions: ${extraInstructions}` : '',
      `Keep every question faithful to the concepts, definitions, formulas, and examples found in the provided notes.`,
    ]
      .filter(Boolean)
      .join('\n');

    parts.push({ text: instructionPrompt });

    let ai;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'AI service is not configured yet.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are an expert Ghanaian curriculum examiner and senior tutor at By His Grace (B.H.G) Education Consult. Carefully read the teacher-uploaded notes (PDF, images, or text) and craft clear, accurate, syllabus-aligned assessment questions with reliable answers and marking explanations.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Concise assessment title derived from the notes' },
              sourceSummary: {
                type: Type.STRING,
                description: '2-sentence summary of the key topics extracted from the uploaded notes',
              },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    kind: {
                      type: Type.STRING,
                      description: 'Either "multiple_choice" or "theory"',
                    },
                    prompt: { type: Type.STRING, description: 'The question text' },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: '4 options for multiple_choice, or empty array for theory',
                    },
                    correctIndex: {
                      type: Type.INTEGER,
                      description: '0-based index (0-3) of the correct option for multiple_choice, or 0 for theory',
                    },
                    modelAnswer: {
                      type: Type.STRING,
                      description: 'Correct answer or full step-by-step marking scheme',
                    },
                    explanation: {
                      type: Type.STRING,
                      description: 'Clear pedagogical explanation referencing the notes',
                    },
                    marks: {
                      type: Type.INTEGER,
                      description: 'Marks allocated for this question',
                    },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        title?: string;
        sourceSummary?: string;
        questions?: Array<{
          kind?: string;
          prompt?: string;
          options?: unknown[];
          correctIndex?: number;
          modelAnswer?: string;
          explanation?: string;
          marks?: number;
        }>;
      };

      const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
      if (rawQuestions.length === 0) {
        res.status(502).json({
          error: 'The AI could not extract enough readable content from those notes to form questions. Please try clearer notes or paste text.',
        });
        return;
      }

      const questions: AiGeneratedQuestion[] = rawQuestions.slice(0, 20).map((q, idx) => {
        const isTheory =
          questionType === 'theory' ||
          (questionType === 'mixed' && q.kind === 'theory') ||
          (!Array.isArray(q.options) || q.options.length < 2);

        if (isTheory) {
          return {
            id: `aiq_${crypto.randomBytes(3).toString('hex')}_${idx}`,
            kind: 'theory',
            prompt: sanitizeText(q.prompt, 1200) || `Question ${idx + 1}`,
            options: [],
            modelAnswer: sanitizeText(q.modelAnswer, 1800) || 'Refer to uploaded lesson notes.',
            explanation: sanitizeText(q.explanation, 800) || 'Award marks for each correct step shown.',
            marks: Math.max(1, Math.min(25, Math.round(Number(q.marks) || 5))),
          };
        }

        const cleanOpts = (Array.isArray(q.options) ? q.options : [])
          .slice(0, 4)
          .map((o) => sanitizeText(o, 240))
          .filter(Boolean);
        while (cleanOpts.length < 4) {
          cleanOpts.push(`Option ${String.fromCharCode(65 + cleanOpts.length)}`);
        }
        const correctIdx = Math.max(0, Math.min(3, Math.round(Number(q.correctIndex) || 0)));

        return {
          id: `aiq_${crypto.randomBytes(3).toString('hex')}_${idx}`,
          kind: 'multiple_choice',
          prompt: sanitizeText(q.prompt, 1000) || `Question ${idx + 1}`,
          options: cleanOpts,
          correctIndex: correctIdx,
          modelAnswer: sanitizeText(q.modelAnswer, 400) || cleanOpts[correctIdx],
          explanation: sanitizeText(q.explanation, 800) || 'Verified against your uploaded lesson notes.',
          marks: Math.max(1, Math.min(5, Math.round(Number(q.marks) || 1))),
        };
      });

      const result: AiQuestionSetResponse = {
        title: sanitizeText(parsed.title, 140) || `${subjectName} — Assessment Questions`,
        subjectName,
        level,
        questionType,
        difficulty,
        sourceSummary:
          sanitizeText(parsed.sourceSummary, 500) ||
          `Generated ${questions.length} ${subjectName} questions from your uploaded notes.`,
        questions,
      };

      res.json({ result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI question generation failed.';
      res.status(502).json({ error: `Unable to generate questions right now: ${msg}` });
    }
  });

  // --- Admin Overview (Strictly Admin Only) ---
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const db = getDb();
    const students = db.users.map((u) => enrichPublicUser(u, db.courses));
    res.json({
      stats: {
        totalCourses: db.courses.length,
        totalUsers: students.length,
        totalEnrollments: db.enrollments.length,
        pendingAdmissions: db.admissions.filter((a) => a.status === 'pending_review').length,
        pendingAssignments: db.assignments.filter((a) => a.status === 'submitted').length,
        liveSessionsCount: db.virtualClassrooms.filter((c) => c.status === 'live').length + db.liveSessions.length,
      },
      students,
      enrollments: db.enrollments,
    });
  });

  // --- Admin Registration & Applications Centre, Direct Enrollment, Documents & Notifications ---
  registerAdminRegistrationRoutes(app, {
    requireAuth,
    requireAdmin,
    enrichPublicUser,
    toPublicTeacherApplication,
    resolvePublicBaseUrl,
    hashRecoverySecret,
    isValidEmail,
  });

  // --- Online Examination & Quiz Management System ---
  registerOnlineExamRoutes(app, {
    requireAuth,
    requireVerifiedStaff,
    requireAdmin,
    extractBearer,
  });

  // --- BHG Birthday Celebration & Community Birthday Wishes System ---
  registerBirthdayRoutes(app, {
    requireAuth,
    requireAdmin,
    enrichPublicUser,
    getClientIp,
  });

  // --- Teacher Morning Class Prompts & 12-Hour WhatsApp Alerts ---
  registerTeacherClassPromptRoutes(app, {
    requireVerifiedStaff,
    requireAdmin,
    enrichPublicUser,
    resolvePublicBaseUrl,
    isServerlessEnvironment: effectiveServerless,
  });

  // --- Student Enrollment, Teacher Assignment & Class Scheduling Management System ---
  registerClassSchedulingRoutes(app, {
    requireAuth,
    requireVerifiedStaff,
    requireAdmin,
    enrichPublicUser,
  });

  // --- Student & Teacher Approval, Subject Allocation & User Management System ---
  registerUserManagementRoutes(app, {
    requireAdmin,
    isValidEmail,
  });

  // --- Structured Privacy-Safe Diagnostic Error Reporting ---
  interface DiagnosticLogEntry {
    errorId: string;
    timestamp: string;
    origin: 'frontend' | 'backend' | 'database' | 'network' | 'chunk_load';
    route: string;
    component: string;
    operation: string;
    endpoint: string;
    statusCode?: number;
    message: string;
    viewport?: string;
  }
  const diagnosticLogBuffer: DiagnosticLogEntry[] = [];
  const MAX_DIAGNOSTIC_LOGS = 120;
  const diagnosticRateByIp = new Map<string, { count: number; resetAt: number }>();

  const sanitizeServerDiagnosticText = (val: unknown, maxLen = 280): string => {
    const str = typeof val === 'string' ? val : val instanceof Error ? val.message : String(val ?? '');
    const scrubbed = str
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_TOKEN]')
      .replace(/(password|passcode|secret|token|authorization|cookie)\s*[:=]\s*[^\s,;}"']+/gi, '$1=[REDACTED]')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
      .replace(/\s+/g, ' ')
      .trim();
    return scrubbed.length <= maxLen ? scrubbed : `${scrubbed.slice(0, maxLen - 3)}...`;
  };

  const pushDiagnosticLog = (entry: DiagnosticLogEntry) => {
    diagnosticLogBuffer.unshift(entry);
    if (diagnosticLogBuffer.length > MAX_DIAGNOSTIC_LOGS) {
      diagnosticLogBuffer.length = MAX_DIAGNOSTIC_LOGS;
    }
  };

  app.post('/api/diagnostics/client-error', (req, res) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const bucket = diagnosticRateByIp.get(ip);
    if (bucket && now < bucket.resetAt) {
      if (bucket.count >= 30) {
        return res.status(429).json({ ok: false });
      }
      bucket.count += 1;
    } else {
      diagnosticRateByIp.set(ip, { count: 1, resetAt: now + 60_000 });
      if (diagnosticRateByIp.size > 500) {
        diagnosticRateByIp.clear();
      }
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const allowedOrigins = new Set(['frontend', 'backend', 'database', 'network', 'chunk_load']);
    const origin = (
      typeof body.origin === 'string' && allowedOrigins.has(body.origin) ? body.origin : 'frontend'
    ) as DiagnosticLogEntry['origin'];

    const entry: DiagnosticLogEntry = {
      errorId: sanitizeServerDiagnosticText(body.errorId || `BHG-${Date.now().toString(36).toUpperCase()}`, 32),
      timestamp: new Date().toISOString(),
      origin,
      route: sanitizeServerDiagnosticText(body.route || '/', 120),
      component: sanitizeServerDiagnosticText(body.component || 'Unknown', 80),
      operation: sanitizeServerDiagnosticText(body.operation || 'render', 80),
      endpoint: sanitizeServerDiagnosticText(body.endpoint || '', 140),
      statusCode: typeof body.statusCode === 'number' && Number.isFinite(body.statusCode) ? body.statusCode : undefined,
      message: sanitizeServerDiagnosticText(body.message || 'Client diagnostic event', 280),
      viewport: typeof body.viewport === 'string' ? sanitizeServerDiagnosticText(body.viewport, 24) : undefined,
    };

    pushDiagnosticLog(entry);
    console.warn(
      `[BHG-CLIENT-ERROR] [${entry.errorId}] origin=${entry.origin} route=${entry.route} component=${entry.component} op=${entry.operation}${entry.endpoint ? ` endpoint=${entry.endpoint}` : ''}${entry.statusCode ? ` status=${entry.statusCode}` : ''} msg="${entry.message}"`
    );
    return res.status(202).json({ ok: true, errorId: entry.errorId });
  });

  app.get('/api/admin/diagnostics/errors', requireAdmin, (_req, res) => {
    return res.json({ errors: diagnosticLogBuffer });
  });

  // --- SEO & Security Crawler Endpoints: robots.txt, sitemap.xml, security.txt ---
  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res
      .type('text/plain')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(
        [
          'User-agent: *',
          'Allow: /',
          'Disallow: /api/',
          'Disallow: /admin',
          `Sitemap: ${baseUrl}/sitemap.xml`,
        ].join('\n')
      );
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const db = getDb();
    const escapeXml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const staticRoutes = [
      { path: '/', priority: '1.0', changefreq: 'weekly' },
      { path: '/leadership', priority: '0.95', changefreq: 'monthly' },
      { path: '/ceo/james-nii-trebi-ahuloo', priority: '0.95', changefreq: 'monthly' },
      { path: '/courses', priority: '0.9', changefreq: 'weekly' },
      { path: '/packages', priority: '0.85', changefreq: 'monthly' },
      { path: '/classroom', priority: '0.85', changefreq: 'weekly' },
      { path: '/meetings', priority: '0.8', changefreq: 'weekly' },
      { path: '/become-a-teacher', priority: '0.8', changefreq: 'monthly' },
      { path: '/service/bece', priority: '0.8', changefreq: 'monthly' },
      { path: '/service/home-tuition', priority: '0.8', changefreq: 'monthly' },
      { path: '/service/online-tuition', priority: '0.8', changefreq: 'monthly' },
    ];

    const courseRoutes = db.courses.map((c) => ({
      path: `/courses/${encodeURIComponent(c.id)}`,
      priority: '0.7',
      changefreq: 'weekly',
    }));

    const urlsXml = [...staticRoutes, ...courseRoutes]
      .map(
        (entry) =>
          `  <url>\n    <loc>${escapeXml(`${baseUrl}${entry.path}`)}</loc>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
      )
      .join('\n');

    res
      .type('application/xml')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>`);
  });

  app.get('/.well-known/security.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res
      .type('text/plain; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(
        [
          'Contact: mailto:bhgeduconsult7@gmail.com',
          'Preferred-Languages: en',
          `Canonical: ${baseUrl}/.well-known/security.txt`,
          'Expires: 2027-12-31T23:59:59.000Z',
        ].join('\n') + '\n'
      );
  });

  // Explicitly return 404 for unhandled /.well-known paths (e.g. openid-configuration, apple-app-site-association)
  // rather than letting the SPA HTML catchall disguise them as 200 OK.
  app.use('/.well-known', (_req, res) => {
    res.status(404).type('text/plain').send('Not Found');
  });

  // Return structured JSON 404 for unmatched /api/* endpoints
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      endpoint: req.originalUrl.split('?')[0],
    });
  });

  // Global error handler so unexpected route/middleware errors return clean JSON instead of crashing serverless functions
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const statusCode =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const rawMsg = err instanceof Error ? err.message : String(err || 'Unexpected server error');
    const isDatabaseError = /redis|upstash|kv|bhg-lms\.json|enoent|eacces|database|persist/i.test(rawMsg);
    const errorId = `BHG-SRV-${Date.now().toString(36).slice(-4).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const cleanEndpoint = (req.originalUrl || req.url || '').split('?')[0];

    const entry: DiagnosticLogEntry = {
      errorId,
      timestamp: new Date().toISOString(),
      origin: isDatabaseError ? 'database' : 'backend',
      route: cleanEndpoint,
      component: 'ExpressRouter',
      operation: req.method,
      endpoint: cleanEndpoint,
      statusCode,
      message: sanitizeServerDiagnosticText(rawMsg, 280),
    };
    pushDiagnosticLog(entry);
    console.error(
      `[BHG-SERVER-ERROR] [${errorId}] origin=${entry.origin} ${req.method} ${cleanEndpoint} status=${statusCode} msg="${entry.message}"`
    );

    if (res.headersSent) {
      return;
    }
    const message =
      statusCode >= 400 && statusCode < 500 && err instanceof Error
        ? err.message
        : 'An unexpected server error occurred. Please try again.';
    res.status(statusCode).json({ error: message, errorId });
  });

  return app;
}

export async function createApp(): Promise<express.Express> {
  const app = createServerlessApp({ serverless: isServerlessEnvironment });

  // Initial hydration on boot (non-destructive migration if remote KV is configured)
  await hydrateDbFromRemote(true);

  // --- Vite Dev Middleware / Production Static Serving ---
  if (process.env.NODE_ENV !== 'production' && !isServerlessEnvironment) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }));
    }
    app.get('/{*splat}', (req, res) => {
      if (/\.(?:js|css|map|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|json|xml|txt)$/i.test(req.path)) {
        res.status(404).type('text/plain').send('Not Found');
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const baseUrl = resolvePublicBaseUrl(req);
        const cleanPath = req.path === '/' ? '/' : req.path;
        const canonical = `${baseUrl}${cleanPath}`;
        let html = fs.readFileSync(indexFile, 'utf-8');
        const seoInject = `<link rel="canonical" href="${canonical.replace(/"/g, '&quot;')}" />\n    <meta property="og:url" content="${canonical.replace(/"/g, '&quot;')}" />`;
        html = html.replace('</head>', `    ${seoInject}\n  </head>`);
        res.type('text/html').send(html);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  return app;
}

if (!isServerlessEnvironment) {
  let currentFilePath = '';
  try {
    currentFilePath = fileURLToPath(import.meta.url);
  } catch {
    currentFilePath = '';
  }
  const entryScriptPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
  if (currentFilePath && entryScriptPath === currentFilePath) {
    const port = Number(process.env.PORT) || 3000;
    createApp()
      .then((app) => {
        const httpServer = http.createServer(app);
        attachClassroomSignaling(httpServer, {
          canUserAccessClassroom: app.locals.canUserAccessClassroom,
        });
        httpServer.listen(port, '0.0.0.0', () => {
          console.log(`B.H.G Education Consult LMS server running on http://0.0.0.0:${port}`);
        });
      })
      .catch((err) => {
        console.error('Failed to start server:', err);
        process.exit(1);
      });
  }
}
