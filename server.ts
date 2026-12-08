import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Type } from '@google/genai';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  getDb,
  hashPassword,
  safeCompareStrings,
  sanitizeText,
  saveDb,
  signSessionToken,
  toPublicUser,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
  type StoredPasswordResetRecord,
  type StoredTeacherApplication,
  type StoredTeacherDocument,
} from './src/server/db.ts';
import { getGeminiClient } from './src/server/gemini.ts';
import { isEmailDeliveryConfigured, sendPasswordResetEmail } from './src/server/mailer.ts';
import {
  buildZoomOAuthAuthorizeUrl,
  createZoomMeetingApi,
  deleteZoomMeetingApi,
  exchangeZoomOAuthCode,
  getZoomConnectionStatus,
  updateZoomMeetingApi,
} from './src/server/zoom.ts';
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
  ScheduledZoomMeeting,
  ShsProgramme,
  TeacherApplication,
  TeacherAssignedSubject,
  TeacherDashboardData,
  TeacherDocumentRef,
  TeacherSubjectStudentsGroup,
  TeacherVerificationStatus,
  UserRole,
} from './src/types/lms.ts';

dotenv.config();

interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
}

function extractBearer(req: Request): SessionPayload | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return verifySessionToken(token);
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.authUser = session;
  next();
}

function getTeacherAccessRejectionReason(
  db: ReturnType<typeof getDb>,
  session: SessionPayload | null
): string | null {
  if (!session) return 'Authentication required.';
  if (session.role === 'admin') return null;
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
  if (session.role === 'admin') return true;
  if (session.role !== 'instructor') return false;
  return getTeacherAccessRejectionReason(db, session) === null;
}

function requireVerifiedStaff(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (session.role !== 'admin' && session.role !== 'instructor') {
    res.status(403).json({ error: 'Instructor or administrator access required.' });
    return;
  }
  if (session.role === 'instructor') {
    const db = getDb();
    const rejection = getTeacherAccessRejectionReason(db, session);
    if (rejection) {
      res.status(403).json({ error: rejection });
      return;
    }
  }
  req.authUser = session;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  if (session.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required for this action.' });
    return;
  }
  req.authUser = session;
  next();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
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
  return Array.isArray(user.grantedCourseIds) && user.grantedCourseIds.includes(courseId);
}

function sanitizeCourseForViewer(course: Course, hasFullAccess: boolean, includeAnswerKeys = false): Course {
  return {
    ...course,
    modules: course.modules.map((mod) => ({
      ...mod,
      lessons: mod.lessons.map((les) => {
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
          zoomLink: hasFullAccess ? les.zoomLink : undefined,
          zoomMeetingId: hasFullAccess ? les.zoomMeetingId : undefined,
          zoomPasscode: hasFullAccess ? les.zoomPasscode : undefined,
          zoomScheduledAt: hasFullAccess ? les.zoomScheduledAt : undefined,
          isLocked: false,
          quizQuestions: les.quizQuestions
            ? les.quizQuestions.map((q) => ({
                id: q.id,
                prompt: q.prompt,
                options: q.options,
                correctIndex: includeAnswerKeys ? q.correctIndex : -1,
                explanation: includeAnswerKeys ? q.explanation : '',
              }))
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

async function createServer() {
  const app = express();
  const PORT = 3000;

  app.use('/api/admin/ai-zoom-voice', express.json({ limit: '8mb' }));
  app.use('/api/teacher-applications', express.json({ limit: '16mb' }));
  app.use('/api/teacher/ai-generate-questions', express.json({ limit: '24mb' }));
  app.use(express.json({ limit: '1mb' }));

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, platform: 'B.H.G Education Consult LMS' });
  });

  // --- Auth & Admin Setup ---
  app.get('/api/auth/admin-status', (_req, res) => {
    const db = getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    res.json({
      configuredViaEnv: envPasscode.length > 0,
      claimed: Boolean(db.adminConfig.claimedHash),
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
    }
    return pub;
  }

  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    const session = extractBearer(req);
    if (!session) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const db = getDb();
    if (session.userId === 'admin-root') {
      res.json({
        user: {
          id: 'admin-root',
          name: db.adminConfig.claimedName || 'B.H.G Administrator',
          email: db.adminConfig.claimedEmail || 'bhgeduconsult7@gmail.com',
          role: 'admin',
          gradeLevel: 'Administration',
          grantedCourseIds: [],
          subjectAccess: {},
          createdAt: '2026-01-01T00:00:00.000Z',
        } satisfies PublicUser,
      });
      return;
    }
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Session user not found' });
      return;
    }
    res.json({ user: enrichPublicUser(user, db.courses) });
  });

  app.post('/api/auth/register', (req, res) => {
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
    if (db.users.some((u) => u.email === email)) {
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

    const newUser = {
      id: newUserId,
      name,
      email,
      role: requestedRole,
      gradeLevel: requestedRole === 'instructor' ? 'Faculty Tutor' : gradeLevel,
      shsProgramme:
        requestedRole === 'student' && resolvedTrack === 'SHS / WASSCE' ? shsProgramme || 'Science' : undefined,
      subjectSpecialization: derivedSpec,
      assignedSubjects: requestedRole === 'instructor' && sanitizedSubjects.length > 0 ? sanitizedSubjects : undefined,
      teacherStatus: requestedRole === 'instructor' ? ('Pending Verification' as TeacherVerificationStatus) : undefined,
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
        phone: sanitizeText(req.body?.phone, 40) || 'Not provided yet',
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
    }

    saveDb(db);

    const pub = enrichPublicUser(newUser, db.courses);
    const token = signSessionToken(pub);
    res.status(201).json({ token, user: pub });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const expectedRole = sanitizeText(req.body?.expectedRole, 20);

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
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
    res.json({ token, user: pub });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    const db = getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    if (envPasscode.length > 0) {
      res.status(403).json({ error: 'Administrator passcode is already configured via server environment.' });
      return;
    }
    if (db.adminConfig.claimedHash) {
      res.status(409).json({ error: 'Administrator account has already been claimed. Please sign in.' });
      return;
    }

    const name = sanitizeText(req.body?.name, 80) || 'B.H.G Administrator';
    const email = sanitizeText(req.body?.email, 120).toLowerCase() || 'bhgeduconsult7@gmail.com';
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

    if (passcode.length < 6 || passcode.length > 100) {
      res.status(400).json({ error: 'Administrator passcode must be at least 6 characters.' });
      return;
    }

    const { hash, salt } = hashPassword(passcode);
    db.adminConfig = {
      claimedHash: hash,
      claimedSalt: salt,
      claimedEmail: email,
      claimedName: name,
    };
    saveDb(db);

    const adminUser: PublicUser = {
      id: 'admin-root',
      name,
      email,
      role: 'admin',
      gradeLevel: 'Administration',
      grantedCourseIds: [],
      subjectAccess: {},
      createdAt: new Date().toISOString(),
    };
    const token = signSessionToken(adminUser);
    res.status(201).json({ token, user: adminUser });
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!passcode) {
      res.status(400).json({ error: 'Administrator passcode is required.' });
      return;
    }

    const db = getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    let valid = false;

    if (envPasscode.length > 0) {
      valid = safeCompareStrings(passcode, envPasscode);
    } else if (db.adminConfig.claimedHash && db.adminConfig.claimedSalt) {
      valid = verifyPassword(passcode, db.adminConfig.claimedHash, db.adminConfig.claimedSalt);
    } else {
      res.status(400).json({ error: 'Administrator access has not been claimed yet.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect administrator passcode.' });
      return;
    }

    const adminUser: PublicUser = {
      id: 'admin-root',
      name: db.adminConfig.claimedName || 'B.H.G Administrator',
      email: db.adminConfig.claimedEmail || 'bhgeduconsult7@gmail.com',
      role: 'admin',
      gradeLevel: 'Administration',
      grantedCourseIds: [],
      subjectAccess: {},
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const token = signSessionToken(adminUser);
    res.json({ token, user: adminUser });
  });

  // --- Password Recovery (Students & Teachers) ---
  const forgotPasswordRateWindowMs = 15 * 60 * 1000;
  const forgotPasswordMaxAttempts = 5;
  const forgotPasswordRateMap = new Map<string, number[]>();

  function hashRecoverySecret(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex');
  }

  function resolveAppBaseUrl(req: Request): string {
    const envUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
    if (envUrl && /^https?:\/\//i.test(envUrl)) {
      return envUrl;
    }
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : req.protocol || 'https';
    const host = req.get('host') || 'localhost:3000';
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

    for (const r of db.passwordResets) {
      if (r.userId === user.id && !r.used) {
        r.used = true;
      }
    }
    saveDb(db);

    res.json({
      ok: true,
      role: user.role === 'instructor' ? 'instructor' : 'student',
      message: 'Your password has been reset successfully. You can now sign in with your new password.',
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
          c.title.toLowerCase().includes(q) ||
          c.subject.toLowerCase().includes(q) ||
          c.subtitle.toLowerCase().includes(q)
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
      res.status(403).json({
        error: 'Monthly tuition package access required. Select a package to pay and await Administration approval.',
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
    const courseId = req.params.courseId;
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
    const courseId = req.params.courseId;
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
    const { courseId, lessonId } = req.params;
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
    const { courseId, lessonId } = req.params;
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
    const entry: LessonDiscussion = {
      id: `disc_${crypto.randomUUID()}`,
      courseId: req.params.courseId,
      lessonId: req.params.lessonId,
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

  app.get('/api/live-sessions/:sessionId/messages', (req, res) => {
    const db = getDb();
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
    const msg: LiveChatMessage = {
      id: `lmsg_${crypto.randomUUID()}`,
      sessionId: req.params.sessionId,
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
      const { zoomLink: _zl, zoomMeetingId: _zm, zoomPasscode: _zp, zoomScheduledAt: _zs, ...publicSlot } = slot;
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
    const prefix = type === 'bece' ? 'BECE' : type === 'home-tuition' ? 'HOME' : 'ONLN';
    const referenceCode = `BHG-${prefix}-${crypto.randomInt(1000, 9999)}`;

    const record: AdmissionRequest = {
      id: `adm_${crypto.randomUUID()}`,
      referenceCode,
      type,
      userId: session?.userId,
      applicantName,
      contactEmail: sanitizeText(req.body?.contactEmail, 120).toLowerCase() || session?.email || undefined,
      contactPhone: sanitizeText(req.body?.contactPhone, 40) || undefined,
      gender: sanitizeText(req.body?.gender, 20) || undefined,
      gradeLevel: sanitizeText(req.body?.gradeLevel, 60) || undefined,
      schoolName: sanitizeText(req.body?.schoolName, 120) || undefined,
      location: sanitizeText(req.body?.location, 120) || undefined,
      teacherGenderPreference: sanitizeText(req.body?.teacherGenderPreference, 30) || undefined,
      subjectCount: req.body?.subjectCount ? Math.max(1, Math.min(15, Number(req.body.subjectCount))) : undefined,
      subjects: Array.isArray(req.body?.subjects)
        ? req.body.subjects.slice(0, 15).map((s: unknown) => sanitizeText(s, 60)).filter(Boolean)
        : undefined,
      notes: sanitizeText(req.body?.notes, 1000) || undefined,
      status: 'pending_review',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const db = getDb();
    db.admissions.unshift(record);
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

  app.get('/api/admissions', requireVerifiedStaff, (_req, res) => {
    const db = getDb();
    res.json({ admissions: db.admissions });
  });

  app.patch('/api/admissions/:admissionId', requireVerifiedStaff, (req, res) => {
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

    record.status = statusRaw as AdmissionStatus;
    if (typeof req.body?.adminNote === 'string') {
      record.adminNote = sanitizeText(req.body.adminNote, 400);
    }
    record.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ admission: record });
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

  app.post('/api/exam-dates', requireVerifiedStaff, (req, res) => {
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

  app.patch('/api/exam-dates/:examId', requireVerifiedStaff, (req, res) => {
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

  app.delete('/api/exam-dates/:examId', requireVerifiedStaff, (req, res) => {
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
      .map(toPublicUser)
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

    const studentTrack = resolveUserTrack(user.gradeLevel);
    const validElectivesForTrack = new Set(getElectivesForTrack(studentTrack, 'All'));
    const invalidElective = selectedElectives.find((el: string) => !validElectivesForTrack.has(el));
    if (invalidElective) {
      res.status(400).json({
        error: `"${invalidElective}" is not an elective subject in your registered track (${studentTrack}).`,
      });
      return;
    }

    const requestedCourseIds = Array.isArray(req.body?.courseIds)
      ? req.body.courseIds.map((c: unknown) => sanitizeText(c, 80)).filter(Boolean)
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

    let courseIds = requestedCourseIds.filter((id: string) => {
      const target = courseById.get(id);
      return Boolean(target && target.level === studentTrack);
    });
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

    db.payments.unshift(payment);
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
    payment.courseIds = targetCourseIds;
    payment.verifiedAt = new Date().toISOString();
    payment.verifiedBy = req.authUser!.name;
    if (adminNote) {
      payment.adminNote = adminNote;
    }

    if (!Array.isArray(student.grantedCourseIds)) {
      student.grantedCourseIds = [];
    }
    if (!student.subjectAccess || typeof student.subjectAccess !== 'object') {
      student.subjectAccess = {};
    }

    for (const cId of targetCourseIds) {
      if (!student.grantedCourseIds.includes(cId)) {
        student.grantedCourseIds.push(cId);
      }
      student.subjectAccess[cId] = {
        courseId: cId,
        status: 'granted',
        paymentReference: payment.transactionRef,
        amountGhs: String(payment.priceGhs),
        requestedAt: payment.createdAt,
        grantedAt: payment.verifiedAt,
        grantedBy: req.authUser!.name,
        note: adminNote || `${payment.packageName} verified`,
      };

      const hasEnrollment = db.enrollments.some((e) => e.userId === student.id && e.courseId === cId);
      if (!hasEnrollment) {
        db.enrollments.push({
          id: `enr_${crypto.randomUUID()}`,
          userId: student.id,
          courseId: cId,
          enrolledAt: payment.verifiedAt,
          completedLessonIds: [],
          quizScores: {},
          notesByLesson: {},
        });
      }
    }

    saveDb(db);
    res.json({ payment, student: toPublicUser(student) });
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
    }

    saveDb(db);
    res.json({ payment });
  });

  // --- AI Zoom Link Generator & Teacher/Student Reminder Dispatch ---
  type AiZoomUpdatedEntry = {
    routineSlotId?: string;
    routineDay?: RoutineDay;
    courseId: string;
    courseTitle: string;
    subject: string;
    level: LevelTrack;
    lessonId: string;
    lessonTitle: string;
    zoomLink: string;
    zoomMeetingId: string;
    zoomPasscode: string;
    zoomScheduledAt: string;
  };

  type AiZoomExecutionResult =
    | {
        ok: true;
        status: 201;
        data: {
          summary: string;
          updatedLessons: AiZoomUpdatedEntry[];
          updatedRoutineSlots: RoutineSlot[];
          reminders: LessonReminder[];
          recipientsNotified: number;
        };
      }
    | { ok: false; status: number; error: string };

  function matchTeachersForSubjectAndCourse(
    users: ReturnType<typeof getDb>['users'],
    subjectLabel: string,
    instructorNames: string[]
  ) {
    const subjLower = subjectLabel.toLowerCase();
    const subjWords = subjLower
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 4 && !['core', 'elective', 'studies', 'electives', 'track', 'subjects', 'programme'].includes(w));
    const lowerInstructors = new Set(instructorNames.map((n) => n.toLowerCase()));

    return users.filter((u) => {
      if (u.role !== 'instructor') return false;
      if ((u.teacherStatus || 'Pending Verification') !== 'Verified' || u.isSuspended) return false;
      if (lowerInstructors.has(u.name.toLowerCase())) return true;
      if (Array.isArray(u.assignedSubjects) && u.assignedSubjects.length > 0) {
        const assignedMatch = u.assignedSubjects.some((asg) => {
          const asgLower = asg.subjectName.toLowerCase();
          return asgLower === subjLower || subjLower.includes(asgLower) || asgLower.includes(subjLower);
        });
        if (assignedMatch) return true;
      }
      const spec = (u.subjectSpecialization || '').toLowerCase();
      if (!spec) return false;
      if (spec === 'general studies') return true;
      if (subjLower.includes(spec) || spec.includes(subjLower)) return true;
      return subjWords.some((w) => spec.includes(w));
    });
  }

  async function executeAiZoomCommand(
    command: string,
    filterCourseId: string,
    adminName: string
  ): Promise<AiZoomExecutionResult> {
    if (command.length < 3) {
      return {
        ok: false,
        status: 400,
        error: 'Please enter or speak a clear instruction for the AI assistant (at least 3 characters).',
      };
    }

    const db = getDb();
    const scopedCourses = filterCourseId
      ? db.courses.filter((c) => c.id === filterCourseId)
      : db.courses;

    if (scopedCourses.length === 0) {
      return { ok: false, status: 404, error: 'Selected course was not found in the LMS catalog.' };
    }

    const ghanaWeekday = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      timeZone: 'Africa/Accra',
    }).format(new Date());

    const timetableIndex = db.routineSlots.map((slot) => ({
      routineSlotId: slot.id,
      day: slot.day,
      timeSlot: slot.timeSlot,
      track: slot.track,
      subject: slot.subject,
      activityType: slot.activityType,
      title: slot.title,
      instructorName: slot.instructorName,
    }));

    const catalogIndex = scopedCourses.map((c) => ({
      courseId: c.id,
      title: c.title,
      subject: c.subject,
      level: c.level,
      category: getCourseCategory(c),
      shsProgramme: c.shsProgramme || null,
      instructorName: c.instructorName,
      lessons: c.modules.flatMap((m) =>
        m.lessons.map((l) => ({
          lessonId: l.id,
          title: l.title,
          type: l.type,
          moduleTitle: m.title,
        }))
      ),
    }));

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `Current day in Ghana (Africa/Accra): ${ghanaWeekday}`,
          `Administrator command: "${command}"`,
          `Weekly Academic & LMS Timetable slots (use exact routineSlotId values when scheduling by day or timetable):`,
          JSON.stringify(timetableIndex),
          `Available LMS courses and lessons (use ONLY exact courseId and lessonId values from this JSON list):`,
          JSON.stringify(catalogIndex),
        ].join('\n\n'),
        config: {
          systemInstruction:
            'You are the B.H.G Education Consult LMS Scheduling & Academic Operations AI. ' +
            'You have access to BOTH the portal Weekly Academic & LMS Timetable (`timetableIndex`) AND the Course & Lesson Catalog (`catalogIndex`). ' +
            'RULE 1 (Timetable / Day Commands): When the administrator mentions a day of the week (Monday through Saturday), "today", "timetable", or "schedule", populate `timetableTargets` with EVERY matching slot from `timetableIndex` (matching the requested day and optional track/subject filter). For each timetable slot, include the matching `courseId` values from `catalogIndex` and use the timetable slot time (e.g. "Tuesday · 16:30 – 17:45 GMT"). ' +
            'RULE 2 (Specific Course / Lesson Commands): When the administrator targets specific subjects or lessons without a timetable day (or in addition to timetable slots), populate `targets` with exact `(courseId, lessonId)` pairs. ' +
            'RULE 3 (Reminder Copy): Write clear, respectful reminder copy separately for Students and Teachers mentioning the day/time, subject, and Zoom attendance expectations. Only set `customZoomUrl` if the administrator explicitly provided an https zoom.us URL.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              scheduledTime: { type: Type.STRING },
              customZoomUrl: { type: Type.STRING },
              timetableTargets: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    routineSlotId: { type: Type.STRING },
                    courseIds: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    scheduledTime: { type: Type.STRING },
                    studentReminderMessage: { type: Type.STRING },
                    teacherReminderMessage: { type: Type.STRING },
                  },
                  required: ['routineSlotId', 'studentReminderMessage', 'teacherReminderMessage'],
                },
              },
              targets: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    courseId: { type: Type.STRING },
                    lessonId: { type: Type.STRING },
                    scheduledTime: { type: Type.STRING },
                    studentReminderMessage: { type: Type.STRING },
                    teacherReminderMessage: { type: Type.STRING },
                  },
                  required: ['courseId', 'lessonId', 'studentReminderMessage', 'teacherReminderMessage'],
                },
              },
            },
            required: ['summary'],
          },
        },
      });

      const rawText = response.text || '{}';
      const parsed = JSON.parse(rawText) as {
        summary?: string;
        scheduledTime?: string;
        customZoomUrl?: string;
        timetableTargets?: Array<{
          routineSlotId: string;
          courseIds?: string[];
          scheduledTime?: string;
          studentReminderMessage: string;
          teacherReminderMessage: string;
        }>;
        targets?: Array<{
          courseId: string;
          lessonId: string;
          scheduledTime?: string;
          studentReminderMessage: string;
          teacherReminderMessage: string;
        }>;
      };

      const timetableTargets = Array.isArray(parsed.timetableTargets) ? parsed.timetableTargets : [];
      const targets = Array.isArray(parsed.targets) ? parsed.targets : [];

      if (timetableTargets.length === 0 && targets.length === 0) {
        return {
          ok: false,
          status: 400,
          error:
            parsed.summary ||
            'No matching timetable day or course lessons matched that command. Try mentioning a weekday (Monday–Saturday), "today\'s timetable", or a subject name.',
        };
      }

      const zoomStatus = getZoomConnectionStatus(db);
      if (!zoomStatus.connected) {
        return {
          ok: false,
          status: 400,
          error: zoomStatus.configured
            ? 'Zoom account is not connected yet. Click "Connect Zoom Account" in Schedule & Reminders to generate real Zoom meetings.'
            : 'Zoom API credentials (ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET) are required in Settings > Secrets to generate real Zoom meetings.',
        };
      }

      const ghanaDefaultDate = getNextDateForGhanaWeekday().date;
      const nowIso = new Date().toISOString();

      const updatedLessons: AiZoomUpdatedEntry[] = [];
      const updatedRoutineSlots: RoutineSlot[] = [];
      const createdReminders: LessonReminder[] = [];
      const notifiedUserIdsSet = new Set<string>();
      const seenSlots = new Set<string>();
      const seenPairs = new Set<string>();

      // 1. Process Weekly Timetable Targets (Action 1 + Action 2 per day slot)
      for (const tItem of timetableTargets.slice(0, 30)) {
        if (seenSlots.has(tItem.routineSlotId)) continue;
        const slot = db.routineSlots.find((s) => s.id === tItem.routineSlotId);
        if (!slot) continue;
        seenSlots.add(slot.id);

        const dateTime = getNextDateForGhanaWeekday(slot.day);
        const timeMatch = slot.timeSlot.match(/(\d{2}:\d{2})/);
        const startTimeStr = timeMatch ? timeMatch[1] : dateTime.time;
        const startDt = parseGhanaDateTime(dateTime.date, startTimeStr) || new Date();
        const startTimeIso = startDt.toISOString();
        const scheduledTime = sanitizeText(tItem.scheduledTime, 120) || `${slot.day} · ${slot.timeSlot}`;

        const createdZoom = await createZoomMeetingApi(db, {
          topic: `${slot.subject}: ${slot.title}`,
          date: dateTime.date,
          time: startTimeStr,
          durationMinutes: 60,
          agenda: `${slot.track} · ${slot.subject} — ${slot.title}`,
        });
        const zoomLink = createdZoom.zoomLink;
        const zoomMeetingId = createdZoom.zoomMeetingId;
        const zoomPasscode = createdZoom.passcode;

        slot.zoomLink = zoomLink;
        slot.zoomMeetingId = zoomMeetingId;
        slot.zoomPasscode = zoomPasscode;
        slot.zoomScheduledAt = scheduledTime;
        updatedRoutineSlots.push(slot);

        const aiCourseList = Array.isArray(tItem.courseIds)
          ? tItem.courseIds
              .map((cid) => db.courses.find((c) => c.id === cid))
              .filter((c): c is Course => Boolean(c && c.level === slot.track))
          : [];
        const matchedCourses =
          aiCourseList.length > 0 ? aiCourseList : findCoursesForRoutineSlot(db.courses, slot);

        const primaryCourse = matchedCourses[0];
        const primaryLesson = primaryCourse?.modules[0]?.lessons[0];

        // Attach Zoom details to the corresponding lesson(s) for each matching course
        for (const mc of matchedCourses) {
          const targetLesson = mc.modules[0]?.lessons[0];
          if (targetLesson) {
            targetLesson.zoomLink = zoomLink;
            targetLesson.zoomMeetingId = zoomMeetingId;
            targetLesson.zoomPasscode = zoomPasscode;
            targetLesson.zoomScheduledAt = scheduledTime;
            seenPairs.add(`${mc.id}::${targetLesson.id}`);
          }
        }

        const matchedCourseIds = matchedCourses.map((c) => c.id);
        const instructorNames = [
          slot.instructorName,
          ...matchedCourses.map((c) => c.instructorName),
        ].filter(Boolean);

        const matchedTeachers = matchTeachersForSubjectAndCourse(
          db.users,
          `${slot.subject} ${matchedCourses.map((c) => c.subject).join(' ')}`,
          instructorNames
        );

        const matchedStudents = db.users.filter((u) => {
          if (u.role !== 'student') return false;
          if (resolveUserTrack(u.gradeLevel) !== slot.track) return false;
          const granted = Array.isArray(u.grantedCourseIds) ? u.grantedCourseIds : [];
          const hasMatchingCourseGrant = matchedCourseIds.some((cid) => granted.includes(cid));
          const hasMatchingEnrollment = db.enrollments.some(
            (e) => e.userId === u.id && matchedCourseIds.includes(e.courseId)
          );
          return hasMatchingCourseGrant || hasMatchingEnrollment;
        });

        const recipientUserIds = Array.from(
          new Set([...matchedTeachers.map((t) => t.id), ...matchedStudents.map((s) => s.id)])
        );
        const recipientEmails = Array.from(
          new Set([...matchedTeachers.map((t) => t.email), ...matchedStudents.map((s) => s.email)])
        );
        const teacherNames = Array.from(
          new Set([...instructorNames, ...matchedTeachers.map((t) => t.name)].filter(Boolean))
        );

        recipientUserIds.forEach((uid) => notifiedUserIdsSet.add(uid));

        const meetingRecordId = `zmtg_${crypto.randomUUID()}`;
        const reminderId = `rem_${crypto.randomUUID()}`;

        const studentMsg =
          sanitizeText(tItem.studentReminderMessage, 500) ||
          `Timetable Reminder (${slot.day}, ${slot.timeSlot}): Your ${slot.track} class in ${slot.subject} — "${slot.title}" — is scheduled on Zoom. Join using the credentials below.`;
        const teacherMsg =
          sanitizeText(tItem.teacherReminderMessage, 500) ||
          `Faculty Timetable Reminder (${slot.day}, ${slot.timeSlot}): Please host ${slot.track} ${slot.subject} ("${slot.title}") using this scheduled Zoom room.`;

        const scheduledMeeting: ScheduledZoomMeeting = {
          id: meetingRecordId,
          zoomMeetingId,
          zoomLink,
          passcode: zoomPasscode,
          courseId: primaryCourse?.id || `track-${slot.track}`,
          courseTitle: primaryCourse?.title || `${slot.track} — ${slot.subject}`,
          subjectName: slot.subject,
          level: slot.track,
          topic: slot.title,
          date: dateTime.date,
          time: startTimeStr,
          startTimeIso,
          durationMinutes: 60,
          reminderLeadMinutes: 0,
          remindAtIso: nowIso,
          reminderStatus: 'delivered',
          deliveredAt: nowIso,
          reminderId,
          teacherNames,
          studentCount: matchedStudents.length,
          teacherCount: matchedTeachers.length,
          recipientUserIds,
          createdByUserId: 'admin-root',
          createdByName: adminName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.scheduledMeetings.push(scheduledMeeting);

        const reminder: LessonReminder = {
          id: reminderId,
          scheduledMeetingId: meetingRecordId,
          routineSlotId: slot.id,
          routineDay: slot.day,
          courseId: scheduledMeeting.courseId,
          matchedCourseIds,
          courseTitle: scheduledMeeting.courseTitle,
          subject: slot.subject,
          level: slot.track,
          lessonId: primaryLesson?.id || slot.id,
          lessonTitle: slot.title,
          zoomLink,
          zoomMeetingId,
          zoomPasscode,
          scheduledTime,
          date: dateTime.date,
          time: startTimeStr,
          startTimeIso,
          durationMinutes: 60,
          reminderLeadMinutes: 0,
          remindAtIso: nowIso,
          reminderStatus: 'delivered',
          deliveredAt: nowIso,
          recipientUserIds,
          recipientEmails,
          teacherNames,
          studentCount: matchedStudents.length,
          teacherCount: matchedTeachers.length,
          studentReminderMessage: studentMsg,
          teacherReminderMessage: teacherMsg,
          readByUserIds: [],
          createdBy: adminName,
          createdAt: nowIso,
        };

        db.reminders.unshift(reminder);
        createdReminders.push(reminder);
        updatedLessons.push({
          routineSlotId: slot.id,
          routineDay: slot.day,
          courseId: reminder.courseId,
          courseTitle: reminder.courseTitle,
          subject: slot.subject,
          level: slot.track,
          lessonId: reminder.lessonId,
          lessonTitle: slot.title,
          zoomLink,
          zoomMeetingId,
          zoomPasscode,
          zoomScheduledAt: scheduledTime,
        });
      }

      // 2. Process Direct Course/Lesson Targets (when specified individually or in addition to timetable)
      for (const item of targets.slice(0, 60)) {
        const pairKey = `${item.courseId}::${item.lessonId}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const course = db.courses.find((c) => c.id === item.courseId);
        if (!course) continue;

        let matchedLesson: Lesson | undefined;
        for (const mod of course.modules) {
          const found = mod.lessons.find((l) => l.id === item.lessonId);
          if (found) {
            matchedLesson = found;
            break;
          }
        }
        if (!matchedLesson) continue;

        const startDt = parseGhanaDateTime(ghanaDefaultDate, '16:30') || new Date();
        const startTimeIso = startDt.toISOString();
        const scheduledTime = sanitizeText(item.scheduledTime, 120) || formatGhanaDateTimeLabel(startTimeIso, 60);

        const createdZoom = await createZoomMeetingApi(db, {
          topic: `${course.subject}: ${matchedLesson.title}`,
          date: ghanaDefaultDate,
          time: '16:30',
          durationMinutes: 60,
          agenda: `${course.title} (${course.level}) — ${matchedLesson.title}`,
        });
        const zoomLink = createdZoom.zoomLink;
        const zoomMeetingId = createdZoom.zoomMeetingId;
        const zoomPasscode = createdZoom.passcode;

        matchedLesson.zoomLink = zoomLink;
        matchedLesson.zoomMeetingId = zoomMeetingId;
        matchedLesson.zoomPasscode = zoomPasscode;
        matchedLesson.zoomScheduledAt = scheduledTime;

        const matchedTeachers = matchTeachersForSubjectAndCourse(
          db.users,
          course.subject,
          [course.instructorName]
        );

        const matchedStudents = db.users.filter((u) => {
          if (u.role !== 'student') return false;
          const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(course.id);
          const hasEnr = db.enrollments.some((e) => e.userId === u.id && e.courseId === course.id);
          return hasGrant || hasEnr;
        });

        const recipientUserIds = Array.from(
          new Set([...matchedTeachers.map((t) => t.id), ...matchedStudents.map((s) => s.id)])
        );
        const recipientEmails = Array.from(
          new Set([...matchedTeachers.map((t) => t.email), ...matchedStudents.map((s) => s.email)])
        );
        const teacherNames = Array.from(
          new Set([course.instructorName, ...matchedTeachers.map((t) => t.name)].filter(Boolean))
        );

        recipientUserIds.forEach((uid) => notifiedUserIdsSet.add(uid));

        const studentMsg =
          sanitizeText(item.studentReminderMessage, 500) ||
          `Reminder: Your ${course.subject} (${course.level}) Zoom class for "${matchedLesson.title}" is scheduled for ${scheduledTime}. Join via your course player or Student Portal.`;
        const teacherMsg =
          sanitizeText(item.teacherReminderMessage, 500) ||
          `Faculty Reminder: Please host "${matchedLesson.title}" (${course.subject} · ${course.level}) at ${scheduledTime} using the attached Zoom room credentials.`;

        const reminder: LessonReminder = {
          id: `rem_${crypto.randomUUID()}`,
          courseId: course.id,
          matchedCourseIds: [course.id],
          courseTitle: course.title,
          subject: course.subject,
          level: course.level,
          lessonId: matchedLesson.id,
          lessonTitle: matchedLesson.title,
          zoomLink,
          zoomMeetingId,
          zoomPasscode,
          scheduledTime,
          recipientUserIds,
          recipientEmails,
          teacherNames,
          studentCount: matchedStudents.length,
          teacherCount: matchedTeachers.length,
          studentReminderMessage: studentMsg,
          teacherReminderMessage: teacherMsg,
          readByUserIds: [],
          createdBy: adminName,
          createdAt: nowIso,
        };

        db.reminders.unshift(reminder);
        createdReminders.push(reminder);
        updatedLessons.push({
          courseId: course.id,
          courseTitle: course.title,
          subject: course.subject,
          level: course.level,
          lessonId: matchedLesson.id,
          lessonTitle: matchedLesson.title,
          zoomLink,
          zoomMeetingId,
          zoomPasscode,
          zoomScheduledAt: scheduledTime,
        });
      }

      if (updatedLessons.length === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Could not match any timetable slots or lessons in the database. Please specify a weekday (Monday–Saturday) or subject.',
        };
      }

      saveDb(db);
      return {
        ok: true,
        status: 201,
        data: {
          summary:
            sanitizeText(parsed.summary, 400) ||
            `Generated ${updatedLessons.length} Zoom link(s) across the timetable and dispatched reminders to teachers and enrolled students.`,
          updatedLessons,
          updatedRoutineSlots,
          reminders: createdReminders,
          recipientsNotified: notifiedUserIdsSet.size,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI Zoom command failed.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      return { ok: false, status, error: message };
    }
  }

  app.post('/api/admin/ai-zoom-command', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const command = sanitizeText(req.body?.command, 1000);
    const filterCourseId = sanitizeText(req.body?.courseId, 80);
    const result = await executeAiZoomCommand(command, filterCourseId, req.authUser!.name);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.post('/api/admin/ai-zoom-voice', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const rawMimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/webm';
    const filterCourseId = sanitizeText(req.body?.courseId, 80);
    const autoExecute = req.body?.autoExecute !== false;

    if (!audioBase64 || audioBase64.length > 7_000_000 || !/^[A-Za-z0-9+/=]+$/.test(audioBase64)) {
      res.status(400).json({ error: 'Valid audio recording payload is required (under 5 MB).' });
      return;
    }

    const mimeMatch = rawMimeType.match(/^audio\/(webm|mp4|mpeg|mp3|ogg|wav|x-wav|aac|flac)(?:;\s*codecs=[^;]+)?$/i);
    if (!mimeMatch) {
      res.status(400).json({ error: 'Unsupported audio MIME type. Please record using microphone audio.' });
      return;
    }
    const cleanMimeType = `audio/${mimeMatch[1].toLowerCase()}`;

    try {
      const ai = getGeminiClient();
      const transcribeResponse = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMimeType,
                data: audioBase64,
              },
            },
            {
              text: 'Transcribe this spoken administrator instruction for scheduling school Zoom lessons and sending teacher and student reminders in Ghana (e.g. JHS, BECE, SHS, WASSCE, Upper Primary, Mathematics, English, Science). Return only the clean spoken instruction text without quotes.',
            },
          ],
        },
      });

      const transcript = sanitizeText(transcribeResponse.text, 1000);
      if (transcript.length < 3) {
        res.status(400).json({
          error: 'Could not hear a clear spoken instruction. Please speak closer to your microphone and try again.',
        });
        return;
      }

      if (!autoExecute) {
        res.json({ transcript, executed: false });
        return;
      }

      const execResult = await executeAiZoomCommand(transcript, filterCourseId, req.authUser!.name);
      if ('error' in execResult) {
        res.status(execResult.status).json({ error: execResult.error, transcript });
        return;
      }

      res.status(201).json({
        transcript,
        executed: true,
        ...execResult.data,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Voice transcription failed.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/admin/ai-zoom-speak', requireAdmin, async (req, res) => {
    const text = sanitizeText(req.body?.text, 500);
    if (text.length < 2) {
      res.status(400).json({ error: 'Text to speak is required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const ttsResponse = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Clear, calm, professional academic administrator assistant',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const audioBase64 = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: 'Voice synthesis returned empty audio.' });
        return;
      }

      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate spoken summary.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });

  const zoomOAuthStates = new Map<string, { userId: string; userName: string; exp: number }>();

  function processDueReminders(): void {
    const db = getDb();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let changed = false;

    for (const rem of db.reminders) {
      if (rem.reminderStatus === 'scheduled' && rem.remindAtIso) {
        const remindAtMs = Date.parse(rem.remindAtIso);
        if (Number.isFinite(remindAtMs) && nowMs >= remindAtMs) {
          rem.reminderStatus = 'delivered';
          rem.deliveredAt = nowIso;
          changed = true;
          if (rem.scheduledMeetingId) {
            const mtg = db.scheduledMeetings.find((m) => m.id === rem.scheduledMeetingId);
            if (mtg) {
              mtg.reminderStatus = 'delivered';
              mtg.deliveredAt = nowIso;
            }
          }
        }
      }
    }

    if (changed) {
      saveDb(db);
    }
  }

  setInterval(() => {
    try {
      processDueReminders();
    } catch {
      // keep background scheduler resilient
    }
  }, 15_000);

  // --- Real Zoom OAuth & Scheduled Meetings CRUD ---
  app.get('/api/zoom/status', requireVerifiedStaff, (_req, res) => {
    const db = getDb();
    res.json({ status: getZoomConnectionStatus(db) });
  });

  app.get('/api/zoom/oauth/url', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    try {
      const now = Date.now();
      for (const [key, entry] of zoomOAuthStates.entries()) {
        if (entry.exp < now) zoomOAuthStates.delete(key);
      }
      const state = crypto.randomUUID();
      zoomOAuthStates.set(state, {
        userId: req.authUser!.userId,
        userName: req.authUser!.name,
        exp: now + 10 * 60_000,
      });
      const url = buildZoomOAuthAuthorizeUrl(state);
      res.json({ url });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start Zoom OAuth.';
      res.status(400).json({ error: message });
    }
  });

  app.get(['/api/zoom/oauth/callback', '/api/zoom/oauth/callback/'], async (req, res) => {
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (oauthError) {
      res.status(400).send(`<!doctype html><html><body style="font-family:sans-serif;padding:32px;background:#f8f9fa;color:#0d2440;">
        <h2>Zoom Connection Cancelled</h2>
        <p>${escapeHtmlAttr(oauthError)}</p>
        <script>
          if (window.opener) {
            window.opener.postMessage({ type: 'ZOOM_OAUTH_ERROR', error: ${JSON.stringify(oauthError)} }, '*');
            window.close();
          }
        </script>
      </body></html>`);
      return;
    }

    const storedState = zoomOAuthStates.get(state);
    zoomOAuthStates.delete(state);
    if (!storedState || storedState.exp < Date.now() || !code) {
      res.status(400).send(`<!doctype html><html><body style="font-family:sans-serif;padding:32px;background:#f8f9fa;color:#0d2440;">
        <h2>Invalid or Expired OAuth Session</h2>
        <p>Please close this window and click Connect Zoom Account again.</p>
      </body></html>`);
      return;
    }

    try {
      const result = await exchangeZoomOAuthCode(code, storedState.userName);
      res.send(`<!doctype html><html><body style="font-family:sans-serif;padding:32px;background:#f8f9fa;color:#0d2440;text-align:center;">
        <h2>Zoom Account Connected</h2>
        <p>${escapeHtmlAttr(result.accountEmail || 'Your Zoom account')} is now connected to B.H.G Education Consult.</p>
        <p style="font-size:13px;color:#555;">This window will close automatically.</p>
        <script>
          if (window.opener) {
            window.opener.postMessage({ type: 'ZOOM_OAUTH_SUCCESS', accountEmail: ${JSON.stringify(result.accountEmail || '')} }, '*');
            window.close();
          }
        </script>
      </body></html>`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to exchange Zoom OAuth token.';
      res.status(502).send(`<!doctype html><html><body style="font-family:sans-serif;padding:32px;background:#f8f9fa;color:#7f1d1d;">
        <h2>Zoom Connection Error</h2>
        <p>${escapeHtmlAttr(msg)}</p>
        <script>
          if (window.opener) {
            window.opener.postMessage({ type: 'ZOOM_OAUTH_ERROR', error: ${JSON.stringify(msg)} }, '*');
          }
        </script>
      </body></html>`);
    }
  });

  app.post('/api/zoom/disconnect', requireVerifiedStaff, (_req, res) => {
    const db = getDb();
    db.zoomAuth = undefined;
    saveDb(db);
    res.json({ status: getZoomConnectionStatus(db) });
  });

  app.get('/api/zoom/meetings', requireAuth, (req: AuthenticatedRequest, res) => {
    processDueReminders();
    const db = getDb();
    const session = req.authUser!;
    const sorted = [...db.scheduledMeetings].sort(
      (a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime()
    );

    if (session.role === 'admin') {
      res.json({ meetings: sorted });
      return;
    }

    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.json({ meetings: [] });
      return;
    }

    if (session.role === 'instructor') {
      const rejection = getTeacherAccessRejectionReason(db, session);
      if (rejection) {
        res.status(403).json({ error: rejection });
        return;
      }
      const enrichedUser = enrichPublicUser(user, db.courses);
      const teacherMeetings = sorted.filter(
        (m) =>
          m.createdByUserId === user.id ||
          isSubjectAssignedToTeacher(
            enrichedUser,
            { courseId: m.courseId, subjectName: m.subjectName, level: m.level },
            db.courses
          )
      );
      res.json({ meetings: teacherMeetings });
      return;
    }

    const studentTrack = resolveUserTrack(user.gradeLevel);
    const granted = new Set(Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : []);
    const enrolled = new Set(db.enrollments.filter((e) => e.userId === user.id).map((e) => e.courseId));

    const studentMeetings = sorted.filter(
      (m) => m.level === studentTrack && (granted.has(m.courseId) || enrolled.has(m.courseId))
    );
    res.json({ meetings: studentMeetings });
  });

  app.post('/api/zoom/meetings', requireVerifiedStaff, async (req: AuthenticatedRequest, res) => {
    const courseId = sanitizeText(req.body?.courseId, 80);
    const requestedSubjectName = sanitizeText(req.body?.subjectName, 80);
    const requestedClassName = sanitizeText(req.body?.className, 60);
    const requestedCategory = sanitizeText(req.body?.category, 60);
    const requestedProgramme = sanitizeText(req.body?.programme, 60);
    const requestedBusinessOption = sanitizeText(req.body?.businessOption, 60);
    const topic = sanitizeText(req.body?.topic, 180);
    const date = sanitizeText(req.body?.date, 20);
    const time = sanitizeText(req.body?.time, 20);
    const durationMinutes = Math.max(15, Math.min(240, Number(req.body?.durationMinutes) || 60));
    const leadRaw = Number(req.body?.reminderLeadMinutes);
    const reminderLeadMinutes: ReminderLeadMinutes =
      leadRaw === 0 || leadRaw === 15 || leadRaw === 30 || leadRaw === 60 ? leadRaw : 15;

    if (!courseId) {
      res.status(400).json({ error: 'Please select a registered subject.' });
      return;
    }
    if (topic.length < 3) {
      res.status(400).json({ error: 'Please enter a Meeting Topic or Lesson Title (at least 3 characters).' });
      return;
    }
    const startDt = parseGhanaDateTime(date, time);
    if (!startDt) {
      res.status(400).json({ error: 'Please select a valid meeting date and time (Ghana GMT).' });
      return;
    }

    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Selected subject was not found in the LMS catalog.' });
      return;
    }

    const effectiveSubject = requestedSubjectName || course.subjectName || course.subject;
    const effectiveClass = requestedClassName || course.class;

    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (
        !teacherUser ||
        !isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: course.id, subjectName: effectiveSubject, level: course.level },
          db.courses
        )
      ) {
        res.status(403).json({
          error: 'You can only schedule Zoom meetings for subjects assigned to your teacher profile.',
        });
        return;
      }
    }

    const effectiveCategory =
      requestedCategory ||
      (course.level === 'Upper Primary'
        ? 'Upper Primary Subjects'
        : course.level === 'JHS / BECE'
          ? getCourseCategory(course) === 'core'
            ? 'JHS Core Subjects'
            : 'JHS Other Subjects'
          : getCourseCategory(course) === 'core'
            ? 'WASSCE Core Subjects'
            : 'WASSCE Elective Subjects');
    const effectiveProgramme =
      requestedProgramme ||
      (course.shsProgramme
        ? course.shsProgramme === 'Science'
          ? 'General Science Programme'
          : `${course.shsProgramme} Programme`
        : undefined);
    const effectiveBusinessOption = requestedBusinessOption || undefined;

    try {
      const agendaParts = [course.level, effectiveClass, effectiveCategory, effectiveProgramme].filter(Boolean);
      const createdZoom = await createZoomMeetingApi(db, {
        topic: `${effectiveSubject}: ${topic}`,
        date,
        time,
        durationMinutes,
        agenda: `${agendaParts.join(' · ')} — ${effectiveSubject}: ${topic}`,
      });

      const startTimeIso = startDt.toISOString();
      const scheduledTime = formatGhanaDateTimeLabel(startTimeIso, durationMinutes);
      const remindAtMs = startDt.getTime() - reminderLeadMinutes * 60_000;
      const remindAtIso = new Date(remindAtMs).toISOString();
      const nowIso = new Date().toISOString();
      const dueImmediately = reminderLeadMinutes === 0 || Date.now() >= remindAtMs;
      const reminderStatus = dueImmediately ? 'delivered' : 'scheduled';
      const deliveredAt = dueImmediately ? nowIso : undefined;

      const matchedTeachers = matchTeachersForSubjectAndCourse(db.users, `${effectiveSubject} ${course.subject}`, [
        course.instructorName,
        req.authUser!.name,
      ]);
      const matchedStudents = db.users.filter((u) => {
        if (u.role !== 'student') return false;
        if (resolveUserTrack(u.gradeLevel) !== course.level) return false;
        const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(course.id);
        const hasEnr = db.enrollments.some((e) => e.userId === u.id && e.courseId === course.id);
        return hasGrant || hasEnr;
      });

      const recipientUserIds = Array.from(
        new Set([...matchedTeachers.map((t) => t.id), ...matchedStudents.map((s) => s.id)])
      );
      const recipientEmails = Array.from(
        new Set([...matchedTeachers.map((t) => t.email), ...matchedStudents.map((s) => s.email)])
      );
      const teacherNames = Array.from(
        new Set([req.authUser!.name, course.instructorName, ...matchedTeachers.map((t) => t.name)].filter(Boolean))
      );

      const meetingRecordId = `zmtg_${crypto.randomUUID()}`;
      const reminderId = `rem_${crypto.randomUUID()}`;

      const meeting: ScheduledZoomMeeting = {
        id: meetingRecordId,
        zoomMeetingId: createdZoom.zoomMeetingId,
        zoomLink: createdZoom.zoomLink,
        passcode: createdZoom.passcode,
        courseId: course.id,
        courseTitle: course.title,
        subjectName: effectiveSubject,
        level: course.level,
        className: effectiveClass,
        category: effectiveCategory,
        programme: effectiveProgramme,
        businessOption: effectiveBusinessOption,
        topic,
        date,
        time,
        startTimeIso,
        durationMinutes,
        reminderLeadMinutes,
        remindAtIso,
        reminderStatus,
        deliveredAt,
        reminderId,
        teacherNames,
        studentCount: matchedStudents.length,
        teacherCount: matchedTeachers.length,
        recipientUserIds,
        createdByUserId: req.authUser!.userId,
        createdByName: req.authUser!.name,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const classLabel = effectiveClass ? ` (${effectiveClass})` : '';
      const studentMsg = `Class Reminder (${scheduledTime}): Join your ${effectiveSubject}${classLabel} Zoom lesson on "${topic}". Link: ${createdZoom.zoomLink}`;
      const teacherMsg = `Teaching Reminder (${scheduledTime}): Host ${effectiveSubject}${classLabel} — "${topic}". Zoom ID: ${createdZoom.zoomMeetingId}.`;

      const firstLesson = course.modules[0]?.lessons[0];
      if (firstLesson) {
        firstLesson.zoomLink = createdZoom.zoomLink;
        firstLesson.zoomMeetingId = createdZoom.zoomMeetingId;
        firstLesson.zoomPasscode = createdZoom.passcode;
        firstLesson.zoomScheduledAt = scheduledTime;
      }

      const reminder: LessonReminder = {
        id: reminderId,
        scheduledMeetingId: meetingRecordId,
        courseId: course.id,
        matchedCourseIds: [course.id],
        courseTitle: course.title,
        subject: effectiveSubject,
        level: course.level,
        className: effectiveClass,
        category: effectiveCategory,
        programme: effectiveProgramme,
        businessOption: effectiveBusinessOption,
        lessonId: firstLesson?.id || meetingRecordId,
        lessonTitle: topic,
        zoomLink: createdZoom.zoomLink,
        zoomMeetingId: createdZoom.zoomMeetingId,
        zoomPasscode: createdZoom.passcode,
        scheduledTime,
        date,
        time,
        startTimeIso,
        durationMinutes,
        reminderLeadMinutes,
        remindAtIso,
        reminderStatus,
        deliveredAt,
        recipientUserIds,
        recipientEmails,
        teacherNames,
        studentCount: matchedStudents.length,
        teacherCount: matchedTeachers.length,
        studentReminderMessage: studentMsg,
        teacherReminderMessage: teacherMsg,
        readByUserIds: [],
        createdBy: req.authUser!.name,
        createdAt: nowIso,
      };

      db.scheduledMeetings.push(meeting);
      db.scheduledMeetings.sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());
      db.reminders.unshift(reminder);
      saveDb(db);

      res.status(201).json({ meeting, reminder });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create Zoom meeting.';
      res.status(400).json({ error: message });
    }
  });

  app.patch('/api/zoom/meetings/:meetingId', requireVerifiedStaff, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const meeting = db.scheduledMeetings.find((m) => m.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: 'Scheduled meeting not found.' });
      return;
    }

    let enrichedTeacher: PublicUser | null = null;
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      enrichedTeacher = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const canEditExisting =
        Boolean(enrichedTeacher) &&
        (meeting.createdByUserId === enrichedTeacher!.id ||
          isSubjectAssignedToTeacher(
            enrichedTeacher,
            { courseId: meeting.courseId, subjectName: meeting.subjectName, level: meeting.level },
            db.courses
          ));
      if (!canEditExisting) {
        res.status(403).json({ error: 'You can only edit Zoom meetings for your assigned teaching subjects.' });
        return;
      }
    }

    const courseId = sanitizeText(req.body?.courseId, 80) || meeting.courseId;
    const requestedSubjectName = sanitizeText(req.body?.subjectName, 80);
    const requestedClassName = sanitizeText(req.body?.className, 60);
    const requestedCategory = sanitizeText(req.body?.category, 60);
    const requestedProgramme = sanitizeText(req.body?.programme, 60);
    const requestedBusinessOption = sanitizeText(req.body?.businessOption, 60);
    const topic = sanitizeText(req.body?.topic, 180) || meeting.topic;
    const date = sanitizeText(req.body?.date, 20) || meeting.date;
    const time = sanitizeText(req.body?.time, 20) || meeting.time;
    const durationMinutes =
      req.body?.durationMinutes !== undefined
        ? Math.max(15, Math.min(240, Number(req.body.durationMinutes) || 60))
        : meeting.durationMinutes;
    const leadRaw =
      req.body?.reminderLeadMinutes !== undefined ? Number(req.body.reminderLeadMinutes) : meeting.reminderLeadMinutes;
    const reminderLeadMinutes: ReminderLeadMinutes =
      leadRaw === 0 || leadRaw === 15 || leadRaw === 30 || leadRaw === 60 ? leadRaw : 15;

    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Selected subject was not found.' });
      return;
    }
    if (topic.length < 3) {
      res.status(400).json({ error: 'Meeting topic must be at least 3 characters.' });
      return;
    }
    const startDt = parseGhanaDateTime(date, time);
    if (!startDt) {
      res.status(400).json({ error: 'Valid meeting date and time (Ghana GMT) are required.' });
      return;
    }

    const effectiveSubject = requestedSubjectName || meeting.subjectName || course.subjectName || course.subject;
    if (
      req.authUser!.role === 'instructor' &&
      !isSubjectAssignedToTeacher(
        enrichedTeacher,
        { courseId: course.id, subjectName: effectiveSubject, level: course.level },
        db.courses
      )
    ) {
      res.status(403).json({
        error: 'You cannot move a scheduled meeting to a subject that is not assigned to your profile.',
      });
      return;
    }
    const effectiveClass = requestedClassName || meeting.className || course.class;
    const effectiveCategory =
      requestedCategory ||
      meeting.category ||
      (course.level === 'Upper Primary'
        ? 'Upper Primary Subjects'
        : course.level === 'JHS / BECE'
          ? getCourseCategory(course) === 'core'
            ? 'JHS Core Subjects'
            : 'JHS Other Subjects'
          : getCourseCategory(course) === 'core'
            ? 'WASSCE Core Subjects'
            : 'WASSCE Elective Subjects');
    const effectiveProgramme =
      requestedProgramme ||
      (course.level === 'SHS / WASSCE' && effectiveCategory === 'WASSCE Elective Subjects'
        ? meeting.programme ||
          (course.shsProgramme === 'Science'
            ? 'General Science Programme'
            : course.shsProgramme
              ? `${course.shsProgramme} Programme`
              : undefined)
        : undefined);
    const effectiveBusinessOption =
      effectiveProgramme === 'Business Programme' ? requestedBusinessOption || meeting.businessOption : undefined;

    try {
      const agendaParts = [course.level, effectiveClass, effectiveCategory, effectiveProgramme].filter(Boolean);
      await updateZoomMeetingApi(db, meeting.zoomMeetingId, {
        topic: `${effectiveSubject}: ${topic}`,
        date,
        time,
        durationMinutes,
        agenda: `${agendaParts.join(' · ')} — ${effectiveSubject}: ${topic}`,
      });

      const startTimeIso = startDt.toISOString();
      const scheduledTime = formatGhanaDateTimeLabel(startTimeIso, durationMinutes);
      const remindAtMs = startDt.getTime() - reminderLeadMinutes * 60_000;
      const remindAtIso = new Date(remindAtMs).toISOString();
      const nowIso = new Date().toISOString();
      const dueImmediately = reminderLeadMinutes === 0 || Date.now() >= remindAtMs;
      const reminderStatus = dueImmediately ? 'delivered' : 'scheduled';
      const deliveredAt = dueImmediately ? nowIso : undefined;

      const matchedTeachers = matchTeachersForSubjectAndCourse(db.users, `${effectiveSubject} ${course.subject}`, [
        course.instructorName,
        req.authUser!.name,
      ]);
      const matchedStudents = db.users.filter((u) => {
        if (u.role !== 'student') return false;
        if (resolveUserTrack(u.gradeLevel) !== course.level) return false;
        const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(course.id);
        const hasEnr = db.enrollments.some((e) => e.userId === u.id && e.courseId === course.id);
        return hasGrant || hasEnr;
      });
      const recipientUserIds = Array.from(
        new Set([...matchedTeachers.map((t) => t.id), ...matchedStudents.map((s) => s.id)])
      );
      const recipientEmails = Array.from(
        new Set([...matchedTeachers.map((t) => t.email), ...matchedStudents.map((s) => s.email)])
      );
      const teacherNames = Array.from(
        new Set([req.authUser!.name, course.instructorName, ...matchedTeachers.map((t) => t.name)].filter(Boolean))
      );

      meeting.courseId = course.id;
      meeting.courseTitle = course.title;
      meeting.subjectName = effectiveSubject;
      meeting.level = course.level;
      meeting.className = effectiveClass;
      meeting.category = effectiveCategory;
      meeting.programme = effectiveProgramme;
      meeting.businessOption = effectiveBusinessOption;
      meeting.topic = topic;
      meeting.date = date;
      meeting.time = time;
      meeting.startTimeIso = startTimeIso;
      meeting.durationMinutes = durationMinutes;
      meeting.reminderLeadMinutes = reminderLeadMinutes;
      meeting.remindAtIso = remindAtIso;
      meeting.reminderStatus = reminderStatus;
      meeting.deliveredAt = deliveredAt;
      meeting.teacherNames = teacherNames;
      meeting.studentCount = matchedStudents.length;
      meeting.teacherCount = matchedTeachers.length;
      meeting.recipientUserIds = recipientUserIds;
      meeting.updatedAt = nowIso;

      const classLabel = effectiveClass ? ` (${effectiveClass})` : '';
      const reminder = db.reminders.find(
        (r) => r.id === meeting.reminderId || r.scheduledMeetingId === meeting.id
      );
      if (reminder) {
        reminder.courseId = course.id;
        reminder.matchedCourseIds = [course.id];
        reminder.courseTitle = course.title;
        reminder.subject = effectiveSubject;
        reminder.level = course.level;
        reminder.className = effectiveClass;
        reminder.category = effectiveCategory;
        reminder.programme = effectiveProgramme;
        reminder.businessOption = effectiveBusinessOption;
        reminder.lessonTitle = topic;
        reminder.scheduledTime = scheduledTime;
        reminder.date = date;
        reminder.time = time;
        reminder.startTimeIso = startTimeIso;
        reminder.durationMinutes = durationMinutes;
        reminder.reminderLeadMinutes = reminderLeadMinutes;
        reminder.remindAtIso = remindAtIso;
        reminder.reminderStatus = reminderStatus;
        reminder.deliveredAt = deliveredAt;
        reminder.recipientUserIds = recipientUserIds;
        reminder.recipientEmails = recipientEmails;
        reminder.teacherNames = teacherNames;
        reminder.studentCount = matchedStudents.length;
        reminder.teacherCount = matchedTeachers.length;
        reminder.studentReminderMessage = `Updated Schedule (${scheduledTime}): Join your ${effectiveSubject}${classLabel} Zoom lesson on "${topic}". Link: ${meeting.zoomLink}`;
        reminder.teacherReminderMessage = `Updated Schedule (${scheduledTime}): Host ${effectiveSubject}${classLabel} — "${topic}". Zoom ID: ${meeting.zoomMeetingId}.`;
      }

      db.scheduledMeetings.sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());
      saveDb(db);
      res.json({ meeting, reminder });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update Zoom schedule.';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/zoom/meetings/:meetingId', requireVerifiedStaff, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const index = db.scheduledMeetings.findIndex((m) => m.id === req.params.meetingId);
    if (index === -1) {
      res.status(404).json({ error: 'Scheduled meeting not found.' });
      return;
    }

    const meeting = db.scheduledMeetings[index];
    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const canDelete =
        Boolean(teacherUser) &&
        (meeting.createdByUserId === teacherUser!.id ||
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: meeting.courseId, subjectName: meeting.subjectName, level: meeting.level },
            db.courses
          ));
      if (!canDelete) {
        res.status(403).json({ error: 'You can only delete Zoom meetings for your assigned teaching subjects.' });
        return;
      }
    }

    try {
      await deleteZoomMeetingApi(db, meeting.zoomMeetingId);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to delete meeting from Zoom.';
      res.status(502).json({ error: message });
      return;
    }

    db.scheduledMeetings.splice(index, 1);
    db.reminders = db.reminders.filter(
      (r) => r.scheduledMeetingId !== meeting.id && r.id !== meeting.reminderId
    );

    const course = db.courses.find((c) => c.id === meeting.courseId);
    if (course) {
      for (const mod of course.modules) {
        for (const les of mod.lessons) {
          if (les.zoomLink === meeting.zoomLink) {
            les.zoomLink = undefined;
            les.zoomMeetingId = undefined;
            les.zoomPasscode = undefined;
            les.zoomScheduledAt = undefined;
          }
        }
      }
    }

    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/zoom/meetings/:meetingId/send-reminder', requireVerifiedStaff, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const meeting = db.scheduledMeetings.find((m) => m.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: 'Scheduled meeting not found.' });
      return;
    }

    if (req.authUser!.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === req.authUser!.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const canDispatch =
        Boolean(teacherUser) &&
        (meeting.createdByUserId === teacherUser!.id ||
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: meeting.courseId, subjectName: meeting.subjectName, level: meeting.level },
            db.courses
          ));
      if (!canDispatch) {
        res.status(403).json({ error: 'You can only send student reminders for your assigned teaching subjects.' });
        return;
      }
    }

    const course = db.courses.find((c) => c.id === meeting.courseId);
    const matchedTeachers = matchTeachersForSubjectAndCourse(
      db.users,
      `${meeting.subjectName} ${course?.subject || ''}`,
      [meeting.createdByName, course?.instructorName || ''].filter(Boolean)
    );
    const matchedStudents = db.users.filter((u) => {
      if (u.role !== 'student') return false;
      if (resolveUserTrack(u.gradeLevel) !== meeting.level) return false;
      const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(meeting.courseId);
      const hasEnr = db.enrollments.some((e) => e.userId === u.id && e.courseId === meeting.courseId);
      return hasGrant || hasEnr;
    });

    const recipientUserIds = Array.from(
      new Set([...matchedTeachers.map((t) => t.id), ...matchedStudents.map((s) => s.id)])
    );
    const recipientEmails = Array.from(
      new Set([...matchedTeachers.map((t) => t.email), ...matchedStudents.map((s) => s.email)])
    );
    const teacherNames = Array.from(
      new Set([...(meeting.teacherNames || []), req.authUser!.name, ...matchedTeachers.map((t) => t.name)].filter(Boolean))
    );

    const nowIso = new Date().toISOString();
    const scheduledTime = formatGhanaDateTimeLabel(meeting.startTimeIso, meeting.durationMinutes);
    const classLabel = meeting.className ? ` (${meeting.className})` : '';

    meeting.reminderStatus = 'delivered';
    meeting.deliveredAt = nowIso;
    meeting.studentCount = matchedStudents.length;
    meeting.teacherCount = matchedTeachers.length;
    meeting.recipientUserIds = recipientUserIds;
    meeting.teacherNames = teacherNames;
    meeting.updatedAt = nowIso;

    let reminder = db.reminders.find(
      (r) => r.id === meeting.reminderId || r.scheduledMeetingId === meeting.id
    );
    if (reminder) {
      reminder.reminderStatus = 'delivered';
      reminder.deliveredAt = nowIso;
      reminder.scheduledTime = scheduledTime;
      reminder.recipientUserIds = recipientUserIds;
      reminder.recipientEmails = recipientEmails;
      reminder.teacherNames = teacherNames;
      reminder.studentCount = matchedStudents.length;
      reminder.teacherCount = matchedTeachers.length;
      reminder.studentReminderMessage = `Class Reminder (${scheduledTime}): Join your ${meeting.subjectName}${classLabel} Zoom lesson on "${meeting.topic}". Link: ${meeting.zoomLink}`;
      reminder.teacherReminderMessage = `Teaching Reminder (${scheduledTime}): Host ${meeting.subjectName}${classLabel} — "${meeting.topic}". Zoom ID: ${meeting.zoomMeetingId}.`;
    } else {
      const reminderId = `rem_${crypto.randomUUID()}`;
      meeting.reminderId = reminderId;
      reminder = {
        id: reminderId,
        scheduledMeetingId: meeting.id,
        courseId: meeting.courseId,
        matchedCourseIds: [meeting.courseId],
        courseTitle: meeting.courseTitle,
        subject: meeting.subjectName,
        level: meeting.level,
        className: meeting.className,
        category: meeting.category,
        programme: meeting.programme,
        businessOption: meeting.businessOption,
        lessonId: course?.modules[0]?.lessons[0]?.id || meeting.id,
        lessonTitle: meeting.topic,
        zoomLink: meeting.zoomLink,
        zoomMeetingId: meeting.zoomMeetingId,
        zoomPasscode: meeting.passcode,
        scheduledTime,
        date: meeting.date,
        time: meeting.time,
        startTimeIso: meeting.startTimeIso,
        durationMinutes: meeting.durationMinutes,
        reminderLeadMinutes: meeting.reminderLeadMinutes,
        remindAtIso: nowIso,
        reminderStatus: 'delivered',
        deliveredAt: nowIso,
        recipientUserIds,
        recipientEmails,
        teacherNames,
        studentCount: matchedStudents.length,
        teacherCount: matchedTeachers.length,
        studentReminderMessage: `Class Reminder (${scheduledTime}): Join your ${meeting.subjectName}${classLabel} Zoom lesson on "${meeting.topic}". Link: ${meeting.zoomLink}`,
        teacherReminderMessage: `Teaching Reminder (${scheduledTime}): Host ${meeting.subjectName}${classLabel} — "${meeting.topic}". Zoom ID: ${meeting.zoomMeetingId}.`,
        readByUserIds: [],
        createdBy: req.authUser!.name,
        createdAt: nowIso,
      };
      db.reminders.unshift(reminder);
    }

    saveDb(db);
    res.json({ meeting, reminder, studentsNotified: matchedStudents.length });
  });

  app.get('/api/reminders', requireAuth, (req: AuthenticatedRequest, res) => {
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
  const DOCS_DIR = path.resolve(process.cwd(), 'data', 'teacher-docs');

  function ensureDocsDir(): void {
    if (!fs.existsSync(DOCS_DIR)) {
      fs.mkdirSync(DOCS_DIR, { recursive: true });
    }
  }

  function resolveSafeDocPath(storageFileName: string): string {
    const clean = path.basename(storageFileName);
    if (!clean || clean !== storageFileName || clean.includes('..')) {
      throw new Error('Invalid document path.');
    }
    const resolved = path.resolve(DOCS_DIR, clean);
    if (!resolved.startsWith(`${DOCS_DIR}${path.sep}`)) {
      throw new Error('Invalid document storage reference.');
    }
    return resolved;
  }

  function validateAndSaveDocuments(rawDocs: unknown): { docs: StoredTeacherDocument[]; error?: string } {
    if (!Array.isArray(rawDocs) || rawDocs.length === 0) {
      return { docs: [] };
    }
    if (rawDocs.length > 4) {
      return { docs: [], error: 'You can upload at most 4 supporting documents per submission.' };
    }

    ensureDocsDir();
    const saved: StoredTeacherDocument[] = [];
    const allowedMimes = new Set<'application/pdf' | 'image/png' | 'image/jpeg'>([
      'application/pdf',
      'image/png',
      'image/jpeg',
    ]);

    for (const item of rawDocs) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const originalName = sanitizeText(rec.originalName, 140).replace(/[^\w.\-\s()]/g, '_') || 'document';
      const mimeTypeRaw = sanitizeText(rec.mimeType, 40).toLowerCase();
      const normalizedMime = (mimeTypeRaw === 'image/jpg' ? 'image/jpeg' : mimeTypeRaw) as
        | 'application/pdf'
        | 'image/png'
        | 'image/jpeg';

      if (!allowedMimes.has(normalizedMime)) {
        return { docs: [], error: `Unsupported file type for "${originalName}". Upload PDF, PNG, or JPG files only.` };
      }

      const b64 = typeof rec.base64Data === 'string' ? rec.base64Data.trim() : '';
      if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
        return { docs: [], error: `Invalid file encoding for "${originalName}".` };
      }

      const buf = Buffer.from(b64, 'base64');
      if (buf.length < 16 || buf.length > 3 * 1024 * 1024) {
        return { docs: [], error: `"${originalName}" must be under 3 MB.` };
      }

      // Verify magic bytes match declared MIME type
      const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
      const isPng =
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47;
      const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

      if (
        (normalizedMime === 'application/pdf' && !isPdf) ||
        (normalizedMime === 'image/png' && !isPng) ||
        (normalizedMime === 'image/jpeg' && !isJpeg)
      ) {
        return { docs: [], error: `"${originalName}" file signature does not match ${normalizedMime}.` };
      }

      const ext = normalizedMime === 'application/pdf' ? 'pdf' : normalizedMime === 'image/png' ? 'png' : 'jpg';
      const docId = `doc_${crypto.randomUUID()}`;
      const storageFileName = `${docId}.${ext}`;
      const targetPath = resolveSafeDocPath(storageFileName);
      fs.writeFileSync(targetPath, buf);

      saved.push({
        id: docId,
        originalName,
        mimeType: normalizedMime,
        sizeBytes: buf.length,
        uploadedAt: new Date().toISOString(),
        verified: false,
        storageFileName,
      });
    }

    return { docs: saved };
  }

  function toPublicTeacherApplication(app: StoredTeacherApplication): TeacherApplication {
    return {
      ...app,
      documents: app.documents.map(({ storageFileName: _s, ...pubDoc }): TeacherDocumentRef => pubDoc),
    };
  }

  app.post('/api/teacher-applications', (req, res) => {
    const fullName = sanitizeText(req.body?.fullName, 100);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = sanitizeText(req.body?.phone, 40);
    const location = sanitizeText(req.body?.location, 120);
    const gender = sanitizeText(req.body?.gender, 30) || undefined;
    const schoolOrInstitution = sanitizeText(req.body?.schoolOrInstitution, 140);
    const yearsExperience = Math.max(0, Math.min(60, Number(req.body?.yearsExperience) || 0));
    const experienceSummary = sanitizeText(req.body?.experienceSummary, 1500);
    const qualifications = sanitizeText(req.body?.qualifications, 400);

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
      res.status(400).json({ error: 'Please enter your residential location and school or institution.' });
      return;
    }
    if (qualifications.length < 3 || experienceSummary.length < 10) {
      res.status(400).json({ error: 'Please describe your qualifications and teaching experience.' });
      return;
    }

    const db = getDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({
        error: 'An account with this email already exists. Please sign in to check your application status.',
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

    const docResult = validateAndSaveDocuments(req.body?.documents);
    if (docResult.error) {
      res.status(400).json({ error: docResult.error });
      return;
    }
    if (docResult.docs.length === 0) {
      res.status(400).json({
        error: 'Please upload at least 1 supporting document (CV, degree/diploma certificate, or NTC license in PDF, PNG, or JPG).',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const userId = `usr_${crypto.randomUUID()}`;
    const applicationId = `tapp_${crypto.randomUUID()}`;
    const referenceCode = `BHG-TCH-${crypto.randomInt(1000, 9999)}`;
    const { hash, salt } = hashPassword(password);
    const derivedSpec = Array.from(new Set(subjectsTaught.map((s) => s.subjectName)))
      .join(', ')
      .slice(0, 200);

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
      schoolOrInstitution,
      educationalLevels: derivedLevels,
      subjectsTaught,
      yearsExperience,
      experienceSummary,
      qualifications,
      documents: docResult.docs,
      status: 'Pending Verification',
      documentsVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.users.push(newUser);
    db.teacherApplications.unshift(application);
    saveDb(db);

    const pubUser = enrichPublicUser(newUser, db.courses);
    const token = signSessionToken(pubUser);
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

  app.post('/api/teacher-applications/mine/respond', requireAuth, (req: AuthenticatedRequest, res) => {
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
    const docResult = validateAndSaveDocuments(req.body?.documents);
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
    }
    appRecord.updatedAt = new Date().toISOString();
    saveDb(db);

    res.json({
      application: toPublicTeacherApplication(appRecord),
      user: enrichPublicUser(user, db.courses),
    });
  });

  app.get('/api/teacher-applications/:appId/documents/:docId', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const appRecord = db.teacherApplications.find((a) => a.id === req.params.appId);
    if (!appRecord) {
      res.status(404).json({ error: 'Teacher application not found.' });
      return;
    }

    const session = req.authUser!;
    if (session.role !== 'admin' && session.userId !== appRecord.userId) {
      res.status(403).json({ error: 'Access denied to supporting document.' });
      return;
    }

    const doc = appRecord.documents.find((d) => d.id === req.params.docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    try {
      const safePath = resolveSafeDocPath(doc.storageFileName);
      if (!fs.existsSync(safePath)) {
        res.status(404).json({ error: 'Document file no longer exists on server.' });
        return;
      }
      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${doc.originalName.replace(/["\\]/g, '_')}"`
      );
      res.sendFile(safePath);
    } catch {
      res.status(400).json({ error: 'Invalid document reference.' });
    }
  });

  app.get('/api/admin/teacher-applications', requireAdmin, (_req, res) => {
    const db = getDb();
    const applications = [...db.teacherApplications]
      .sort((a, b) => {
        const order = { 'Pending Verification': 0, Verified: 1, Rejected: 2 };
        const diff = order[a.status] - order[b.status];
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
    if (!['verify_documents', 'request_info', 'approve', 'reject'].includes(action)) {
      res.status(400).json({ error: 'Valid action (verify_documents, request_info, approve, reject) is required.' });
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
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser!.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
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
      appRecord.infoRequestedNote = infoRequestedNote;
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser!.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      teacher.teacherStatus = 'Pending Verification';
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
      appRecord.documentsVerified = true;
      appRecord.documents = appRecord.documents.map((d) => ({ ...d, verified: true }));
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

      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses),
      });
      return;
    }

    // action === 'reject'
    appRecord.status = 'Rejected';
    appRecord.adminNote = adminNote || 'Application did not meet B.H.G faculty verification requirements.';
    appRecord.reviewedBy = req.authUser!.name;
    appRecord.reviewedAt = nowIso;
    appRecord.updatedAt = nowIso;
    teacher.teacherStatus = 'Rejected';
    teacher.isSuspended = false;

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

    const scheduledMeetings = [...db.scheduledMeetings]
      .filter(
        (m) =>
          isAdmin ||
          m.createdByUserId === session.userId ||
          isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: m.courseId, subjectName: m.subjectName, level: m.level },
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
      scheduledMeetings,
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

  // --- Admin / Staff Overview ---
  app.get('/api/admin/overview', requireVerifiedStaff, (_req, res) => {
    const db = getDb();
    const students = db.users.map((u) => enrichPublicUser(u, db.courses));
    res.json({
      stats: {
        totalCourses: db.courses.length,
        totalUsers: students.length,
        totalEnrollments: db.enrollments.length,
        pendingAdmissions: db.admissions.filter((a) => a.status === 'pending_review').length,
        pendingAssignments: db.assignments.filter((a) => a.status === 'submitted').length,
        liveSessionsCount: db.liveSessions.length,
      },
      students,
      enrollments: db.enrollments,
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? ((err as { status: number }).status)
        : 500;
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(status).json({ error: message });
  });

  // --- SEO Crawler Endpoints: robots.txt & sitemap.xml ---
  const resolvePublicBaseUrl = (req: Request): string => {
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
      return envUrl;
    }
    const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  };

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.type('text/plain').send(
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
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>`);
  });

  // --- Vite Dev Middleware / Production Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`B.H.G Education Consult LMS server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
